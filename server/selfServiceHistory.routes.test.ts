import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";

function createContext(userId: number): TrpcContext {
  return {
    user: { id: userId, openId: `user-${userId}`, name: "测试用户", email: "user@example.com", loginMethod: "password", role: "client", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

afterEach(() => vi.restoreAllMocks());

describe("self-service analysis history routes", () => {
  it("returns no business-contract history when the company-scoped helper finds no records for another enterprise", async () => {
    const listHistory = vi.spyOn(db, "listContractAnalysesForCompany").mockResolvedValue([]);
    const result = await appRouter.createCaller(createContext(17)).contracts.listHistory({ companyId: 44, contractId: 300 });
    expect(result).toEqual([]);
    expect(listHistory).toHaveBeenCalledWith(17, 44, 300);
  });

  it("returns no employee-contract history when the company-scoped helper finds no records for another enterprise", async () => {
    const listHistory = vi.spyOn(db, "listEmployeeContractAnalysesForCompany").mockResolvedValue([]);
    const result = await appRouter.createCaller(createContext(17)).employees.listContractHistory({ companyId: 44, employeeContractId: 400 });
    expect(result).toEqual([]);
    expect(listHistory).toHaveBeenCalledWith(17, 44, 400);
  });
});
