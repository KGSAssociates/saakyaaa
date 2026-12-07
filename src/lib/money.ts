// Money helpers. All prices are stored as integer USD cents to avoid float drift.
export const CURRENCY = "usd";

export function formatUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** Parse a user-entered dollar amount ("12.5", "$1,200.00") into cents. Returns null if invalid. */
export function dollarsToCents(input: string | number): number | null {
  const text = String(input).replace(/[$,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}
