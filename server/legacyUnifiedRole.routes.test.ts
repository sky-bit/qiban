import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import type { TrpcContext } from "./_core/context";
import { resolveRuntimeRole } from "./roleIsolation";
import { appRouter } from "./routers";

function createLegacyUnifiedContext(): TrpcContext {
  const storedRole = "super_admin" as const;
  const loginMethod = "manus";
  return {
    user: {
      id: 444,
      openId: "legacy-unified-owner",
      name: "遗留统一登录用户",
      email: null,
      loginMethod,
      role: resolveRuntimeRole({ role: storedRole, loginMethod }),
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

afterEach(() => vi.restoreAllMocks());

describe("legacy unified-login elevated role isolation", () => {
  it("downgrades a stale stored super-admin role before platform and agency procedures execute", async () => {
    const listCompanies = vi.spyOn(db, "listCompaniesForPlatform").mockResolvedValue([]);
    const listAgencies = vi.spyOn(db, "listAgenciesForPlatform").mockResolvedValue([]);
    const getAgency = vi.spyOn(db, "getAgencyForOwner").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createLegacyUnifiedContext());

    await expect(caller.platform.listCompanies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.platform.listAgencies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.agency.getProfile()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(listCompanies).not.toHaveBeenCalled();
    expect(listAgencies).not.toHaveBeenCalled();
    expect(getAgency).not.toHaveBeenCalled();
  });
});
