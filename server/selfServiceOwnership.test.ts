import { describe, expect, it, vi } from "vitest";
import { createBusinessContract, createEmployeeContract, databaseProvider } from "./db";

function createDatabaseDouble(selectResults: Array<unknown[]>) {
  const insertValues = vi.fn().mockResolvedValue([{ insertId: 901 }]);
  const insert = vi.fn(() => ({ values: insertValues }));
  const selectLimit = vi.fn();
  for (const result of selectResults) selectLimit.mockResolvedValueOnce(result);
  const selectWhere = vi.fn(() => ({ limit: selectLimit }));
  const selectFrom = vi.fn(() => ({ where: selectWhere }));
  const select = vi.fn(() => ({ from: selectFrom }));
  return { client: { select, insert }, insert, insertValues };
}

const activeCompany = { id: 44, status: "active" };

describe("client self-service ownership boundaries", () => {
  it("rejects attaching another enterprise's uploaded business contract", async () => {
    const database = createDatabaseDouble([[activeCompany], []]);
    const provider = vi.spyOn(databaseProvider, "getDb").mockResolvedValue(database.client as never);

    await expect(createBusinessContract({ ownerUserId: 11, companyId: 44, fileId: "11111111-1111-4111-8111-111111111111", title: "外部合同" })).rejects.toThrow("不属于当前企业");
    expect(database.insert).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it("rejects an employee contract unless employee and file both belong to the active enterprise", async () => {
    const database = createDatabaseDouble([[activeCompany], [{ id: 31 }], []]);
    const provider = vi.spyOn(databaseProvider, "getDb").mockResolvedValue(database.client as never);

    await expect(createEmployeeContract({ ownerUserId: 11, companyId: 44, employeeId: 31, fileId: "22222222-2222-4222-8222-222222222222" })).rejects.toThrow("员工合同文件不存在，或不属于当前企业");
    expect(database.insert).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it("only creates a business-contract record after active-company and company-file checks succeed", async () => {
    const database = createDatabaseDouble([[activeCompany], [{ id: "owned-contract" }]]);
    const provider = vi.spyOn(databaseProvider, "getDb").mockResolvedValue(database.client as never);

    await expect(createBusinessContract({ ownerUserId: 11, companyId: 44, fileId: "33333333-3333-4333-8333-333333333333", title: "自有合同", counterparty: "合作方" })).resolves.toBe(901);
    expect(database.insertValues).toHaveBeenCalledWith(expect.objectContaining({ ownerUserId: 11, companyId: 44, title: "自有合同", counterparty: "合作方", status: "uploaded" }));
    provider.mockRestore();
  });
});
