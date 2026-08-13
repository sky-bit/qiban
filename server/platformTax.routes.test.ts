import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { describe, expect, it, vi } from "vitest";

function clientContext(): TrpcContext {
  return {
    user: { id: 601, openId: "platform-tax-client", email: "client@example.com", name: "企业客户", loginMethod: "local_password", role: "client", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

function superAdminContext(): TrpcContext {
  return { ...clientContext(), user: { ...clientContext().user!, id: 602, role: "super_admin", loginMethod: "backoffice_password" } };
}

describe("platform tax routes", () => {
  it("rejects a customer before any platform tax query runs", async () => {
    const list = vi.spyOn(db, "listTaxRecordsForCompany");
    const caller = appRouter.createCaller(clientContext());

    await expect(caller.platform.tax.listRecords({ companyId: 71 })).rejects.toThrow();
    expect(list).not.toHaveBeenCalled();
  });

  it("lets a super administrator read records in admin access mode", async () => {
    const list = vi.spyOn(db, "listTaxRecordsForCompany").mockResolvedValueOnce([]);
    const caller = appRouter.createCaller(superAdminContext());

    await expect(caller.platform.tax.listRecords({ companyId: 71 })).resolves.toEqual([]);
    expect(list).toHaveBeenCalledWith(71, 602, true);
  });

  it("writes a validated zero-value record only through the super-admin route", async () => {
    const save = vi.spyOn(db, "upsertTaxRecord").mockResolvedValueOnce(undefined);
    const caller = appRouter.createCaller(superAdminContext());
    const input = { companyId: 71, period: "2026-08", taxType: "联调税种", income: 0, cost: 0, profit: 0, taxPayable: 0, taxPaid: 0, remark: "可清理", status: "accepted" as const };

    await expect(caller.platform.tax.upsertRecord(input)).resolves.toEqual({ success: true });
    expect(save).toHaveBeenCalledWith(input);
  });

  it("binds a cost-advice write to the current super-admin identity", async () => {
    const save = vi.spyOn(db, "createCostAdvice").mockResolvedValueOnce(undefined);
    const caller = appRouter.createCaller(superAdminContext());

    await expect(caller.platform.tax.createCostAdvice({ companyId: 71, period: "2026-08", category: "联调票据", suggestedAmount: 0, reason: "可清理" })).resolves.toEqual({ success: true });
    expect(save).toHaveBeenCalledWith({ companyId: 71, period: "2026-08", category: "联调票据", suggestedAmount: 0, reason: "可清理", createdByUserId: 602 });
  });
});
