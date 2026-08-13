import express from "express";
import { createServer, type Server } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { persistLocalBusinessContract, persistLocalEmployeeContract, persistLocalTaxDeclaration } from "./localFileStorage";
import { registerLocalFileRoutes } from "./localFiles.routes";
import { sdk } from "./_core/sdk";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
let server: Server | undefined;
let uploadRoot: string | undefined;

async function startApp() {
  uploadRoot = await mkdtemp(path.join(os.tmpdir(), "qiban-file-route-test-"));
  process.env.LOCAL_UPLOAD_DIR = uploadRoot;
  const app = express();
  registerLocalFileRoutes(app);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server address unavailable");
  return `http://127.0.0.1:${address.port}`;
}

afterEach(async () => {
  vi.restoreAllMocks();
  delete process.env.LOCAL_UPLOAD_DIR;
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
  server = undefined;
  if (uploadRoot) await rm(uploadRoot, { recursive: true, force: true });
  uploadRoot = undefined;
});

describe("local file HTTP routes", () => {
  it("rejects an unsupported media type before accepting binary content", async () => {
    const baseUrl = await startApp();
    const response = await fetch(`${baseUrl}/api/files/licenses`, {
      method: "PUT",
      headers: { "Content-Type": "text/plain" },
      body: "not a business license",
    });
    expect(response.status).toBe(415);
    await expect(response.json()).resolves.toMatchObject({ error: "UNSUPPORTED_MEDIA_TYPE" });
  });

  it("stores a valid signed-in upload and never exposes it as a static public path", async () => {
    const baseUrl = await startApp();
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 16, role: "user" } as never);
    const createMetadata = vi.spyOn(db, "createUploadedFile").mockResolvedValue();

    const response = await fetch(`${baseUrl}/api/files/licenses`, {
      method: "PUT",
      headers: { "Content-Type": "image/png", "X-File-Name": encodeURIComponent("营业执照.png") },
      body: png,
    });
    expect(response.status).toBe(201);
    const result = await response.json() as { file: { id: string; url: string; originalFileName: string } };
    expect(result.file.url).toBe(`/api/files/${result.file.id}`);
    expect(result.file.originalFileName).toBe("营业执照.png");
    expect(createMetadata).toHaveBeenCalledWith(expect.objectContaining({ ownerUserId: 16, mediaType: "image/png" }));
  });

  it("stores customer business and employee contracts under separate private categories", async () => {
    const baseUrl = await startApp();
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 16, role: "client" } as never);
    vi.spyOn(db, "assertClientActiveCompanyAccess").mockResolvedValue({ id: 44 } as never);
    const createMetadata = vi.spyOn(db, "createUploadedFile").mockResolvedValue();

    const headers = { "Content-Type": "image/png", "X-Company-Id": "44" };
    const businessResponse = await fetch(`${baseUrl}/api/files/contracts`, { method: "PUT", headers: { ...headers, "X-File-Name": encodeURIComponent("采购合同.png") }, body: png });
    const employeeResponse = await fetch(`${baseUrl}/api/files/employee-contracts`, { method: "PUT", headers: { ...headers, "X-File-Name": encodeURIComponent("劳动合同.png") }, body: png });

    expect(businessResponse.status).toBe(201);
    expect(employeeResponse.status).toBe(201);
    await expect(businessResponse.json()).resolves.toMatchObject({ file: { url: expect.stringContaining("?companyId=44") } });
    await expect(employeeResponse.json()).resolves.toMatchObject({ file: { url: expect.stringContaining("?companyId=44") } });
    expect(createMetadata).toHaveBeenCalledWith(expect.objectContaining({ ownerUserId: 16, companyId: 44, category: "business_contract" }));
    expect(createMetadata).toHaveBeenCalledWith(expect.objectContaining({ ownerUserId: 16, companyId: 44, category: "employee_contract" }));
  });

  it("requires authentication before serving a private business license", async () => {
    const baseUrl = await startApp();
    vi.spyOn(sdk, "authenticateRequest").mockRejectedValue(new Error("no session"));
    const response = await fetch(`${baseUrl}/api/files/6dce7a94-0e6d-4b3f-8e28-bcfe18d6c702`);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "UNAUTHORIZED" });
  });

  it("requires the agency-scoped access check before an agency operator can preview a declaration file", async () => {
    const baseUrl = await startApp();
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 16, role: "agency_operator" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: "3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15", category: "tax_declaration" } as never);
    const scopedAccess = vi.spyOn(db, "getDeclarationDocumentAccessibleToUser").mockResolvedValue(undefined);

    const response = await fetch(`${baseUrl}/api/files/3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15`);
    expect(response.status).toBe(404);
    expect(scopedAccess).toHaveBeenCalledWith("3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15", 16, true);
  });

  it("does not give an administrator blanket access to a customer business contract", async () => {
    const baseUrl = await startApp();
    const fileId = "f9d76ab8-a5e3-4e2f-81a5-8a4a5ad56e15";
    await persistLocalBusinessContract({ fileId, declaredMediaType: "image/png", originalFileName: "客户合同.png", content: png, rootDirectory: uploadRoot });
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 16, role: "admin" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: fileId, category: "business_contract" } as never);
    const ownerAccess = vi.spyOn(db, "getUploadedFileAccessibleToUser").mockResolvedValue(undefined);

    const response = await fetch(`${baseUrl}/api/files/${fileId}`);

    expect(response.status).toBe(404);
    expect(ownerAccess).toHaveBeenCalledWith(fileId, 16, false);
  });

  it("serves an employee contract only after the current account ownership check succeeds", async () => {
    const baseUrl = await startApp();
    const fileId = "e9d76ab8-a5e3-4e2f-81a5-8a4a5ad56e15";
    const persisted = await persistLocalEmployeeContract({ fileId, declaredMediaType: "image/png", originalFileName: "劳动合同.png", content: png, rootDirectory: uploadRoot });
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 77, role: "user" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: fileId, category: "employee_contract" } as never);
    const ownerAccess = vi.spyOn(db, "getUploadedFileAccessibleToUser").mockResolvedValue({ id: fileId, ...persisted } as never);

    const response = await fetch(`${baseUrl}/api/files/${fileId}`);

    expect(response.status).toBe(200);
    expect(ownerAccess).toHaveBeenCalledWith(fileId, 77, false);
  });

  it("does not give an administrator blanket access to a customer employee contract", async () => {
    const baseUrl = await startApp();
    const fileId = "d9d76ab8-a5e3-4e2f-81a5-8a4a5ad56e15";
    await persistLocalEmployeeContract({ fileId, declaredMediaType: "image/png", originalFileName: "劳动合同.png", content: png, rootDirectory: uploadRoot });
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 16, role: "admin" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: fileId, category: "employee_contract" } as never);
    const ownerAccess = vi.spyOn(db, "getUploadedFileAccessibleToUser").mockResolvedValue(undefined);

    const response = await fetch(`${baseUrl}/api/files/${fileId}`);

    expect(response.status).toBe(404);
    expect(ownerAccess).toHaveBeenCalledWith(fileId, 16, false);
  });

  it("requires a client company context before serving a company-scoped contract", async () => {
    const baseUrl = await startApp();
    const fileId = "c9d76ab8-a5e3-4e2f-81a5-8a4a5ad56e15";
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 77, role: "client" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: fileId, companyId: 44, category: "business_contract" } as never);

    const response = await fetch(`${baseUrl}/api/files/${fileId}`);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "COMPANY_REQUIRED" });
  });

  it("rejects a client request that supplies another active company context", async () => {
    const baseUrl = await startApp();
    const fileId = "b9d76ab8-a5e3-4e2f-81a5-8a4a5ad56e15";
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 77, role: "client" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: fileId, companyId: 44, category: "business_contract" } as never);
    const companyAccess = vi.spyOn(db, "assertClientActiveCompanyAccess").mockResolvedValue({ id: 45 } as never);

    const response = await fetch(`${baseUrl}/api/files/${fileId}?companyId=45`);

    expect(response.status).toBe(404);
    expect(companyAccess).toHaveBeenCalledWith(77, 45);
  });

  it("serves a company contract when the client supplies its owning active company", async () => {
    const baseUrl = await startApp();
    const fileId = "a9d76ab8-a5e3-4e2f-81a5-8a4a5ad56e15";
    const persisted = await persistLocalBusinessContract({ fileId, declaredMediaType: "image/png", originalFileName: "隔离合同.png", content: png, rootDirectory: uploadRoot });
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 77, role: "client" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: fileId, companyId: 44, category: "business_contract" } as never);
    vi.spyOn(db, "assertClientActiveCompanyAccess").mockResolvedValue({ id: 44 } as never);
    const ownerAccess = vi.spyOn(db, "getUploadedFileAccessibleToUser").mockResolvedValue({ id: fileId, ...persisted } as never);

    const response = await fetch(`${baseUrl}/api/files/${fileId}?companyId=44`);

    expect(response.status).toBe(200);
    expect(ownerAccess).toHaveBeenCalledWith(fileId, 77, false);
  });

  it("serves a declaration file to the owning enterprise only after the company-scoped check succeeds", async () => {
    const baseUrl = await startApp();
    const persisted = await persistLocalTaxDeclaration({ fileId: "3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15", declaredMediaType: "image/png", originalFileName: "申报表.png", content: png, rootDirectory: uploadRoot });
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({ id: 77, role: "user" } as never);
    vi.spyOn(db, "getUploadedFileById").mockResolvedValue({ id: "3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15", category: "tax_declaration" } as never);
    const scopedAccess = vi.spyOn(db, "getDeclarationDocumentAccessibleToUser").mockResolvedValue({ id: "3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15", ...persisted } as never);

    const response = await fetch(`${baseUrl}/api/files/3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15`);
    expect(response.status).toBe(200);
    expect(scopedAccess).toHaveBeenCalledWith("3ed76ab8-a5e3-4e2f-81a5-8a4a5ad56e15", 77, false);
  });
});
