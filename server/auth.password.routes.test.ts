import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "../drizzle/schema";
import { COOKIE_NAME } from "../shared/const";
import * as db from "./db";
import { sdk } from "./_core/sdk";
import type { TrpcContext } from "./_core/context";
import { hashPassword } from "./localPasswordAuth";
import { appRouter } from "./routers";

const localUser: User = {
  id: 81,
  openId: "local:11111111-1111-4111-8111-111111111111",
  name: "本地测试用户",
  email: "local@example.com",
  loginMethod: "password",
  role: "user",
  createdAt: new Date(),
  updatedAt: new Date(),
  lastSignedIn: new Date(),
};

function createContext() {
  const cookie = vi.fn();
  const ctx: TrpcContext = {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { cookie } as unknown as TrpcContext["res"],
  };
  return { ctx, cookie };
}

afterEach(() => vi.restoreAllMocks());

describe("auth password routes", () => {
  it("registers a local account, never returns the hash, and establishes the standard session cookie", async () => {
    const createAccount = vi.spyOn(db, "createLocalAccount").mockResolvedValue(localUser);
    vi.spyOn(sdk, "createSessionToken").mockResolvedValue("signed-local-session");
    const { ctx, cookie } = createContext();

    const result = await appRouter.createCaller(ctx).auth.registerWithPassword({ email: "LOCAL@EXAMPLE.COM", displayName: "本地测试用户", password: "Qiban2026Secure" });

    expect(result.user).toEqual({ id: 81, name: "本地测试用户", email: "local@example.com", role: "user" });
    expect(createAccount).toHaveBeenCalledWith(expect.objectContaining({ email: "local@example.com", displayName: "本地测试用户" }));
    expect((createAccount.mock.calls[0]?.[0].passwordHash)).not.toContain("Qiban2026Secure");
    expect(cookie).toHaveBeenCalledWith(COOKIE_NAME, "signed-local-session", expect.objectContaining({ httpOnly: true, maxAge: 31_536_000_000 }));
  });

  it("surfaces the duplicate-email error without issuing a session", async () => {
    vi.spyOn(db, "createLocalAccount").mockRejectedValue(new db.LocalAccountEmailExistsError());
    const { ctx, cookie } = createContext();

    await expect(appRouter.createCaller(ctx).auth.registerWithPassword({ email: "local@example.com", password: "Qiban2026Secure" })).rejects.toThrow("该邮箱已注册");
    expect(cookie).not.toHaveBeenCalled();
  });

  it("rejects a wrong password without issuing a session or updating sign-in time", async () => {
    const passwordHash = await hashPassword("Qiban2026Secure");
    vi.spyOn(db, "getLocalAccountWithUser").mockResolvedValue({ account: { passwordHash }, user: localUser } as never);
    const updateSignIn = vi.spyOn(db, "updateUserLastSignedIn").mockResolvedValue();
    const { ctx, cookie } = createContext();

    await expect(appRouter.createCaller(ctx).auth.loginWithPassword({ email: "local@example.com", password: "Qiban2026Wrong" })).rejects.toThrow("账号或密码错误");
    expect(updateSignIn).not.toHaveBeenCalled();
    expect(cookie).not.toHaveBeenCalled();
  });
});
