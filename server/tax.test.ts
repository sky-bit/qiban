import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createContext(role: "client" | "agency_operator"): TrpcContext {
  return {
    user: { id: role === "agency_operator" ? 31 : 32, openId: `tax-${role}-test`, name: role, email: null, loginMethod: role === "agency_operator" ? "backoffice_password" : "password", role, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("tax service routes", () => {
  it("returns an empty tax-record collection to the current enterprise customer", async () => {
    const list = vi.spyOn(db, "listTaxRecordsForCompany").mockResolvedValueOnce([]);
    const caller = appRouter.createCaller(createContext("client"));

    await expect(caller.tax.listRecords({ companyId: 4 })).resolves.toEqual([]);
    expect(list).toHaveBeenCalledWith(4, 32, false);
  });

  it("returns cost-ticket advice to the current enterprise customer", async () => {
    const expected = [{ id: 1, companyId: 4, period: "2026-08", category: "票据归集", suggestedAmount: "0.00", reason: "联调" }];
    const list = vi.spyOn(db, "listCostAdvicesForCompany").mockResolvedValueOnce(expected as never);
    const caller = appRouter.createCaller(createContext("client"));

    await expect(caller.tax.listCostAdvices({ companyId: 4 })).resolves.toEqual(expected);
    expect(list).toHaveBeenCalledWith(4, 32, false);
  });

  it("rejects an agency account before customer-facing tax reads run", async () => {
    const listRecords = vi.spyOn(db, "listTaxRecordsForCompany");
    const listAdvice = vi.spyOn(db, "listCostAdvicesForCompany");
    const caller = appRouter.createCaller(createContext("agency_operator"));

    await expect(caller.tax.listRecords({ companyId: 4 })).rejects.toThrow();
    await expect(caller.tax.listCostAdvices({ companyId: 4 })).rejects.toThrow();
    expect(listRecords).not.toHaveBeenCalled();
    expect(listAdvice).not.toHaveBeenCalled();
  });

  it("allows an assigned agency operator to upsert a validated tax record", async () => {
    const access = vi.spyOn(db, "assertAgencyCompanyAccess").mockResolvedValue(undefined);
    const upsert = vi.spyOn(db, "upsertTaxRecord").mockResolvedValueOnce();
    const caller = appRouter.createCaller(createContext("agency_operator"));

    await expect(caller.tax.upsertRecord({ companyId: 4, period: "2026-08", taxType: "增值税", income: 200000, status: "submitted" })).resolves.toEqual({ success: true });
    expect(access).toHaveBeenCalledWith(31, 4);
    expect(upsert).toHaveBeenCalledWith({ companyId: 4, period: "2026-08", taxType: "增值税", income: 200000, status: "submitted" });
  });

  it("rejects invalid service periods before agency access or storage", async () => {
    const access = vi.spyOn(db, "assertAgencyCompanyAccess").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createContext("agency_operator"));
    await expect(caller.tax.upsertRecord({ companyId: 4, period: "2026-13", taxType: "增值税", status: "submitted" })).rejects.toThrow("期间格式须为 YYYY-MM");
    expect(access).not.toHaveBeenCalled();
  });

  it("blocks client accounts from creating a cost-ticket advice", async () => {
    const caller = appRouter.createCaller(createContext("client"));
    await expect(caller.tax.createCostAdvice({ companyId: 4, period: "2026-08", category: "差旅", suggestedAmount: 5000, reason: "补充项目现场差旅票据" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("records the agency operator identity after verifying enterprise assignment", async () => {
    const access = vi.spyOn(db, "assertAgencyCompanyAccess").mockResolvedValue(undefined);
    const createAdvice = vi.spyOn(db, "createCostAdvice").mockResolvedValueOnce();
    const caller = appRouter.createCaller(createContext("agency_operator"));

    await expect(caller.tax.createCostAdvice({ companyId: 4, period: "2026-08", category: "差旅", suggestedAmount: 5000, reason: "补充项目现场差旅票据" })).resolves.toEqual({ success: true });
    expect(access).toHaveBeenCalledWith(31, 4);
    expect(createAdvice).toHaveBeenCalledWith({ companyId: 4, createdByUserId: 31, period: "2026-08", category: "差旅", suggestedAmount: 5000, reason: "补充项目现场差旅票据" });
  });
});
