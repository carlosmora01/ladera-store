/** El correo como se guarda y se compara: sin espacios en los extremos y en minúsculas. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
