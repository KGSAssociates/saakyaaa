# Saakya store: setup, deployment and production checklist

Stack: Next.js 16, Firebase Auth + Firestore (Admin SDK on the server), Cloudinary (product images), Stripe Payment Element.
Use a **new Firebase project and a new Stripe account/keys for Saakya**. Do not reuse Areobooking's.

## 1. Firebase
1. console.firebase.google.com > Add project (e.g. `saakya-prod`).
2. **Authentication > Sign-in method**: enable **Email/Password** and **Google** (set a support email).
3. **Authentication > Settings > Authorized domains**: add your production domain (and any staging domain). `localhost` is there by default.
4. **Firestore Database**: create in production mode (any region). Firebase Storage is **not** used.
5. **Project settings > General > Your apps > Web app**: register an app and copy the four `NEXT_PUBLIC_FIREBASE_*` values.
6. **Project settings > Service accounts > Generate new private key**: put the JSON (one line or base64) in `FIREBASE_SERVICE_ACCOUNT_KEY`. Treat it as a secret; never commit it.
7. Deploy rules + indexes (deny-all client access; every read/write goes through the server):
   ```
   npm i -g firebase-tools && firebase login
   firebase use --add            # pick the project
   firebase deploy --only firestore:rules,firestore:indexes
   ```
   Indexes take a few minutes to build; admin lists return an error until they are "Enabled" (Console > Firestore > Indexes).

## 1b. Cloudinary (product images)
1. cloudinary.com > Settings > API Keys: copy the **Cloud name**, **API key** and **API secret** into `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   (set them in the hosting dashboard too). The secret never reaches the browser.
2. Uploads, replacements and deletions go through `/api/admin/upload` and the product API, super admin only. Files land in the
   `saakya/products` folder; the image URL and `imagePublicId` are stored on the product in Firestore. Replacing or removing an
   image, or deleting the product, deletes the old file from Cloudinary. Existing images in `/public` keep working unchanged.
3. Delivery uses Cloudinary's automatic format/quality (`f_auto,q_auto`) plus Next.js image resizing.
4. Optional hardening in Cloudinary: Settings > Security, restrict upload to signed requests only (the app already signs every upload).

## 2. Seed data and super admin (run once, locally, with `.env.local` filled in)
```
npm install
npm run seed:catalog                                        # imports the 20 existing products (unpriced, stock 0); safe to re-run
SUPERADMIN_PASSWORD='<temporary-10+chars>' npm run create:admin
```
Sign in at `/admin/login`; a new password is forced on first login. Then set each product's USD price and stock in Admin > Products
(products without a price stay "Inquire for pricing").

## 3. Stripe
1. Dashboard > Developers > API keys: copy the publishable and secret keys (test keys for staging).
2. **Webhook**: Developers > Webhooks > Add endpoint `https://<your-domain>/api/stripe/webhook`, events:
   `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`.
   Copy the endpoint's signing secret into `STRIPE_WEBHOOK_SECRET`.
3. Settings > Payment methods: enable the methods you want (cards/wallets); the Payment Element shows them automatically.
4. Local testing: `stripe listen --forward-to localhost:3000/api/stripe/webhook` and use the `whsec_...` it prints.
   Test cards: `4242 4242 4242 4242` (success), `4000 0000 0000 9995` (declined), `4000 0025 0000 3155` (3-D Secure).

## 4. Email
Set `SMTP_*` + `EMAIL_FROM` (any provider) in the environment. A confirmation is sent once per paid order; failures are retried by the sweeper.
Use a verified sender domain (SPF/DKIM) so receipts do not land in spam.

## 5. Deploy (e.g. Vercel)
1. Import the repo; framework Next.js; Node 20+. Add **all** variables from `.env.example` for Production (and Preview if used).
2. `NEXT_PUBLIC_APP_URL` must be the final https URL. Redeploy after changing any `NEXT_PUBLIC_*` value.
3. Scheduler: call `GET https://<domain>/api/cron/sweep` every 5 minutes with header `Authorization: Bearer <CRON_SECRET>`.
   On Vercel add to `vercel.json`: `{"crons":[{"path":"/api/cron/sweep","schedule":"*/5 * * * *"}]}` and set `CRON_SECRET`
   (Vercel sends it automatically). It releases abandoned reservations, retries pending refunds and failed emails.
4. Rate limiting is in-memory per instance; for several instances/regions put a shared limiter (Upstash/Redis) behind `src/lib/server/rate-limit.ts`.

## 6. Tests
```
npm test                       # unit tests (no services needed)
npm run test:integration       # Firestore + Auth emulators: needs Java 21+ on PATH and `firebase-tools`
npm run typecheck && npm run lint && npm run build
```
Integration tests run the real API route handlers and Firestore transactions against the emulators (pricing, authz, concurrency,
duplicates, expiry, late payment + auto-refund, refunds/restock, webhook idempotency, admin queries, Firestore rules). Stripe's
network calls are replaced by an in-memory stand-in; webhook signature verification is real.

## 7. Production-readiness checklist
- [ ] Separate Firebase project + Stripe account for Saakya (no Areobooking credentials anywhere)
- [ ] Cloudinary cloud name / API key / secret set in the hosting environment; a test upload from Admin > Products works
- [ ] Email/Password and Google providers enabled; production domain authorised
- [ ] `firebase deploy --only firestore:rules,firestore:indexes` done; all indexes "Enabled"
- [ ] `seed:catalog` run; prices/stock set; test an order end to end with Stripe test keys
- [ ] Super admin created, temporary password changed, `SUPERADMIN_PASSWORD` not stored anywhere
- [ ] Live Stripe keys + live-mode webhook endpoint secret set only in production env; webhook shows "Succeeded" deliveries
- [ ] `CRON_SECRET` set and the 5-minute scheduler is running (check `/api/cron/sweep` returns 200 with the secret)
- [ ] SMTP configured and a real confirmation email received; sender domain authenticated
- [ ] `NEXT_PUBLIC_APP_URL` is the https production URL
- [ ] Service-account JSON rotated if it was ever shared; `.env*` never committed (`git ls-files | grep env` shows only `.env.example`)
- [ ] Google OAuth consent screen / branding reviewed (Firebase > Authentication > Google)
- [ ] Stripe Radar / 3-D Secure settings reviewed; refund policy and terms pages published on the site
