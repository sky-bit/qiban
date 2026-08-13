import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function clientContext(): TrpcContext {
  return {
    user: { id: 401, openId: "loan-client", email: "loan@example.com", name: "企业客户", loginMethod: "local_password", role: "client", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: {} as TrpcContext["req"], res: {} as TrpcContext["res"],
  };
}

function superAdminContext(): TrpcContext {
  return { ...clientContext(), user: { ...clientContext().user!, id: 402, role: "super_admin", loginMethod: "backoffice_password" } };
}

describe("loan assessment routes", () => {
  it("records a consented external-query visit against the current client and company", async () => {
    const create = vi.spyOn(db, "createLoanAssessmentEvent").mockResolvedValueOnce(undefined);
    const caller = appRouter.createCaller(clientContext());
    await expect(caller.loanAssessments.recordQueryOpen({ companyId: 71, provider: "enterprise_credit", consent: true })).resolves.toEqual({ success: true });
    expect(create).toHaveBeenCalledWith({ companyId: 71, userId: 401, provider: "enterprise_credit", eventType: "query_opened" });
  });

  it("binds a returned file to the chosen provider, company and current client", async () => {
    const create = vi.spyOn(db, "createLoanAssessmentEvent").mockResolvedValueOnce(undefined);
    const caller = appRouter.createCaller(clientContext());
    await expect(caller.loanAssessments.recordFileReturned({ companyId: 71, provider: "jellyfish_report", fileId: "4c79831c-4a96-4338-8943-7f816ecf3c9e", consent: true })).resolves.toEqual({ success: true });
    expect(create).toHaveBeenCalledWith({ companyId: 71, userId: 401, provider: "jellyfish_report", eventType: "file_returned", fileId: "4c79831c-4a96-4338-8943-7f816ecf3c9e" });
  });

  it("does not allow a client to read the platform-wide loan assessment audit", async () => {
    const caller = appRouter.createCaller(clientContext());
    await expect(caller.loanAssessments.listForPlatform()).rejects.toThrow();
  });

  it("allows only the super administrator to obtain platform audit rows", async () => {
    const list = vi.spyOn(db, "listLoanAssessmentEventsForPlatform").mockResolvedValueOnce([]);
    const caller = appRouter.createCaller(superAdminContext());
    await expect(caller.loanAssessments.listForPlatform({ companyId: 71 })).resolves.toEqual([]);
    expect(list).toHaveBeenCalledWith(71);
  });
});
