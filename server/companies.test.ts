import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createUserContext(): TrpcContext {
  return {
    user: {
      id: 88,
      openId: "qiban-company-test-user",
      email: "company-test@example.com",
      name: "企业测试用户",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("companies.submitApplication", () => {
  it("stores an uploaded license ID only under the submitting user", async () => {
    const createCompanyApplication = vi
      .spyOn(db, "createCompanyApplication")
      .mockResolvedValueOnce(501);
    const caller = appRouter.createCaller(createUserContext());

    const result = await caller.companies.submitApplication({
      name: "企伴测试有限公司",
      creditCode: "91310000ma1k123456",
      legalPerson: "张三",
      licenseFileId: "8d2b4e62-d049-4eb7-8cda-31a0e9ef3195",
    });

    expect(result).toEqual({ id: 501, status: "pending" });
    expect(createCompanyApplication).toHaveBeenCalledWith({
      ownerUserId: 88,
      name: "企伴测试有限公司",
      creditCode: "91310000MA1K123456",
      legalPerson: "张三",
      licenseFileId: "8d2b4e62-d049-4eb7-8cda-31a0e9ef3195",
    });
  });

  it("rejects a credit code that is not 18 uppercase alphanumeric characters", async () => {
    const caller = appRouter.createCaller(createUserContext());

    await expect(
      caller.companies.submitApplication({
        name: "企伴测试有限公司",
        creditCode: "invalid-code",
      }),
    ).rejects.toThrow("统一社会信用代码须为 18 位数字或大写字母");
  });

  it("returns a duplicate-code error from the persistence layer", async () => {
    vi.spyOn(db, "createCompanyApplication").mockRejectedValueOnce({ code: "ER_DUP_ENTRY" });
    const caller = appRouter.createCaller(createUserContext());

    await expect(
      caller.companies.submitApplication({
        name: "企伴测试有限公司",
        creditCode: "91310000MA1K123456",
      }),
    ).rejects.toThrow("该统一社会信用代码已提交，不允许重复申请");
  });
});

describe("companies.listMine", () => {
  it("does not expose client enterprise records through the client-only route to a super administrator", async () => {
    const listCompanies = vi.spyOn(db, "listCompaniesForUser").mockResolvedValueOnce([]);
    const superAdminContext: TrpcContext = {
      ...createUserContext(),
      user: { ...createUserContext().user!, role: "super_admin" },
    };

    await expect(appRouter.createCaller(superAdminContext).companies.listMine()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(listCompanies).not.toHaveBeenCalled();
  });
});

describe("companies.getById", () => {
  it("passes the current user identity into the enterprise access check", async () => {
    const company = {
      id: 12,
      name: "企伴测试有限公司",
      creditCode: "91310000MA1K123456",
      legalPerson: null,
      status: "active" as const,
      rejectReason: null,
      healthScore: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const getCompany = vi.spyOn(db, "getCompanyAccessibleToUser").mockResolvedValueOnce(company);
    const caller = appRouter.createCaller(createUserContext());

    await expect(caller.companies.getById({ companyId: 12 })).resolves.toEqual(company);
    expect(getCompany).toHaveBeenCalledWith(12, 88, false);
  });

  it("does not disclose a company when the scoped access query returns no record", async () => {
    vi.spyOn(db, "getCompanyAccessibleToUser").mockResolvedValueOnce(undefined);
    const caller = appRouter.createCaller(createUserContext());

    await expect(caller.companies.getById({ companyId: 12 })).rejects.toThrow("未找到可访问的企业档案");
  });
});
