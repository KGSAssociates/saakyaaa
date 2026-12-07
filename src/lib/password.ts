/** Shared password policy (client + server). Returns an error message or null. */
export const MIN_PASSWORD_LENGTH = 6;

export function validatePassword(p: string): string | null {
  if (p.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters`;
  if (p.length > 128) return "Password is too long";
  return null;
}
