import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectLicenseMediaType,
  persistLocalBusinessLicense,
  persistLocalLoanAssessment,
  persistLocalTaxDeclaration,
  readLocalBusinessLicense,
  removeLocalBusinessLicense,
} from "./localFileStorage";

const temporaryDirectories: string[] = [];

async function createTemporaryRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "qiban-license-test-"));
  temporaryDirectories.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory => fs.rm(directory, { recursive: true, force: true })));
});

describe("local business-license storage", () => {
  it("recognizes only supported file signatures", () => {
    expect(detectLicenseMediaType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectLicenseMediaType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectLicenseMediaType(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(detectLicenseMediaType(Buffer.from("not a supported document"))).toBeNull();
  });

  it("persists a validated PDF privately and reads it back", async () => {
    const rootDirectory = await createTemporaryRoot();
    const content = Buffer.from("%PDF-1.7\nprivate license content");
    const persisted = await persistLocalBusinessLicense({
      fileId: randomUUID(),
      originalFileName: "../营业执照.pdf",
      declaredMediaType: "application/pdf",
      content,
      rootDirectory,
    });

    expect(persisted.storageKey).toMatch(/^licenses\/[0-9a-f-]{36}\.pdf$/);
    expect(persisted.originalFileName).not.toContain("../");
    await expect(readLocalBusinessLicense(persisted.storageKey, rootDirectory)).resolves.toEqual(content);

    await removeLocalBusinessLicense(persisted.storageKey, rootDirectory);
    await expect(readLocalBusinessLicense(persisted.storageKey, rootDirectory)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects content whose declared type does not match its bytes", async () => {
    const rootDirectory = await createTemporaryRoot();
    await expect(
      persistLocalBusinessLicense({
        fileId: randomUUID(),
        declaredMediaType: "image/png",
        content: Buffer.from("%PDF-1.7"),
        rootDirectory,
      }),
    ).rejects.toThrow("文件类型与实际文件内容不一致");
  });

  it("stores a tax declaration under an isolated private declaration namespace", async () => {
    const rootDirectory = await createTemporaryRoot();
    const content = Buffer.from("%PDF-1.7\nmonthly declaration");
    const persisted = await persistLocalTaxDeclaration({ fileId: randomUUID(), declaredMediaType: "application/pdf", content, rootDirectory });
    expect(persisted.storageKey).toMatch(/^declarations\/[0-9a-f-]{36}\.pdf$/);
    await expect(readLocalBusinessLicense(persisted.storageKey, rootDirectory)).resolves.toEqual(content);
  });

  it("stores a loan-assessment return file under its own private namespace", async () => {
    const rootDirectory = await createTemporaryRoot();
    const content = Buffer.from("%PDF-1.7\nloan assessment return");
    const persisted = await persistLocalLoanAssessment({ fileId: randomUUID(), declaredMediaType: "application/pdf", content, rootDirectory });
    expect(persisted.storageKey).toMatch(/^loan-assessments\/[0-9a-f-]{36}\.pdf$/);
    await expect(readLocalBusinessLicense(persisted.storageKey, rootDirectory)).resolves.toEqual(content);
  });
});
