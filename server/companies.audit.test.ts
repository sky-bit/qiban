import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createContext(role: "client" | "super_admin"): TrpcContext {
  return {
    user: {
      id: role === "super_admin" ? 1 : 2,
      openId: `${role}-review-test`,
      name: role,
      email: null,
      loginMethod: "manus",
      role,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("companies.auditApplication", () => {
  it("lets a super administrator approve a pending enterprise", async () => {
    const audit = vi.spyOn(db, "auditCompanyApplication").mockResolvedValueOnce();
    const caller = appRouter.createCaller(createContext("super_admin"));

    await expect(caller.companies.auditApplication({ companyId: 9, status: "active" })).resolves.toEqual({ success: true });
    expect(audit).toHaveBeenCalledWith({ companyId: 9, status: "active" });
  });

  it("requires a rejection reason", async () => {
    const caller = appRouter.createCaller(createContext("super_admin"));
    await expect(caller.companies.auditApplication({ companyId: 9, status: "rejected" })).rejects.toThrow("拒绝企业申请时必须填写原因");
  });

  it("blocks customer sessions from enterprise audit", async () => {
    const caller = appRouter.createCaller(createContext("client"));
    await expect(caller.companies.auditApplication({ companyId: 9, status: "active" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
