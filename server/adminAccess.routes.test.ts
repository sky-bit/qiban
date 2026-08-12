import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";

function createContext(role: "agency_operator" | "client" | "super_admin"): TrpcContext {
  return {
    user: { id: role === "agency_operator" ? 91 : 92, openId: `${role}:test`, name: "权限测试", email: null, loginMethod: "test", role, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

afterEach(() => vi.restoreAllMocks());

describe("agency management access", () => {
  it("allows only an agency operator to read its own profile and entrusted companies", async () => {
    const getProfile = vi.spyOn(db, "getAgencyForOwner").mockResolvedValue(undefined);
    const listCompanies = vi.spyOn(db, "listCompaniesForAgencyOwner").mockResolvedValue([]);
    const caller = appRouter.createCaller(createContext("agency_operator"));

    await expect(caller.agency.getProfile()).resolves.toBeUndefined();
    await expect(caller.agency.listEntrustedCompanies()).resolves.toEqual([]);
    expect(getProfile).toHaveBeenCalledWith(91);
    expect(listCompanies).toHaveBeenCalledWith(91);
  });

  it("rejects customer and super-admin sessions before agency management queries run", async () => {
    const getProfile = vi.spyOn(db, "getAgencyForOwner").mockResolvedValue(undefined);
    const listCompanies = vi.spyOn(db, "listCompaniesForAgencyOwner").mockResolvedValue([]);
    await expect(appRouter.createCaller(createContext("client")).agency.getProfile()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller(createContext("super_admin")).agency.listEntrustedCompanies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getProfile).not.toHaveBeenCalled();
    expect(listCompanies).not.toHaveBeenCalled();
  });
});

describe("platform management access", () => {
  it("allows a super administrator to read platform enterprise and agency lists", async () => {
    const listCompanies = vi.spyOn(db, "listCompaniesForPlatform").mockResolvedValue([]);
    const listAgencies = vi.spyOn(db, "listAgenciesForPlatform").mockResolvedValue([]);
    const caller = appRouter.createCaller(createContext("super_admin"));

    await expect(caller.platform.listCompanies()).resolves.toEqual([]);
    await expect(caller.platform.listAgencies()).resolves.toEqual([]);
    expect(listCompanies).toHaveBeenCalledOnce();
    expect(listAgencies).toHaveBeenCalledOnce();
  });

  it("rejects customer and agency sessions before platform list queries run", async () => {
    const listCompanies = vi.spyOn(db, "listCompaniesForPlatform").mockResolvedValue([]);
    const listAgencies = vi.spyOn(db, "listAgenciesForPlatform").mockResolvedValue([]);

    await expect(appRouter.createCaller(createContext("client")).platform.listCompanies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller(createContext("client")).platform.listAgencies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller(createContext("agency_operator")).platform.listCompanies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller(createContext("agency_operator")).platform.listAgencies()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(listCompanies).not.toHaveBeenCalled();
    expect(listAgencies).not.toHaveBeenCalled();
  });
});
