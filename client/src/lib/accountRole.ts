export function isClientAccountRole(role: string | null | undefined): boolean {
  return role === "client" || role === "user";
}
