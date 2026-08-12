import { describe, expect, it, vi } from "vitest";
import { createCompanyApplication, databaseProvider } from "./db";

type FakeFile = { id: string };

function createDatabaseDouble(options: { ownedFile?: FakeFile; insertId?: number } = {}) {
  const insertValues = vi.fn().mockResolvedValue([{ insertId: options.insertId ?? 701 }]);
  const insert = vi.fn(() => ({ values: insertValues }));
  const selectLimit = vi.fn().mockResolvedValue(options.ownedFile ? [options.ownedFile] : []);
  const selectWhere = vi.fn(() => ({ limit: selectLimit }));
  const selectFrom = vi.fn(() => ({ where: selectWhere }));
  const select = vi.fn(() => ({ from: selectFrom }));

  return {
    client: { select, insert },
    insert,
    insertValues,
  };
}

describe("createCompanyApplication", () => {
  it("persists a user-owned uploaded license ID into the company application", async () => {
    const database = createDatabaseDouble({ ownedFile: { id: "owned-license" }, insertId: 701 });
    const provider = vi.spyOn(databaseProvider, "getDb").mockResolvedValue(database.client as never);

    await expect(
      createCompanyApplication({
        ownerUserId: 8,
        name: "企伴测试有限公司",
        creditCode: "91310000MA1K123456",
        legalPerson: "张三",
        licenseFileId: "owned-license",
      }),
    ).resolves.toBe(701);

    expect(database.insertValues).toHaveBeenCalledWith({
      ownerUserId: 8,
      name: "企伴测试有限公司",
      creditCode: "91310000MA1K123456",
      legalPerson: "张三",
      licenseFileId: "owned-license",
      status: "pending",
    });
    provider.mockRestore();
  });

  it("rejects a license that is not owned by the submitting user", async () => {
    const database = createDatabaseDouble();
    const provider = vi.spyOn(databaseProvider, "getDb").mockResolvedValue(database.client as never);

    await expect(
      createCompanyApplication({
        ownerUserId: 8,
        name: "企伴测试有限公司",
        creditCode: "91310000MA1K123456",
        licenseFileId: "other-users-license",
      }),
    ).rejects.toThrow("营业执照文件不存在，或不属于当前用户");
    expect(database.insert).not.toHaveBeenCalled();
    provider.mockRestore();
  });

  it("allows an application to be submitted without an attachment", async () => {
    const database = createDatabaseDouble({ insertId: 702 });
    const provider = vi.spyOn(databaseProvider, "getDb").mockResolvedValue(database.client as never);

    await expect(
      createCompanyApplication({
        ownerUserId: 8,
        name: "无附件测试有限公司",
        creditCode: "91310000MA1K654321",
      }),
    ).resolves.toBe(702);
    expect(database.insertValues).toHaveBeenCalledWith({
      ownerUserId: 8,
      name: "无附件测试有限公司",
      creditCode: "91310000MA1K654321",
      legalPerson: null,
      licenseFileId: null,
      status: "pending",
    });
    provider.mockRestore();
  });
});
