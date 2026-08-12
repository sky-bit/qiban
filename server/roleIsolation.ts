import type { User } from "../drizzle/schema";

/**
 * Backoffice authority is issued only to identities created by the dedicated
 * password-backed backoffice flow. Any stale elevated role on a unified-login
 * identity is treated as a customer role until the database cleanup migration
 * can persist that correction.
 */
export function resolveRuntimeRole(user: Pick<User, "role" | "loginMethod">): User["role"] {
  return user.loginMethod === "backoffice_password" ? user.role : "client";
}
