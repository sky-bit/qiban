import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import express from "express";
import * as db from "./db";
import {
  MAX_LICENSE_FILE_BYTES,
  persistLocalBusinessContract,
  persistLocalBusinessLicense,
  persistLocalEmployeeContract,
  persistLocalLoanAssessment,
  persistLocalTaxDeclaration,
  readLocalBusinessLicense,
  removeLocalBusinessLicense,
} from "./localFileStorage";
import { sdk } from "./_core/sdk";

const ACCEPTED_UPLOAD_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

function getSingleHeaderValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function decodeFileNameHeader(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function getRequestedCompanyId(req: Request): number | null {
  const raw = Array.isArray(req.query.companyId) ? req.query.companyId[0] : req.query.companyId;
  const companyId = Number(raw);
  return Number.isSafeInteger(companyId) && companyId > 0 ? companyId : null;
}

async function getAuthenticatedUser(req: Request, res: Response) {
  try {
    return await sdk.authenticateRequest(req);
  } catch {
    res.status(401).json({ error: "UNAUTHORIZED", message: "请先登录后再访问营业执照文件" });
    return null;
  }
}

function encodeContentDispositionFilename(fileName: string): string {
  return `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

async function getClientCompanyId(req: Request, res: Response, user: { id: number; role: string }): Promise<number | null> {
  if (user.role !== "client") {
    res.status(403).json({ error: "FORBIDDEN", message: "仅客户账号可上传企业合同文件" });
    return null;
  }
  const companyId = Number(getSingleHeaderValue(req.headers["x-company-id"]));
  if (!Number.isSafeInteger(companyId) || companyId <= 0) {
    res.status(400).json({ error: "COMPANY_REQUIRED", message: "请指定已认证通过的企业" });
    return null;
  }
  try {
    await db.assertClientActiveCompanyAccess(user.id, companyId);
    return companyId;
  } catch (error) {
    res.status(403).json({ error: "COMPANY_ACCESS_DENIED", message: error instanceof Error ? error.message : "无权操作该企业" });
    return null;
  }
}

/**
 * Registers raw-binary routes rather than a public static directory. This keeps
 * each license behind current-session and ownership checks.
 */
export function registerLocalFileRoutes(app: Express): void {
  app.put(
    "/api/files/licenses",
    (req, res, next) => {
      const mediaType = getSingleHeaderValue(req.headers["content-type"]);
      if (!mediaType || !ACCEPTED_UPLOAD_TYPES.has(mediaType.split(";", 1)[0].trim().toLowerCase())) {
        res.status(415).json({ error: "UNSUPPORTED_MEDIA_TYPE", message: "仅支持 JPG、PNG 或 PDF 格式" });
        return;
      }
      next();
    },
    express.raw({ type: () => true, limit: MAX_LICENSE_FILE_BYTES }),
    async (req, res) => {
      const user = await getAuthenticatedUser(req, res);
      if (!user) return;

      const content = req.body;
      if (!Buffer.isBuffer(content)) {
        res.status(400).json({ error: "INVALID_FILE", message: "未接收到有效的文件内容" });
        return;
      }

      const fileId = randomUUID();
      let persisted: Awaited<ReturnType<typeof persistLocalBusinessLicense>> | undefined;
      try {
        persisted = await persistLocalBusinessLicense({
          fileId,
          originalFileName: decodeFileNameHeader(getSingleHeaderValue(req.headers["x-file-name"])),
          declaredMediaType: getSingleHeaderValue(req.headers["content-type"])?.split(";", 1)[0].trim(),
          content,
        });

        await db.createUploadedFile({
          id: fileId,
          ownerUserId: user.id,
          category: "business_license",
          storageKey: persisted.storageKey,
          originalFileName: persisted.originalFileName,
          mediaType: persisted.mediaType,
          sizeBytes: persisted.sizeBytes,
          sha256: persisted.sha256,
        });

        res.status(201).json({
          file: {
            id: fileId,
            originalFileName: persisted.originalFileName,
            mediaType: persisted.mediaType,
            sizeBytes: persisted.sizeBytes,
            url: `/api/files/${fileId}`,
          },
        });
      } catch (error) {
        if (persisted) {
          await removeLocalBusinessLicense(persisted.storageKey).catch(() => undefined);
        }
        const message = error instanceof Error ? error.message : "营业执照保存失败";
        res.status(400).json({ error: "LICENSE_UPLOAD_FAILED", message });
      }
    },
  );

  app.put(
    "/api/files/declarations",
    (req, res, next) => {
      const mediaType = getSingleHeaderValue(req.headers["content-type"]);
      if (!mediaType || !ACCEPTED_UPLOAD_TYPES.has(mediaType.split(";", 1)[0].trim().toLowerCase())) {
        res.status(415).json({ error: "UNSUPPORTED_MEDIA_TYPE", message: "仅支持 JPG、PNG 或 PDF 格式的申报文件" });
        return;
      }
      next();
    },
    express.raw({ type: () => true, limit: MAX_LICENSE_FILE_BYTES }),
    async (req, res) => {
      const user = await getAuthenticatedUser(req, res);
      if (!user) return;
      if (user.role !== "agency_operator") {
        res.status(403).json({ error: "FORBIDDEN", message: "仅代理记账机构管理账号可上传申报文件" });
        return;
      }
      const agency = await db.getAgencyForOwner(user.id);
      if (!agency) {
        res.status(409).json({ error: "AGENCY_PROFILE_REQUIRED", message: "请先完善代理记账机构资料后再上传申报文件" });
        return;
      }
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: "INVALID_FILE", message: "未接收到有效的申报文件内容" });
        return;
      }

      const fileId = randomUUID();
      let persisted: Awaited<ReturnType<typeof persistLocalTaxDeclaration>> | undefined;
      try {
        persisted = await persistLocalTaxDeclaration({
          fileId,
          originalFileName: decodeFileNameHeader(getSingleHeaderValue(req.headers["x-file-name"])),
          declaredMediaType: getSingleHeaderValue(req.headers["content-type"])?.split(";", 1)[0].trim(),
          content: req.body,
        });
        await db.createUploadedFile({
          id: fileId,
          ownerUserId: user.id,
          category: "tax_declaration",
          storageKey: persisted.storageKey,
          originalFileName: persisted.originalFileName,
          mediaType: persisted.mediaType,
          sizeBytes: persisted.sizeBytes,
          sha256: persisted.sha256,
        });
        res.status(201).json({ file: { id: fileId, originalFileName: persisted.originalFileName, mediaType: persisted.mediaType, sizeBytes: persisted.sizeBytes, url: `/api/files/${fileId}` } });
      } catch (error) {
        if (persisted) await removeLocalBusinessLicense(persisted.storageKey).catch(() => undefined);
        const message = error instanceof Error ? error.message : "申报文件保存失败";
        res.status(400).json({ error: "DECLARATION_UPLOAD_FAILED", message });
      }
    },
  );

  app.put(
    "/api/files/contracts",
    (req, res, next) => {
      const mediaType = getSingleHeaderValue(req.headers["content-type"]);
      if (!mediaType || !ACCEPTED_UPLOAD_TYPES.has(mediaType.split(";", 1)[0].trim().toLowerCase())) {
        res.status(415).json({ error: "UNSUPPORTED_MEDIA_TYPE", message: "仅支持 JPG、PNG 或 PDF 格式的业务合同" });
        return;
      }
      next();
    },
    express.raw({ type: () => true, limit: MAX_LICENSE_FILE_BYTES }),
    async (req, res) => {
      const user = await getAuthenticatedUser(req, res);
      if (!user) return;
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: "INVALID_FILE", message: "未接收到有效的业务合同内容" });
        return;
      }
      const companyId = await getClientCompanyId(req, res, user);
      if (!companyId) return;
      const fileId = randomUUID();
      let persisted: Awaited<ReturnType<typeof persistLocalBusinessContract>> | undefined;
      try {
        persisted = await persistLocalBusinessContract({
          fileId,
          originalFileName: decodeFileNameHeader(getSingleHeaderValue(req.headers["x-file-name"])),
          declaredMediaType: getSingleHeaderValue(req.headers["content-type"])?.split(";", 1)[0].trim(),
          content: req.body,
        });
        await db.createUploadedFile({ id: fileId, ownerUserId: user.id, companyId, category: "business_contract", storageKey: persisted.storageKey, originalFileName: persisted.originalFileName, mediaType: persisted.mediaType, sizeBytes: persisted.sizeBytes, sha256: persisted.sha256 });
        res.status(201).json({ file: { id: fileId, originalFileName: persisted.originalFileName, mediaType: persisted.mediaType, sizeBytes: persisted.sizeBytes, url: `/api/files/${fileId}?companyId=${companyId}` } });
      } catch (error) {
        if (persisted) await removeLocalBusinessLicense(persisted.storageKey).catch(() => undefined);
        const message = error instanceof Error ? error.message : "业务合同保存失败";
        res.status(400).json({ error: "BUSINESS_CONTRACT_UPLOAD_FAILED", message });
      }
    },
  );

  app.put(
    "/api/files/employee-contracts",
    (req, res, next) => {
      const mediaType = getSingleHeaderValue(req.headers["content-type"]);
      if (!mediaType || !ACCEPTED_UPLOAD_TYPES.has(mediaType.split(";", 1)[0].trim().toLowerCase())) {
        res.status(415).json({ error: "UNSUPPORTED_MEDIA_TYPE", message: "仅支持 JPG、PNG 或 PDF 格式的员工合同" });
        return;
      }
      next();
    },
    express.raw({ type: () => true, limit: MAX_LICENSE_FILE_BYTES }),
    async (req, res) => {
      const user = await getAuthenticatedUser(req, res);
      if (!user) return;
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: "INVALID_FILE", message: "未接收到有效的员工合同内容" });
        return;
      }
      const companyId = await getClientCompanyId(req, res, user);
      if (!companyId) return;
      const fileId = randomUUID();
      let persisted: Awaited<ReturnType<typeof persistLocalEmployeeContract>> | undefined;
      try {
        persisted = await persistLocalEmployeeContract({
          fileId,
          originalFileName: decodeFileNameHeader(getSingleHeaderValue(req.headers["x-file-name"])),
          declaredMediaType: getSingleHeaderValue(req.headers["content-type"])?.split(";", 1)[0].trim(),
          content: req.body,
        });
        await db.createUploadedFile({ id: fileId, ownerUserId: user.id, companyId, category: "employee_contract", storageKey: persisted.storageKey, originalFileName: persisted.originalFileName, mediaType: persisted.mediaType, sizeBytes: persisted.sizeBytes, sha256: persisted.sha256 });
        res.status(201).json({ file: { id: fileId, originalFileName: persisted.originalFileName, mediaType: persisted.mediaType, sizeBytes: persisted.sizeBytes, url: `/api/files/${fileId}?companyId=${companyId}` } });
      } catch (error) {
        if (persisted) await removeLocalBusinessLicense(persisted.storageKey).catch(() => undefined);
        const message = error instanceof Error ? error.message : "员工合同保存失败";
        res.status(400).json({ error: "EMPLOYEE_CONTRACT_UPLOAD_FAILED", message });
      }
    },
  );

  app.put(
    "/api/files/loan-assessments",
    (req, res, next) => {
      const mediaType = getSingleHeaderValue(req.headers["content-type"]);
      if (!mediaType || !ACCEPTED_UPLOAD_TYPES.has(mediaType.split(";", 1)[0].trim().toLowerCase())) {
        res.status(415).json({ error: "UNSUPPORTED_MEDIA_TYPE", message: "仅支持 JPG、PNG 或 PDF 格式的贷款评估回传文件" });
        return;
      }
      next();
    },
    express.raw({ type: () => true, limit: MAX_LICENSE_FILE_BYTES }),
    async (req, res) => {
      const user = await getAuthenticatedUser(req, res);
      if (!user) return;
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: "INVALID_FILE", message: "未接收到有效的贷款评估回传文件" });
        return;
      }
      const companyId = await getClientCompanyId(req, res, user);
      if (!companyId) return;
      const fileId = randomUUID();
      let persisted: Awaited<ReturnType<typeof persistLocalLoanAssessment>> | undefined;
      try {
        persisted = await persistLocalLoanAssessment({ fileId, originalFileName: decodeFileNameHeader(getSingleHeaderValue(req.headers["x-file-name"])), declaredMediaType: getSingleHeaderValue(req.headers["content-type"])?.split(";", 1)[0].trim(), content: req.body });
        await db.createUploadedFile({ id: fileId, ownerUserId: user.id, companyId, category: "loan_assessment", storageKey: persisted.storageKey, originalFileName: persisted.originalFileName, mediaType: persisted.mediaType, sizeBytes: persisted.sizeBytes, sha256: persisted.sha256 });
        res.status(201).json({ file: { id: fileId, originalFileName: persisted.originalFileName, mediaType: persisted.mediaType, sizeBytes: persisted.sizeBytes, url: `/api/files/${fileId}?companyId=${companyId}` } });
      } catch (error) {
        if (persisted) await removeLocalBusinessLicense(persisted.storageKey).catch(() => undefined);
        const message = error instanceof Error ? error.message : "贷款评估回传文件保存失败";
        res.status(400).json({ error: "LOAN_ASSESSMENT_UPLOAD_FAILED", message });
      }
    },
  );

  app.get("/api/files/:fileId", async (req, res) => {
    const user = await getAuthenticatedUser(req, res);
    if (!user) return;

    try {
      const candidate = await db.getUploadedFileById(req.params.fileId);
      const isClientCompanyFile = user.role === "client" && (candidate?.category === "business_contract" || candidate?.category === "employee_contract" || candidate?.category === "loan_assessment");
      if (isClientCompanyFile) {
        const requestedCompanyId = getRequestedCompanyId(req);
        if (!requestedCompanyId) {
          res.status(400).json({ error: "COMPANY_REQUIRED", message: "请指定当前企业后再读取私有文件" });
          return;
        }
        try {
          await db.assertClientActiveCompanyAccess(user.id, requestedCompanyId);
        } catch {
          res.status(404).json({ error: "NOT_FOUND", message: "未找到可访问的私有文件" });
          return;
        }
        if (candidate?.companyId !== requestedCompanyId) {
          res.status(404).json({ error: "NOT_FOUND", message: "未找到可访问的私有文件" });
          return;
        }
      }
      const file = candidate?.category === "loan_assessment"
        ? await db.getLoanAssessmentFileAccessible(req.params.fileId, user.id, user.role === "super_admin")
        : candidate?.category === "tax_declaration"
        ? await db.getDeclarationDocumentAccessibleToUser(req.params.fileId, user.id, user.role === "agency_operator")
        : candidate?.category === "business_contract" || candidate?.category === "employee_contract"
          ? await db.getUploadedFileAccessibleToUser(req.params.fileId, user.id, false)
        : await db.getUploadedFileAccessibleToUser(req.params.fileId, user.id, user.role === "admin");
      if (!file) {
        res.status(404).json({ error: "NOT_FOUND", message: "未找到可访问的私有文件" });
        return;
      }

      const content = await readLocalBusinessLicense(file.storageKey);
      res.set({
        "Cache-Control": "private, no-store",
        "Content-Type": file.mediaType,
        "Content-Length": String(content.length),
        "Content-Disposition": encodeContentDispositionFilename(file.originalFileName),
        "X-Content-Type-Options": "nosniff",
      });
      res.send(content);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        res.status(404).json({ error: "FILE_MISSING", message: "私有文件不存在或已被清理" });
        return;
      }
      console.error("[LocalFiles] Failed to read private file", error);
      res.status(500).json({ error: "FILE_READ_FAILED", message: "私有文件读取失败" });
    }
  });
}
