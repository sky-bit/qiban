import { and, desc, eq, or } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/mysql2";
import { agencies, backofficeAccounts, businessContracts, companies, contractAnalyses, costAdvices, declarationAnalyses, declarationFiles, employeeContractAnalyses, employeeContracts, employees, financialAdvices, InsertUploadedFile, InsertUser, loanAssessmentEvents, localAccounts, taxRecords, uploadedFiles, users } from "../drizzle/schema";

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

/** Injectable database accessor used by narrow persistence-layer regression tests. */
export const databaseProvider = { getDb };

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await databaseProvider.getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export class LocalAccountEmailExistsError extends Error {
  constructor() {
    super("该邮箱已注册，请直接登录或使用其他邮箱");
    this.name = "LocalAccountEmailExistsError";
  }
}

export function normalizeLocalAccountEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function createLocalAccount(input: {
  email: string;
  displayName?: string;
  passwordHash: string;
}) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法注册账号");
  const email = normalizeLocalAccountEmail(input.email);
  const existing = await db.select({ id: localAccounts.id }).from(localAccounts).where(eq(localAccounts.email, email)).limit(1);
  if (existing[0]) throw new LocalAccountEmailExistsError();

  const openId = `local:${randomUUID()}`;
  const now = new Date();
  const inserted = await db.insert(users).values({
    openId,
    name: input.displayName?.trim() || email,
    email,
    loginMethod: "password",
    role: "client",
    lastSignedIn: now,
  });
  const userId = Number(inserted[0].insertId);
  try {
    await db.insert(localAccounts).values({ userId, email, passwordHash: input.passwordHash });
  } catch (error) {
    await db.delete(users).where(eq(users.id, userId)).catch(() => undefined);
    const code = (error as { code?: string }).code;
    if (code === "ER_DUP_ENTRY") throw new LocalAccountEmailExistsError();
    throw error;
  }
  const user = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!user) throw new Error("本地账号创建后无法读取用户资料");
  return user;
}

export async function getLocalAccountWithUser(email: string) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法登录");
  return (
    await db
      .select({ account: localAccounts, user: users })
      .from(localAccounts)
      .innerJoin(users, eq(localAccounts.userId, users.id))
      .where(eq(localAccounts.email, normalizeLocalAccountEmail(email)))
      .limit(1)
  )[0];
}

export class BackofficeUsernameExistsError extends Error {
  constructor() {
    super("该后台账号已存在，请使用其他账号名");
    this.name = "BackofficeUsernameExistsError";
  }
}

export function normalizeBackofficeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export async function createBackofficeAccount(input: {
  username: string;
  displayName?: string;
  passwordHash: string;
  role: "super_admin" | "agency_operator";
  createdByUserId?: number;
  mustChangePassword?: boolean;
}) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法开通后台账号");
  const username = normalizeBackofficeUsername(input.username);
  const existing = await db.select({ id: backofficeAccounts.id }).from(backofficeAccounts).where(eq(backofficeAccounts.username, username)).limit(1);
  if (existing[0]) throw new BackofficeUsernameExistsError();

  const now = new Date();
  const inserted = await db.insert(users).values({
    openId: `backoffice:${randomUUID()}`,
    name: input.displayName?.trim() || username,
    loginMethod: "backoffice_password",
    role: input.role,
    lastSignedIn: now,
  });
  const userId = Number(inserted[0].insertId);
  try {
    await db.insert(backofficeAccounts).values({
      userId,
      username,
      passwordHash: input.passwordHash,
      createdByUserId: input.createdByUserId ?? null,
      mustChangePassword: input.mustChangePassword ?? true,
      status: "active",
    });
  } catch (error) {
    await db.delete(users).where(eq(users.id, userId)).catch(() => undefined);
    const code = (error as { code?: string }).code;
    if (code === "ER_DUP_ENTRY") throw new BackofficeUsernameExistsError();
    throw error;
  }
  const user = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!user) throw new Error("后台账号创建后无法读取用户资料");
  return user;
}

export async function getBackofficeAccountWithUser(username: string) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法登录后台");
  return (
    await db
      .select({ account: backofficeAccounts, user: users })
      .from(backofficeAccounts)
      .innerJoin(users, eq(backofficeAccounts.userId, users.id))
      .where(eq(backofficeAccounts.username, normalizeBackofficeUsername(username)))
      .limit(1)
  )[0];
}

export async function getBackofficeAccountByUserId(userId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法读取后台账号");
  return (
    await db
      .select({ account: backofficeAccounts, user: users })
      .from(backofficeAccounts)
      .innerJoin(users, eq(backofficeAccounts.userId, users.id))
      .where(eq(backofficeAccounts.userId, userId))
      .limit(1)
  )[0];
}

export async function ensureSuperAdminBootstrap(passwordHash: string) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法初始化超级管理员");
  const existing = await db.select({ id: backofficeAccounts.id }).from(backofficeAccounts).where(eq(backofficeAccounts.username, "admin")).limit(1);
  if (existing[0]) return false;
  await createBackofficeAccount({
    username: "admin",
    displayName: "企伴超级管理员",
    passwordHash,
    role: "super_admin",
    mustChangePassword: true,
  });
  return true;
}

export async function updateBackofficePassword(input: { userId: number; passwordHash: string }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法修改后台密码");
  await db.update(backofficeAccounts).set({ passwordHash: input.passwordHash, mustChangePassword: false }).where(eq(backofficeAccounts.userId, input.userId));
}

export async function updateBackofficeLastSignedIn(userId: number): Promise<void> {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法更新后台登录状态");
  const now = new Date();
  await db.update(backofficeAccounts).set({ lastSignedIn: now }).where(eq(backofficeAccounts.userId, userId));
  await db.update(users).set({ lastSignedIn: now }).where(eq(users.id, userId));
}

export async function updateUserLastSignedIn(userId: number): Promise<void> {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，暂时无法更新登录状态");
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userId));
}

export async function createUploadedFile(file: InsertUploadedFile): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("数据库不可用，无法保存营业执照文件元数据");
  await db.insert(uploadedFiles).values(file);
}

export async function getUploadedFileById(fileId: string) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取文件元数据");
  return (await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, fileId)).limit(1))[0];
}

/**
 * A regular user may access a document that they uploaded or one associated
 * with one of their companies; administrators may inspect all documents.
 */
export async function getUploadedFileAccessibleToUser(
  fileId: string,
  userId: number,
  isAdmin: boolean,
) {
  const db = await getDb();
  if (!db) throw new Error("数据库不可用，无法读取营业执照文件元数据");

  if (isAdmin) {
    const result = await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, fileId)).limit(1);
    return result[0];
  }

  const result = await db
    .select({ file: uploadedFiles })
    .from(uploadedFiles)
    .leftJoin(companies, eq(companies.licenseFileId, uploadedFiles.id))
    .where(
      and(
        eq(uploadedFiles.id, fileId),
        or(eq(uploadedFiles.ownerUserId, userId), eq(companies.ownerUserId, userId)),
      ),
    )
    .limit(1);

  return result[0]?.file;
}

export async function createLoanAssessmentEvent(input: {
  companyId: number;
  userId: number;
  provider: "enterprise_credit" | "personal_credit" | "jellyfish_report";
  eventType: "query_opened" | "file_returned";
  fileId?: string;
}) {
  await assertClientActiveCompanyAccess(input.userId, input.companyId);
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存贷款评估记录");
  if (input.fileId) {
    const file = await db.select({ id: uploadedFiles.id }).from(uploadedFiles).where(and(eq(uploadedFiles.id, input.fileId), eq(uploadedFiles.companyId, input.companyId), eq(uploadedFiles.ownerUserId, input.userId), eq(uploadedFiles.category, "loan_assessment"))).limit(1);
    if (!file[0]) throw new Error("回传文件不存在或不属于当前企业");
  }
  await db.insert(loanAssessmentEvents).values({ ...input, consentVersion: "loan-assessment-v1", fileId: input.fileId || null });
}

export async function listLoanAssessmentEventsForCompany(companyId: number, userId: number) {
  await assertClientActiveCompanyAccess(userId, companyId);
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取贷款评估记录");
  return db.select({ event: loanAssessmentEvents, file: uploadedFiles }).from(loanAssessmentEvents).leftJoin(uploadedFiles, eq(uploadedFiles.id, loanAssessmentEvents.fileId)).where(eq(loanAssessmentEvents.companyId, companyId)).orderBy(desc(loanAssessmentEvents.createdAt));
}

export async function listLoanAssessmentEventsForPlatform(companyId?: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取贷款评估审计记录");
  const query = db.select({ event: loanAssessmentEvents, company: companies, user: users, file: uploadedFiles }).from(loanAssessmentEvents).innerJoin(companies, eq(companies.id, loanAssessmentEvents.companyId)).innerJoin(users, eq(users.id, loanAssessmentEvents.userId)).leftJoin(uploadedFiles, eq(uploadedFiles.id, loanAssessmentEvents.fileId));
  return (companyId ? query.where(eq(loanAssessmentEvents.companyId, companyId)) : query).orderBy(desc(loanAssessmentEvents.createdAt));
}

export async function getLoanAssessmentFileAccessible(fileId: string, userId: number, isSuperAdmin: boolean) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取贷款评估回传文件");
  if (isSuperAdmin) return (await db.select().from(uploadedFiles).where(and(eq(uploadedFiles.id, fileId), eq(uploadedFiles.category, "loan_assessment"))).limit(1))[0];
  return (await db.select({ file: uploadedFiles }).from(uploadedFiles).innerJoin(companies, eq(companies.id, uploadedFiles.companyId)).where(and(eq(uploadedFiles.id, fileId), eq(uploadedFiles.category, "loan_assessment"), eq(companies.ownerUserId, userId))).limit(1))[0]?.file;
}

export async function createCompanyApplication(input: {
  ownerUserId: number;
  name: string;
  creditCode: string;
  legalPerson?: string;
  licenseFileId?: string;
}): Promise<number> {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法提交企业申请");

  if (input.licenseFileId) {
    const file = await db
      .select({ id: uploadedFiles.id })
      .from(uploadedFiles)
      .where(
        and(
          eq(uploadedFiles.id, input.licenseFileId),
          eq(uploadedFiles.ownerUserId, input.ownerUserId),
          eq(uploadedFiles.category, "business_license"),
        ),
      )
      .limit(1);
    if (!file[0]) throw new Error("营业执照文件不存在，或不属于当前用户");
  }

  const result = await db.insert(companies).values({
    ownerUserId: input.ownerUserId,
    name: input.name,
    creditCode: input.creditCode,
    legalPerson: input.legalPerson || null,
    licenseFileId: input.licenseFileId || null,
    status: "pending",
  });
  return Number(result[0].insertId);
}

export async function listCompaniesForUser(userId: number, isAdmin: boolean) {
  const db = await getDb();
  if (!db) throw new Error("数据库不可用，无法读取企业档案");

  const baseQuery = db
    .select({
      id: companies.id,
      name: companies.name,
      creditCode: companies.creditCode,
      legalPerson: companies.legalPerson,
      agencyId: companies.agencyId,
      status: companies.status,
      rejectReason: companies.rejectReason,
      licenseFileId: companies.licenseFileId,
      createdAt: companies.createdAt,
      updatedAt: companies.updatedAt,
    })
    .from(companies);

  if (isAdmin) return baseQuery.orderBy(desc(companies.createdAt));
  return baseQuery.where(eq(companies.ownerUserId, userId)).orderBy(desc(companies.createdAt));
}

export async function getCompanyAccessibleToUser(companyId: number, userId: number, isAdmin: boolean) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取企业档案");

  const query = db
    .select({
      id: companies.id,
      name: companies.name,
      creditCode: companies.creditCode,
      legalPerson: companies.legalPerson,
      status: companies.status,
      rejectReason: companies.rejectReason,
      healthScore: companies.healthScore,
      createdAt: companies.createdAt,
      updatedAt: companies.updatedAt,
    })
    .from(companies)
    .where(isAdmin ? eq(companies.id, companyId) : and(eq(companies.id, companyId), eq(companies.ownerUserId, userId)))
    .limit(1);

  return (await query)[0];
}

export async function assertClientActiveCompanyAccess(userId: number, companyId: number) {
  const company = await getCompanyAccessibleToUser(companyId, userId, false);
  if (!company) throw new Error("未找到当前账号可管理的企业");
  if (company.status !== "active") throw new Error("仅已认证通过的企业可使用财税、合同和员工服务");
  return company;
}

export async function auditCompanyApplication(input: {
  companyId: number;
  status: "active" | "rejected";
  rejectReason?: string;
}): Promise<void> {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法审核企业申请");
  const rejectReason = input.rejectReason?.trim();
  if (input.status === "rejected" && !rejectReason) {
    throw new Error("拒绝企业申请时必须填写原因");
  }

  const result = await db
    .update(companies)
    .set({
      status: input.status,
      rejectReason: input.status === "rejected" ? rejectReason : null,
    })
    .where(eq(companies.id, input.companyId));

  if (Number(result[0].affectedRows) === 0) throw new Error("企业申请不存在或已被删除");
}

async function getActiveCompanyForService(companyId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取企业服务状态");
  const company = await db
    .select({ id: companies.id, status: companies.status })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company[0]) throw new Error("企业档案不存在");
  if (company[0].status !== "active") throw new Error("仅已开通企业可维护或查看财税服务数据");
  return { db, company: company[0] };
}

export async function listTaxRecordsForCompany(companyId: number, userId: number, isAdmin: boolean) {
  const company = await getCompanyAccessibleToUser(companyId, userId, isAdmin);
  if (!company) throw new Error("未找到可访问的企业档案");
  if (company.status !== "active") throw new Error("仅已开通企业可查看财税服务数据");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取申报记录");
  return db.select().from(taxRecords).where(eq(taxRecords.companyId, companyId)).orderBy(desc(taxRecords.period), desc(taxRecords.createdAt));
}

export async function listCostAdvicesForCompany(companyId: number, userId: number, isAdmin: boolean) {
  const company = await getCompanyAccessibleToUser(companyId, userId, isAdmin);
  if (!company) throw new Error("未找到可访问的企业档案");
  if (company.status !== "active") throw new Error("仅已开通企业可查看财税服务数据");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取成本票建议");
  return db.select().from(costAdvices).where(eq(costAdvices.companyId, companyId)).orderBy(desc(costAdvices.period), desc(costAdvices.createdAt));
}

export async function upsertTaxRecord(input: {
  companyId: number;
  period: string;
  taxType: string;
  income?: number;
  cost?: number;
  profit?: number;
  taxPayable?: number;
  taxPaid?: number;
  remark?: string;
  status: "draft" | "submitted" | "accepted" | "rejected";
}) {
  const { db } = await getActiveCompanyForService(input.companyId);
  const values = {
    ...input,
    income: input.income === undefined ? null : String(input.income),
    cost: input.cost === undefined ? null : String(input.cost),
    profit: input.profit === undefined ? null : String(input.profit),
    taxPayable: input.taxPayable === undefined ? null : String(input.taxPayable),
    taxPaid: input.taxPaid === undefined ? null : String(input.taxPaid),
    remark: input.remark?.trim() || null,
  };
  await db.insert(taxRecords).values(values).onDuplicateKeyUpdate({
    set: {
      income: values.income,
      cost: values.cost,
      profit: values.profit,
      taxPayable: values.taxPayable,
      taxPaid: values.taxPaid,
      remark: values.remark,
      status: values.status,
    },
  });
}

export async function createCostAdvice(input: {
  companyId: number;
  createdByUserId: number;
  period: string;
  category: string;
  suggestedAmount: number;
  reason: string;
}) {
  const { db } = await getActiveCompanyForService(input.companyId);
  await db.insert(costAdvices).values({
    ...input,
    suggestedAmount: String(input.suggestedAmount),
    category: input.category.trim(),
    reason: input.reason.trim(),
  });
}

export async function getAgencyForOwner(ownerUserId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取代理记账机构资料");
  const result = await db.select().from(agencies).where(eq(agencies.ownerUserId, ownerUserId)).limit(1);
  return result[0];
}

export async function saveAgencyProfile(input: { ownerUserId: number; name: string; contactName?: string; contactPhone?: string }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存代理记账机构资料");
  const existing = await getAgencyForOwner(input.ownerUserId);
  const values = {
    ownerUserId: input.ownerUserId,
    name: input.name.trim(),
    contactName: input.contactName?.trim() || null,
    contactPhone: input.contactPhone?.trim() || null,
    status: "active" as const,
  };
  if (existing) {
    await db.update(agencies).set(values).where(eq(agencies.id, existing.id));
    return existing.id;
  }
  const result = await db.insert(agencies).values(values);
  return Number(result[0].insertId);
}

export async function provisionAgencyWithAccount(input: {
  agencyName: string;
  contactName?: string;
  contactPhone?: string;
  username: string;
  displayName?: string;
  passwordHash: string;
  createdByUserId: number;
}) {
  const accountUser = await createBackofficeAccount({
    username: input.username,
    displayName: input.displayName,
    passwordHash: input.passwordHash,
    role: "agency_operator",
    createdByUserId: input.createdByUserId,
    mustChangePassword: true,
  });
  try {
    const agencyId = await saveAgencyProfile({
      ownerUserId: accountUser.id,
      name: input.agencyName,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
    });
    return { agencyId, accountUser };
  } catch (error) {
    const db = await databaseProvider.getDb();
    if (db) {
      await db.delete(backofficeAccounts).where(eq(backofficeAccounts.userId, accountUser.id)).catch(() => undefined);
      await db.delete(users).where(eq(users.id, accountUser.id)).catch(() => undefined);
    }
    throw error;
  }
}

export async function listAgenciesForPlatform() {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取代理记账机构");
  return db
    .select({
      id: agencies.id,
      name: agencies.name,
      contactName: agencies.contactName,
      contactPhone: agencies.contactPhone,
      status: agencies.status,
      accountStatus: backofficeAccounts.status,
      ownerUserId: agencies.ownerUserId,
      username: backofficeAccounts.username,
      mustChangePassword: backofficeAccounts.mustChangePassword,
      createdAt: agencies.createdAt,
    })
    .from(agencies)
    .innerJoin(backofficeAccounts, eq(agencies.ownerUserId, backofficeAccounts.userId))
    .orderBy(desc(agencies.createdAt));
}

export async function resetAgencyAccountPassword(input: { agencyId: number; passwordHash: string }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法重置机构账号密码");
  const [agency] = await db.select({ ownerUserId: agencies.ownerUserId }).from(agencies).where(eq(agencies.id, input.agencyId)).limit(1);
  if (!agency) throw new Error("代理记账机构不存在");
  await db.update(backofficeAccounts).set({ passwordHash: input.passwordHash, mustChangePassword: true }).where(eq(backofficeAccounts.userId, agency.ownerUserId));
}

export async function setAgencyAccountStatus(input: { agencyId: number; status: "active" | "inactive" }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法更新机构账号状态");
  const [agency] = await db.select({ id: agencies.id, ownerUserId: agencies.ownerUserId }).from(agencies).where(eq(agencies.id, input.agencyId)).limit(1);
  if (!agency) throw new Error("代理记账机构不存在");
  const accountStatus = input.status === "active" ? "active" : "suspended";
  await db.update(backofficeAccounts).set({ status: accountStatus }).where(eq(backofficeAccounts.userId, agency.ownerUserId));
  await db.update(agencies).set({ status: input.status }).where(eq(agencies.id, agency.id));
}

export async function listCompaniesForPlatform() {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取企业列表");
  return db
    .select({
      id: companies.id,
      ownerUserId: companies.ownerUserId,
      name: companies.name,
      creditCode: companies.creditCode,
      legalPerson: companies.legalPerson,
      agencyId: companies.agencyId,
      status: companies.status,
      rejectReason: companies.rejectReason,
      licenseFileId: companies.licenseFileId,
      createdAt: companies.createdAt,
      updatedAt: companies.updatedAt,
    })
    .from(companies)
    .orderBy(desc(companies.updatedAt));
}

export async function assignCompanyToAgency(input: { companyId: number; agencyId: number }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法分配企业");
  const [company] = await db.select({ id: companies.id, status: companies.status }).from(companies).where(eq(companies.id, input.companyId)).limit(1);
  if (!company) throw new Error("企业档案不存在");
  if (company.status !== "active") throw new Error("仅已认证通过的企业可分配代理记账机构");
  const [agency] = await db.select({ id: agencies.id, status: agencies.status }).from(agencies).where(eq(agencies.id, input.agencyId)).limit(1);
  if (!agency || agency.status !== "active") throw new Error("代理记账机构不存在或已停用");
  await db.update(companies).set({ agencyId: agency.id }).where(eq(companies.id, company.id));
}

export async function listCompaniesForAgencyOwner(ownerUserId: number) {
  const agency = await getAgencyForOwner(ownerUserId);
  if (!agency) return [];
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取受托企业");
  return db
    .select({
      id: companies.id,
      name: companies.name,
      creditCode: companies.creditCode,
      status: companies.status,
      legalPerson: companies.legalPerson,
      updatedAt: companies.updatedAt,
    })
    .from(companies)
    .where(eq(companies.agencyId, agency.id))
    .orderBy(desc(companies.updatedAt));
}

export async function acceptCompanyForAgency(input: { ownerUserId: number; companyId: number }) {
  const agency = await getAgencyForOwner(input.ownerUserId);
  if (!agency) throw new Error("请先完善代理记账机构资料");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法接收企业委托");
  const company = await db.select({ id: companies.id, status: companies.status, agencyId: companies.agencyId }).from(companies).where(eq(companies.id, input.companyId)).limit(1);
  if (!company[0]) throw new Error("企业档案不存在");
  if (company[0].status !== "active") throw new Error("仅已开通企业可纳入代理记账机构服务范围");
  if (company[0].agencyId && company[0].agencyId !== agency.id) throw new Error("该企业已由其他代理记账机构受托服务");
  await db.update(companies).set({ agencyId: agency.id }).where(eq(companies.id, input.companyId));
  return agency.id;
}

export async function assertAgencyCompanyAccess(ownerUserId: number, companyId: number) {
  const agency = await getAgencyForOwner(ownerUserId);
  if (!agency) throw new Error("请先完善代理记账机构资料");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法验证企业服务归属");
  const company = await db.select({ id: companies.id, status: companies.status }).from(companies).where(and(eq(companies.id, companyId), eq(companies.agencyId, agency.id))).limit(1);
  if (!company[0]) throw new Error("该企业未授权给当前代理记账机构");
  if (company[0].status !== "active") throw new Error("仅已开通企业可处理申报服务文件");
  return { agency, company: company[0] };
}

export async function createDeclarationFile(input: {
  agencyOwnerUserId: number;
  companyId: number;
  fileId: string;
  period: string;
  documentType: "vat_return" | "income_tax_return" | "financial_statement" | "other";
}) {
  await assertAgencyCompanyAccess(input.agencyOwnerUserId, input.companyId);
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存申报文件");
  const file = await db
    .select({ id: uploadedFiles.id })
    .from(uploadedFiles)
    .where(and(eq(uploadedFiles.id, input.fileId), eq(uploadedFiles.ownerUserId, input.agencyOwnerUserId), eq(uploadedFiles.category, "tax_declaration")))
    .limit(1);
  if (!file[0]) throw new Error("申报文件不存在，或不属于当前代理记账机构账号");
  const result = await db.insert(declarationFiles).values({
    companyId: input.companyId,
    fileId: input.fileId,
    uploadedByUserId: input.agencyOwnerUserId,
    period: input.period,
    documentType: input.documentType,
    status: "uploaded",
  });
  return Number(result[0].insertId);
}

export async function getDeclarationFileForAgency(ownerUserId: number, declarationFileId: number) {
  const agency = await getAgencyForOwner(ownerUserId);
  if (!agency) throw new Error("请先完善代理记账机构资料");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取申报文件");
  const result = await db
    .select({ declaration: declarationFiles, file: uploadedFiles })
    .from(declarationFiles)
    .innerJoin(companies, eq(companies.id, declarationFiles.companyId))
    .innerJoin(uploadedFiles, eq(uploadedFiles.id, declarationFiles.fileId))
    .where(and(eq(declarationFiles.id, declarationFileId), eq(companies.agencyId, agency.id)))
    .limit(1);
  return result[0];
}

export async function listDeclarationsForAgency(ownerUserId: number, companyId?: number) {
  const agency = await getAgencyForOwner(ownerUserId);
  if (!agency) return [];
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取申报文件");
  const conditions = companyId ? and(eq(companies.agencyId, agency.id), eq(declarationFiles.companyId, companyId)) : eq(companies.agencyId, agency.id);
  return db
    .select({ declaration: declarationFiles, companyName: companies.name, file: uploadedFiles })
    .from(declarationFiles)
    .innerJoin(companies, eq(companies.id, declarationFiles.companyId))
    .innerJoin(uploadedFiles, eq(uploadedFiles.id, declarationFiles.fileId))
    .where(conditions)
    .orderBy(desc(declarationFiles.createdAt));
}

export async function setDeclarationStatus(input: { declarationFileId: number; status: "uploaded" | "analyzing" | "analyzed" | "failed"; failureReason?: string }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法更新申报文件状态");
  await db.update(declarationFiles).set({ status: input.status, failureReason: input.failureReason?.trim() || null }).where(eq(declarationFiles.id, input.declarationFileId));
}

export async function saveDeclarationAnalysis(input: {
  declarationFileId: number;
  extractedData: string;
  summary: string;
  confidence?: number;
  status: "completed" | "manual_required" | "failed";
}) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存 AI 分析结果");
  const values = { ...input, confidence: input.confidence === undefined ? null : String(input.confidence) };
  await db.insert(declarationAnalyses).values(values).onDuplicateKeyUpdate({
    set: { extractedData: values.extractedData, summary: values.summary, confidence: values.confidence, status: values.status },
  });
}

export async function createFinancialAdviceDraft(input: {
  agencyOwnerUserId: number;
  companyId: number;
  declarationFileId?: number;
  title: string;
  content: string;
  priority: "high" | "medium" | "low";
}) {
  await assertAgencyCompanyAccess(input.agencyOwnerUserId, input.companyId);
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存财税建议草稿");
  const result = await db.insert(financialAdvices).values({
    companyId: input.companyId,
    declarationFileId: input.declarationFileId || null,
    title: input.title.trim(),
    content: input.content.trim(),
    priority: input.priority,
    status: "draft",
  });
  return Number(result[0].insertId);
}

export async function publishFinancialAdvice(input: { agencyOwnerUserId: number; adviceId: number }) {
  const agency = await getAgencyForOwner(input.agencyOwnerUserId);
  if (!agency) throw new Error("请先完善代理记账机构资料");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法发布财税建议");
  const advice = await db
    .select({ id: financialAdvices.id })
    .from(financialAdvices)
    .innerJoin(companies, eq(companies.id, financialAdvices.companyId))
    .where(and(eq(financialAdvices.id, input.adviceId), eq(companies.agencyId, agency.id)))
    .limit(1);
  if (!advice[0]) throw new Error("未找到当前代理记账机构可发布的财税建议");
  await db.update(financialAdvices).set({ status: "published", reviewedByUserId: input.agencyOwnerUserId, publishedAt: new Date() }).where(eq(financialAdvices.id, input.adviceId));
}

export async function listPublishedFinancialAdvices(companyId: number, userId: number, isAdmin: boolean) {
  const company = await getCompanyAccessibleToUser(companyId, userId, isAdmin);
  if (!company) throw new Error("未找到可访问的企业档案");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取财税建议");
  return db.select().from(financialAdvices).where(and(eq(financialAdvices.companyId, companyId), eq(financialAdvices.status, "published"))).orderBy(desc(financialAdvices.publishedAt));
}

/**
 * Groups every published agency review by its source declaration file. The
 * declaration_files table is deliberately the immutable monthly upload record:
 * a company can have several files and several published advices in one period.
 */
export async function listPublishedTaxServiceHistory(companyId: number, userId: number, isAdmin: boolean) {
  const company = await getCompanyAccessibleToUser(companyId, userId, isAdmin);
  if (!company) throw new Error("未找到可访问的企业档案");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取财税服务历史");
  const rows = await db
    .select({ declaration: declarationFiles, analysis: declarationAnalyses, advice: financialAdvices })
    .from(financialAdvices)
    .innerJoin(declarationFiles, eq(declarationFiles.id, financialAdvices.declarationFileId))
    .leftJoin(declarationAnalyses, eq(declarationAnalyses.declarationFileId, declarationFiles.id))
    .where(and(eq(financialAdvices.companyId, companyId), eq(financialAdvices.status, "published"), eq(declarationFiles.companyId, companyId)))
    .orderBy(desc(declarationFiles.period), desc(financialAdvices.publishedAt));

  const grouped = new Map<number, { declaration: typeof declarationFiles.$inferSelect; analysis: typeof declarationAnalyses.$inferSelect | null; advices: Array<typeof financialAdvices.$inferSelect> }>();
  for (const row of rows) {
    const existing = grouped.get(row.declaration.id);
    if (existing) {
      existing.advices.push(row.advice);
    } else {
      grouped.set(row.declaration.id, { declaration: row.declaration, analysis: row.analysis, advices: [row.advice] });
    }
  }
  return Array.from(grouped.values());
}

export async function getPublishedTaxServiceHistoryDetail(companyId: number, declarationFileId: number, userId: number, isAdmin: boolean) {
  const history = await listPublishedTaxServiceHistory(companyId, userId, isAdmin);
  return history.find(item => item.declaration.id === declarationFileId);
}

export async function getDeclarationDocumentAccessibleToUser(fileId: string, userId: number, isAdmin: boolean) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取申报文件");
  if (isAdmin) {
    return (await db
      .select({ file: uploadedFiles })
      .from(declarationFiles)
      .innerJoin(companies, eq(companies.id, declarationFiles.companyId))
      .innerJoin(agencies, eq(agencies.id, companies.agencyId))
      .innerJoin(uploadedFiles, eq(uploadedFiles.id, declarationFiles.fileId))
      .where(and(eq(declarationFiles.fileId, fileId), eq(agencies.ownerUserId, userId)))
      .limit(1))[0]?.file;
  }
  return (await db
    .select({ file: uploadedFiles })
    .from(declarationFiles)
    .innerJoin(companies, eq(companies.id, declarationFiles.companyId))
    .innerJoin(uploadedFiles, eq(uploadedFiles.id, declarationFiles.fileId))
    .where(and(eq(declarationFiles.fileId, fileId), eq(companies.ownerUserId, userId)))
    .limit(1))[0]?.file;
}

export async function listFinancialAdviceDraftsForAgency(ownerUserId: number, companyId?: number) {
  const agency = await getAgencyForOwner(ownerUserId);
  if (!agency) return [];
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取财税建议草稿");
  const conditions = companyId
    ? and(eq(companies.agencyId, agency.id), eq(financialAdvices.status, "draft"), eq(financialAdvices.companyId, companyId))
    : and(eq(companies.agencyId, agency.id), eq(financialAdvices.status, "draft"));
  return db
    .select({ advice: financialAdvices, companyName: companies.name })
    .from(financialAdvices)
    .innerJoin(companies, eq(companies.id, financialAdvices.companyId))
    .where(conditions)
    .orderBy(desc(financialAdvices.createdAt));
}

export async function listPublishedDeclarationAnalyses(companyId: number, userId: number, isAdmin: boolean) {
  const company = await getCompanyAccessibleToUser(companyId, userId, isAdmin);
  if (!company) throw new Error("未找到可访问的企业档案");
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取申报分析摘要");
  return db
    .select({ analysis: declarationAnalyses, declaration: declarationFiles })
    .from(declarationAnalyses)
    .innerJoin(declarationFiles, eq(declarationFiles.id, declarationAnalyses.declarationFileId))
    .innerJoin(financialAdvices, eq(financialAdvices.declarationFileId, declarationFiles.id))
    .where(and(eq(declarationFiles.companyId, companyId), eq(financialAdvices.status, "published")))
    .orderBy(desc(declarationAnalyses.updatedAt));
}

export async function createBusinessContract(input: {
  ownerUserId: number;
  companyId: number;
  fileId: string;
  title: string;
  counterparty?: string;
  contractType?: string;
}) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存业务合同");
  await assertClientActiveCompanyAccess(input.ownerUserId, input.companyId);
  const file = await db.select({ id: uploadedFiles.id }).from(uploadedFiles).where(and(eq(uploadedFiles.id, input.fileId), eq(uploadedFiles.ownerUserId, input.ownerUserId), eq(uploadedFiles.companyId, input.companyId), eq(uploadedFiles.category, "business_contract"))).limit(1);
  if (!file[0]) throw new Error("业务合同文件不存在，或不属于当前企业");
  const result = await db.insert(businessContracts).values({
    ownerUserId: input.ownerUserId,
    companyId: input.companyId,
    fileId: input.fileId,
    title: input.title.trim(),
    counterparty: input.counterparty?.trim() || null,
    contractType: input.contractType?.trim() || null,
    status: "uploaded",
  });
  return Number(result[0].insertId);
}

export async function listBusinessContractsForCompany(ownerUserId: number, companyId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取业务合同");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  return db
    .select({ contract: businessContracts, file: uploadedFiles })
    .from(businessContracts)
    .innerJoin(uploadedFiles, eq(uploadedFiles.id, businessContracts.fileId))
    .where(and(eq(businessContracts.ownerUserId, ownerUserId), eq(businessContracts.companyId, companyId)))
    .orderBy(desc(businessContracts.updatedAt));
}

export async function getBusinessContractForCompany(ownerUserId: number, companyId: number, contractId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取业务合同");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  return (
    await db
      .select({ contract: businessContracts, file: uploadedFiles })
      .from(businessContracts)
      .innerJoin(uploadedFiles, eq(uploadedFiles.id, businessContracts.fileId))
      .where(and(eq(businessContracts.id, contractId), eq(businessContracts.ownerUserId, ownerUserId), eq(businessContracts.companyId, companyId)))
      .limit(1)
  )[0];
}

export async function setBusinessContractStatus(input: { ownerUserId: number; companyId: number; contractId: number; status: "uploaded" | "analyzing" | "analyzed" | "failed"; failureReason?: string }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法更新业务合同状态");
  await assertClientActiveCompanyAccess(input.ownerUserId, input.companyId);
  await db.update(businessContracts).set({ status: input.status, failureReason: input.failureReason?.trim() || null }).where(and(eq(businessContracts.id, input.contractId), eq(businessContracts.ownerUserId, input.ownerUserId), eq(businessContracts.companyId, input.companyId)));
}

export async function saveContractAnalysis(input: { contractId: number; analysisPayload: string; riskLevel: "high" | "medium" | "low" | "unknown"; status: "completed" | "manual_required" | "failed" }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存合同分析历史");
  const result = await db.insert(contractAnalyses).values(input);
  return Number(result[0].insertId);
}

export async function listContractAnalysesForCompany(ownerUserId: number, companyId: number, contractId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取合同分析历史");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  return db
    .select({ analysis: contractAnalyses })
    .from(contractAnalyses)
    .innerJoin(businessContracts, eq(businessContracts.id, contractAnalyses.contractId))
    .where(and(eq(contractAnalyses.contractId, contractId), eq(businessContracts.ownerUserId, ownerUserId), eq(businessContracts.companyId, companyId)))
    .orderBy(desc(contractAnalyses.createdAt));
}

export type EmployeeProfileInput = {
  name: string;
  jobTitle: string;
  department?: string;
  city?: string;
  experienceYears?: number;
  employmentType: "full_time" | "part_time" | "contractor" | "intern" | "other";
  joinedOn?: string;
  notes?: string;
};

function employeeValues(input: EmployeeProfileInput) {
  return {
    name: input.name.trim(),
    jobTitle: input.jobTitle.trim(),
    department: input.department?.trim() || null,
    city: input.city?.trim() || null,
    experienceYears: input.experienceYears ?? null,
    employmentType: input.employmentType,
    joinedOn: input.joinedOn || null,
    notes: input.notes?.trim() || null,
  };
}

export async function listEmployeesForCompany(ownerUserId: number, companyId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取员工档案");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  return db.select().from(employees).where(and(eq(employees.ownerUserId, ownerUserId), eq(employees.companyId, companyId))).orderBy(desc(employees.updatedAt));
}

export async function createEmployee(ownerUserId: number, companyId: number, input: EmployeeProfileInput) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法创建员工档案");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  const result = await db.insert(employees).values({ ownerUserId, companyId, ...employeeValues(input) });
  return Number(result[0].insertId);
}

export async function updateEmployee(ownerUserId: number, companyId: number, employeeId: number, input: EmployeeProfileInput) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法更新员工档案");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  const existing = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.id, employeeId), eq(employees.ownerUserId, ownerUserId), eq(employees.companyId, companyId))).limit(1);
  if (!existing[0]) throw new Error("未找到当前企业可管理的员工档案");
  await db.update(employees).set(employeeValues(input)).where(eq(employees.id, employeeId));
}

export async function deleteEmployee(ownerUserId: number, companyId: number, employeeId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法删除员工档案");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  const contract = await db.select({ id: employeeContracts.id }).from(employeeContracts).where(and(eq(employeeContracts.employeeId, employeeId), eq(employeeContracts.ownerUserId, ownerUserId), eq(employeeContracts.companyId, companyId))).limit(1);
  if (contract[0]) throw new Error("该员工已有合同记录；为保留分析历史，请勿直接删除员工档案");
  const result = await db.delete(employees).where(and(eq(employees.id, employeeId), eq(employees.ownerUserId, ownerUserId), eq(employees.companyId, companyId)));
  if (!result[0].affectedRows) throw new Error("未找到当前企业可删除的员工档案");
}

export async function createEmployeeContract(input: { ownerUserId: number; companyId: number; employeeId: number; fileId: string }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存员工合同");
  await assertClientActiveCompanyAccess(input.ownerUserId, input.companyId);
  const employee = await db.select({ id: employees.id }).from(employees).where(and(eq(employees.id, input.employeeId), eq(employees.ownerUserId, input.ownerUserId), eq(employees.companyId, input.companyId))).limit(1);
  if (!employee[0]) throw new Error("未找到当前企业可管理的员工档案");
  const file = await db.select({ id: uploadedFiles.id }).from(uploadedFiles).where(and(eq(uploadedFiles.id, input.fileId), eq(uploadedFiles.ownerUserId, input.ownerUserId), eq(uploadedFiles.companyId, input.companyId), eq(uploadedFiles.category, "employee_contract"))).limit(1);
  if (!file[0]) throw new Error("员工合同文件不存在，或不属于当前企业");
  const result = await db.insert(employeeContracts).values({ ownerUserId: input.ownerUserId, companyId: input.companyId, employeeId: input.employeeId, fileId: input.fileId, status: "uploaded" });
  return Number(result[0].insertId);
}

export async function listEmployeeContractsForCompany(ownerUserId: number, companyId: number, employeeId?: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取员工合同");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  const conditions = employeeId ? and(eq(employeeContracts.ownerUserId, ownerUserId), eq(employeeContracts.companyId, companyId), eq(employeeContracts.employeeId, employeeId)) : and(eq(employeeContracts.ownerUserId, ownerUserId), eq(employeeContracts.companyId, companyId));
  return db
    .select({ contract: employeeContracts, employee: employees, file: uploadedFiles })
    .from(employeeContracts)
    .innerJoin(employees, eq(employees.id, employeeContracts.employeeId))
    .innerJoin(uploadedFiles, eq(uploadedFiles.id, employeeContracts.fileId))
    .where(conditions)
    .orderBy(desc(employeeContracts.updatedAt));
}

export async function getEmployeeContractForCompany(ownerUserId: number, companyId: number, employeeContractId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取员工合同");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  return (
    await db
      .select({ contract: employeeContracts, employee: employees, file: uploadedFiles })
      .from(employeeContracts)
      .innerJoin(employees, eq(employees.id, employeeContracts.employeeId))
      .innerJoin(uploadedFiles, eq(uploadedFiles.id, employeeContracts.fileId))
      .where(and(eq(employeeContracts.id, employeeContractId), eq(employeeContracts.ownerUserId, ownerUserId), eq(employeeContracts.companyId, companyId)))
      .limit(1)
  )[0];
}

export async function setEmployeeContractStatus(input: { ownerUserId: number; companyId: number; employeeContractId: number; status: "uploaded" | "analyzing" | "analyzed" | "failed"; failureReason?: string }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法更新员工合同状态");
  await assertClientActiveCompanyAccess(input.ownerUserId, input.companyId);
  await db.update(employeeContracts).set({ status: input.status, failureReason: input.failureReason?.trim() || null }).where(and(eq(employeeContracts.id, input.employeeContractId), eq(employeeContracts.ownerUserId, input.ownerUserId), eq(employeeContracts.companyId, input.companyId)));
}

export async function saveEmployeeContractAnalysis(input: { employeeContractId: number; analysisPayload: string; status: "completed" | "manual_required" | "failed" }) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法保存员工合同分析历史");
  const result = await db.insert(employeeContractAnalyses).values(input);
  return Number(result[0].insertId);
}

export async function listEmployeeContractAnalysesForCompany(ownerUserId: number, companyId: number, employeeContractId: number) {
  const db = await databaseProvider.getDb();
  if (!db) throw new Error("数据库不可用，无法读取员工合同分析历史");
  await assertClientActiveCompanyAccess(ownerUserId, companyId);
  return db
    .select({ analysis: employeeContractAnalyses })
    .from(employeeContractAnalyses)
    .innerJoin(employeeContracts, eq(employeeContracts.id, employeeContractAnalyses.employeeContractId))
    .where(and(eq(employeeContractAnalyses.employeeContractId, employeeContractId), eq(employeeContracts.ownerUserId, ownerUserId), eq(employeeContracts.companyId, companyId)))
    .orderBy(desc(employeeContractAnalyses.createdAt));
}
