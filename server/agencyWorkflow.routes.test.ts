import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createAgencyContext(): TrpcContext {
  return {
    user: { id: 117, openId: "agency-owner", email: "agency@example.com", name: "代理记账机构", loginMethod: "backoffice_password", role: "agency_operator", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

function createClientContext(): TrpcContext {
  return { ...createAgencyContext(), user: { ...createAgencyContext().user!, id: 118, role: "client" } };
}

describe("agency declaration workflow routes", () => {
  it("binds a declaration registration to the current agency operator", async () => {
    const register = vi.spyOn(db, "createDeclarationFile").mockResolvedValueOnce(901);
    const caller = appRouter.createCaller(createAgencyContext());
    await expect(caller.declarations.registerUploadedFile({ companyId: 41, fileId: "a0f4c28d-a843-414f-ad84-98f2fe47b975", period: "2026-07", documentType: "vat_return" })).resolves.toBe(901);
    expect(register).toHaveBeenCalledWith({ agencyOwnerUserId: 117, companyId: 41, fileId: "a0f4c28d-a843-414f-ad84-98f2fe47b975", period: "2026-07", documentType: "vat_return" });
  });

  it("does not allow a client account to register an agency declaration", async () => {
    const caller = appRouter.createCaller(createClientContext());
    await expect(caller.declarations.registerUploadedFile({ companyId: 41, fileId: "a0f4c28d-a843-414f-ad84-98f2fe47b975", period: "2026-07", documentType: "vat_return" })).rejects.toThrow();
  });

  it("binds advice publication to the reviewing agency operator", async () => {
    const publish = vi.spyOn(db, "publishFinancialAdvice").mockResolvedValueOnce(undefined);
    const caller = appRouter.createCaller(createAgencyContext());
    await expect(caller.financialAdvices.publish({ adviceId: 731 })).resolves.toEqual({ success: true });
    expect(publish).toHaveBeenCalledWith({ agencyOwnerUserId: 117, adviceId: 731 });
  });
});
