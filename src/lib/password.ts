/** Shared password policy (client + server). Returns an error message or null. */
export function validatePassword(p: string): string | null {
  if (p.length < 10) return "Use at least 10 characters";
  if (p.length > 128) return "Password is too long";
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return "Include upper-case, lower-case and a number";
  return null;
}
