import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export const MAX_LICENSE_FILE_BYTES = 10 * 1024 * 1024;

const MEDIA_TYPE_TO_EXTENSION = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "application/pdf": ".pdf",
} as const;

export type LicenseMediaType = keyof typeof MEDIA_TYPE_TO_EXTENSION;

export type PersistedLocalLicense = {
  storageKey: string;
  originalFileName: string;
  mediaType: LicenseMediaType;
  sizeBytes: number;
  sha256: string;
};

function isLicenseMediaType(value: string): value is LicenseMediaType {
  return Object.prototype.hasOwnProperty.call(MEDIA_TYPE_TO_EXTENSION, value);
}

/** Local files are private runtime data, never files served by Vite or Express static middleware. */
export function getLocalUploadRoot(): string {
  const configuredRoot = process.env.LOCAL_UPLOAD_DIR;
  return path.resolve(configuredRoot || path.join("/tmp", "qiban-runtime", "licenses"));
}

export function detectLicenseMediaType(content: Buffer): LicenseMediaType | null {
  if (content.length >= 3 && content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return "image/jpeg";
  }
  if (
    content.length >= 8 &&
    content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (content.length >= 5 && content.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    return "application/pdf";
  }
  return null;
}

export function sanitizeOriginalFileName(fileName: string | undefined, mediaType: LicenseMediaType): string {
  const fallback = `business-license${MEDIA_TYPE_TO_EXTENSION[mediaType]}`;
  if (!fileName) return fallback;

  const basename = path.basename(fileName)
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, "-")
    .trim()
    .slice(0, 200);

  return basename || fallback;
}

function assertSafeStorageKey(storageKey: string): void {
  if (!/^(licenses|declarations|contracts|employee-contracts|loan-assessments)\/[0-9a-f]{8}-[0-9a-f-]{27}\.(jpg|png|pdf)$/i.test(storageKey)) {
    throw new Error("Invalid local storage key");
  }
}

function getAbsoluteFilePath(storageKey: string, rootDirectory: string): string {
  assertSafeStorageKey(storageKey);
  const root = path.resolve(rootDirectory);
  const absolutePath = path.resolve(root, storageKey);
  if (!absolutePath.startsWith(`${root}${path.sep}`)) {
    throw new Error("Invalid local storage path");
  }
  return absolutePath;
}

export async function persistLocalBusinessLicense(input: {
  fileId: string;
  originalFileName?: string;
  declaredMediaType?: string;
  content: Buffer;
  rootDirectory?: string;
}): Promise<PersistedLocalLicense> {
  const { content } = input;
  if (!Buffer.isBuffer(content) || content.length === 0) {
    throw new Error("营业执照文件不能为空");
  }
  if (content.length > MAX_LICENSE_FILE_BYTES) {
    throw new Error("营业执照文件不得超过 10 MB");
  }
  if (!/^[0-9a-f-]{36}$/i.test(input.fileId)) {
    throw new Error("Invalid file identifier");
  }

  const detectedMediaType = detectLicenseMediaType(content);
  if (!detectedMediaType) {
    throw new Error("仅支持有效的 JPG、PNG 或 PDF 营业执照文件");
  }
  if (input.declaredMediaType && !isLicenseMediaType(input.declaredMediaType)) {
    throw new Error("不支持的营业执照文件类型");
  }
  if (input.declaredMediaType && input.declaredMediaType !== detectedMediaType) {
    throw new Error("文件类型与实际文件内容不一致");
  }

  const storageKey = `licenses/${input.fileId}${MEDIA_TYPE_TO_EXTENSION[detectedMediaType]}`;
  const rootDirectory = input.rootDirectory || getLocalUploadRoot();
  const absolutePath = getAbsoluteFilePath(storageKey, rootDirectory);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true, mode: 0o700 });

  const temporaryPath = `${absolutePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temporaryPath, content, { flag: "wx", mode: 0o600 });
    await fs.rename(temporaryPath, absolutePath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true }).catch(() => undefined);
    throw error;
  }

  return {
    storageKey,
    originalFileName: sanitizeOriginalFileName(input.originalFileName, detectedMediaType),
    mediaType: detectedMediaType,
    sizeBytes: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
  };
}

/** Stores a declaration file under the same private root but an isolated key namespace. */
export async function persistLocalTaxDeclaration(input: {
  fileId: string;
  originalFileName?: string;
  declaredMediaType?: string;
  content: Buffer;
  rootDirectory?: string;
}): Promise<PersistedLocalLicense> {
  const { content } = input;
  if (!Buffer.isBuffer(content) || content.length === 0) throw new Error("申报文件不能为空");
  if (content.length > MAX_LICENSE_FILE_BYTES) throw new Error("申报文件不得超过 10 MB");
  if (!/^[0-9a-f-]{36}$/i.test(input.fileId)) throw new Error("Invalid file identifier");

  const detectedMediaType = detectLicenseMediaType(content);
  if (!detectedMediaType) throw new Error("仅支持有效的 JPG、PNG 或 PDF 申报文件");
  if (input.declaredMediaType && !isLicenseMediaType(input.declaredMediaType)) throw new Error("不支持的申报文件类型");
  if (input.declaredMediaType && input.declaredMediaType !== detectedMediaType) throw new Error("文件类型与实际文件内容不一致");

  const storageKey = `declarations/${input.fileId}${MEDIA_TYPE_TO_EXTENSION[detectedMediaType]}`;
  const rootDirectory = input.rootDirectory || getLocalUploadRoot();
  const absolutePath = getAbsoluteFilePath(storageKey, rootDirectory);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true, mode: 0o700 });
  const temporaryPath = `${absolutePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temporaryPath, content, { flag: "wx", mode: 0o600 });
    await fs.rename(temporaryPath, absolutePath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true }).catch(() => undefined);
    throw error;
  }
  return {
    storageKey,
    originalFileName: sanitizeOriginalFileName(input.originalFileName, detectedMediaType),
    mediaType: detectedMediaType,
    sizeBytes: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
  };
}

async function persistLocalContractDocument(input: {
  fileId: string;
  originalFileName?: string;
  declaredMediaType?: string;
  content: Buffer;
  rootDirectory?: string;
  namespace: "contracts" | "employee-contracts" | "loan-assessments";
  documentLabel: string;
}): Promise<PersistedLocalLicense> {
  const { content } = input;
  if (!Buffer.isBuffer(content) || content.length === 0) throw new Error(`${input.documentLabel}不能为空`);
  if (content.length > MAX_LICENSE_FILE_BYTES) throw new Error(`${input.documentLabel}不得超过 10 MB`);
  if (!/^[0-9a-f-]{36}$/i.test(input.fileId)) throw new Error("Invalid file identifier");
  const detectedMediaType = detectLicenseMediaType(content);
  if (!detectedMediaType) throw new Error(`仅支持有效的 JPG、PNG 或 PDF ${input.documentLabel}`);
  if (input.declaredMediaType && !isLicenseMediaType(input.declaredMediaType)) throw new Error(`不支持的${input.documentLabel}类型`);
  if (input.declaredMediaType && input.declaredMediaType !== detectedMediaType) throw new Error("文件类型与实际文件内容不一致");

  const storageKey = `${input.namespace}/${input.fileId}${MEDIA_TYPE_TO_EXTENSION[detectedMediaType]}`;
  const rootDirectory = input.rootDirectory || getLocalUploadRoot();
  const absolutePath = getAbsoluteFilePath(storageKey, rootDirectory);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true, mode: 0o700 });
  const temporaryPath = `${absolutePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temporaryPath, content, { flag: "wx", mode: 0o600 });
    await fs.rename(temporaryPath, absolutePath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true }).catch(() => undefined);
    throw error;
  }
  return {
    storageKey,
    originalFileName: sanitizeOriginalFileName(input.originalFileName, detectedMediaType),
    mediaType: detectedMediaType,
    sizeBytes: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
  };
}

/** Stores a customer-owned business contract outside all agency declaration namespaces. */
export async function persistLocalBusinessContract(input: Omit<Parameters<typeof persistLocalContractDocument>[0], "namespace" | "documentLabel">): Promise<PersistedLocalLicense> {
  return persistLocalContractDocument({ ...input, namespace: "contracts", documentLabel: "业务合同文件" });
}

/** Stores a customer-owned employment agreement outside business-contract and agency namespaces. */
export async function persistLocalEmployeeContract(input: Omit<Parameters<typeof persistLocalContractDocument>[0], "namespace" | "documentLabel">): Promise<PersistedLocalLicense> {
  return persistLocalContractDocument({ ...input, namespace: "employee-contracts", documentLabel: "员工合同文件" });
}

/** Stores a customer-returned credit-assessment document in its own private namespace. */
export async function persistLocalLoanAssessment(input: Omit<Parameters<typeof persistLocalContractDocument>[0], "namespace" | "documentLabel">): Promise<PersistedLocalLicense> {
  return persistLocalContractDocument({ ...input, namespace: "loan-assessments", documentLabel: "贷款评估回传文件" });
}

export async function readLocalBusinessLicense(
  storageKey: string,
  rootDirectory = getLocalUploadRoot(),
): Promise<Buffer> {
  return fs.readFile(getAbsoluteFilePath(storageKey, rootDirectory));
}

export async function removeLocalBusinessLicense(
  storageKey: string,
  rootDirectory = getLocalUploadRoot(),
): Promise<void> {
  await fs.rm(getAbsoluteFilePath(storageKey, rootDirectory), { force: true });
}
