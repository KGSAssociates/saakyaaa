import "server-only";
import type { AuthedUser } from "@/lib/server/auth";

export type AccessOpts = { admin?: boolean; allowPasswordChange?: boolean; allowNoProfile?: boolean };

/** Pure access policy (no I/O). Returns a denial or null when access is allowed. */
export function evaluateAccess(user: AuthedUser, opts: AccessOpts): { status: number; error: string; code?: string } | null {
  if (user.status === "disabled") return { status: 403, error: "This account has been disabled" };
  if (!user.profileExists && !opts.allowNoProfile) return { status: 403, error: "Account profile not found" };
  if (opts.admin) {
    if (user.role !== "superadmin") return { status: 403, error: "Forbidden" };
    if (user.mustChangePassword && !opts.allowPasswordChange) {
      return { status: 403, error: "Password change required", code: "PASSWORD_CHANGE_REQUIRED" };
    }
  }
  return null;
}
