import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function clientContext(): TrpcContext {
  return {
    user: { id: 201, openId: "client-tax-history", email: "client@example.com", name: "企业客户", loginMethod: "local_password", role: "client", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

function agencyContext(): TrpcContext {
  return { ...clientContext(), user: { ...clientContext().user!, id: 202, role: "agency_operator", loginMethod: "backoffice_password" } };
}

describe("published tax service history routes", () => {
  it("binds a customer history list to the active customer identity and company", async () => {
    const list = vi.spyOn(db, "listPublishedTaxServiceHistory").mockResolvedValueOnce([]);
    const caller = appRouter.createCaller(clientContext());
    await expect(caller.declarations.listPublishedHistory({ companyId: 88 })).resolves.toEqual([]);
    expect(list).toHaveBeenCalledWith(88, 201, false);
  });

  it("binds a customer period-detail request to the same company scope", async () => {
    const detail = vi.spyOn(db, "getPublishedTaxServiceHistoryDetail").mockResolvedValueOnce(undefined);
    const caller = appRouter.createCaller(clientContext());
    await expect(caller.declarations.getPublishedHistoryDetail({ companyId: 88, declarationFileId: 901 })).resolves.toBeUndefined();
    expect(detail).toHaveBeenCalledWith(88, 901, 201, false);
  });

  it("does not allow an agency backoffice session to use customer history endpoints", async () => {
    const caller = appRouter.createCaller(agencyContext());
    await expect(caller.declarations.listPublishedHistory({ companyId: 88 })).rejects.toThrow();
  });
});
