import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseProvider, upsertUser } from "./db";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("unified-login role isolation", () => {
  it("does not elevate a legacy project-owner identity when it first signs in", async () => {
    const onDuplicateKeyUpdate = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onDuplicateKeyUpdate }));
    const insert = vi.fn(() => ({ values }));
    vi.spyOn(databaseProvider, "getDb").mockResolvedValue({ insert } as never);

    await upsertUser({ openId: "qiban-owner-open-id", name: "平台所有者" });

    expect(values).toHaveBeenCalledWith(expect.objectContaining({ openId: "qiban-owner-open-id" }));
    expect(values).toHaveBeenCalledWith(expect.not.objectContaining({ role: "super_admin" }));
  });

  it("preserves an explicit role only when a trusted provisioning flow supplies one", async () => {
    const onDuplicateKeyUpdate = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onDuplicateKeyUpdate }));
    const insert = vi.fn(() => ({ values }));
    vi.spyOn(databaseProvider, "getDb").mockResolvedValue({ insert } as never);

    await upsertUser({ openId: "backoffice:trusted-test", name: "后台账号", role: "super_admin" });

    expect(values).toHaveBeenCalledWith(expect.objectContaining({ role: "super_admin" }));
  });
});
