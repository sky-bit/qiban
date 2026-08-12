import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type Role = "client" | "super_admin" | "agency_operator";

function createContext(role: Role): TrpcContext {
  return {
    user: { id: 81, openId: `${role}:test`, name: "权限测试", email: null, loginMethod: "test", role, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

afterEach(() => vi.restoreAllMocks());

describe("backoffice role boundaries", () => {
  it("allows only a super administrator to provision an agency account", async () => {
    const provision = vi.spyOn(db, "provisionAgencyWithAccount").mockResolvedValue({ agencyId: 901, accountUser: { id: 902 } } as never);

    const result = await appRouter.createCaller(createContext("super_admin")).platform.provisionAgency({ agencyName: "测试代理机构", username: "agency-test", initialPassword: "Agency2026Pass" });

    expect(result).toEqual({ agencyId: 901, username: "agency-test", mustChangePassword: true });
    expect(provision).toHaveBeenCalledWith(expect.objectContaining({ agencyName: "测试代理机构", username: "agency-test", createdByUserId: 81, passwordHash: expect.not.stringContaining("Agency2026Pass") }));
  });

  it("allows only a super administrator to reset an agency password and force the next login to rotate it", async () => {
    const reset = vi.spyOn(db, "resetAgencyAccountPassword").mockResolvedValue(undefined);

    await expect(appRouter.createCaller(createContext("super_admin")).platform.resetAgencyPassword({ agencyId: 901, newPassword: "ResetAgency2026Pass" })).resolves.toEqual({ success: true, mustChangePassword: true });
    expect(reset).toHaveBeenCalledWith({ agencyId: 901, passwordHash: expect.not.stringContaining("ResetAgency2026Pass") });
    await expect(appRouter.createCaller(createContext("agency_operator")).platform.resetAgencyPassword({ agencyId: 901, newPassword: "ResetAgency2026Pass" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows only a super administrator to suspend or reactivate an agency account", async () => {
    const setStatus = vi.spyOn(db, "setAgencyAccountStatus").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createContext("super_admin"));

    await expect(caller.platform.setAgencyAccountStatus({ agencyId: 901, status: "inactive" })).resolves.toEqual({ success: true });
    await expect(caller.platform.setAgencyAccountStatus({ agencyId: 901, status: "active" })).resolves.toEqual({ success: true });
    expect(setStatus).toHaveBeenNthCalledWith(1, { agencyId: 901, status: "inactive" });
    expect(setStatus).toHaveBeenNthCalledWith(2, { agencyId: 901, status: "active" });
    await expect(appRouter.createCaller(createContext("client")).platform.setAgencyAccountStatus({ agencyId: 901, status: "inactive" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("denies client and agency accounts before platform data access", async () => {
    const listCompanies = vi.spyOn(db, "listCompaniesForPlatform").mockResolvedValue([]);
    await expect(appRouter.createCaller(createContext("client")).platform.listCompanies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller(createContext("agency_operator")).platform.listCompanies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(listCompanies).not.toHaveBeenCalled();
  });

  it("allows an agency operator to read only its entrusted-company query route and blocks a client", async () => {
    const listEntrusted = vi.spyOn(db, "listCompaniesForAgencyOwner").mockResolvedValue([]);
    await expect(appRouter.createCaller(createContext("agency_operator")).agency.listEntrustedCompanies()).resolves.toEqual([]);
    expect(listEntrusted).toHaveBeenCalledWith(81);
    await expect(appRouter.createCaller(createContext("client")).agency.listEntrustedCompanies()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
