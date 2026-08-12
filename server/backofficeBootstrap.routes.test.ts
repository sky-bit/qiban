import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { sdk } from "./_core/sdk";
import type { TrpcContext } from "./_core/context";
import { hashBootstrapPassword } from "./localPasswordAuth";
import { appRouter } from "./routers";

function createContext() {
  const cookie = vi.fn();
  return {
    ctx: { user: null, req: { protocol: "https", headers: {} } as TrpcContext["req"], res: { cookie } as unknown as TrpcContext["res"] },
    cookie,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("backoffice bootstrap login", () => {
  it("uses the configured bootstrap secret through the login endpoint and requires a subsequent password change", async () => {
    const configuredSecret = process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD;
    expect(configuredSecret).toBeTruthy();
    const storedHash = await hashBootstrapPassword(configuredSecret!);
    const user = { id: 501, openId: "backoffice:test", name: "企伴超级管理员", email: null, loginMethod: "backoffice_password", role: "super_admin" as const, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() };
    vi.spyOn(db, "getBackofficeAccountWithUser").mockResolvedValueOnce(undefined).mockResolvedValueOnce({ account: { status: "active", passwordHash: storedHash, mustChangePassword: true }, user } as never);
    const bootstrap = vi.spyOn(db, "ensureSuperAdminBootstrap").mockResolvedValue(true);
    vi.spyOn(db, "updateBackofficeLastSignedIn").mockResolvedValue();
    vi.spyOn(sdk, "createSessionToken").mockResolvedValue("signed-backoffice-session");
    const { ctx, cookie } = createContext();

    const result = await appRouter.createCaller(ctx).backofficeAuth.login({ username: "admin", password: configuredSecret! });

    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(result.mustChangePassword).toBe(true);
    expect(result.user.role).toBe("super_admin");
    expect(cookie).toHaveBeenCalled();
  });
});
