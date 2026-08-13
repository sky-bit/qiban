import {
  bigint,
  boolean,
  date,
  decimal,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing the Manus OAuth flow. Role controls access to
 * customer enterprise management and backoffice service operations.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin", "client", "super_admin", "agency_operator"]).default("client").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

/**
 * Metadata only: document bytes remain on the configured local file system.
 * A record is created before it is attached to a company, allowing a user to
 * upload a license while filling in a company-application form.
 */
export const uploadedFiles = mysqlTable(
  "uploaded_files",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerUserId: int("ownerUserId").notNull().references(() => users.id),
    // Deliberately no schema-level foreign key: companies already reference uploaded files for licenses.
    // Ownership is enforced through company-scoped application queries to avoid a cyclic TypeScript schema initializer.
    companyId: int("companyId"),
    category: mysqlEnum("category", [
      "business_license",
      "tax_declaration",
      "business_contract",
      "employee_contract",
      "loan_assessment",
    ])
      .default("business_license")
      .notNull(),
    storageKey: varchar("storageKey", { length: 255 }).notNull(),
    originalFileName: varchar("originalFileName", { length: 255 }).notNull(),
    mediaType: varchar("mediaType", { length: 64 }).notNull(),
    sizeBytes: bigint("sizeBytes", { mode: "number" }).notNull(),
    sha256: varchar("sha256", { length: 64 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("uploaded_files_storage_key_uq").on(table.storageKey),
    index("uploaded_files_owner_idx").on(table.ownerUserId),
  ],
);

/** Password credential kept separately from OAuth identities. The synthetic users.openId remains session-compatible. */
export const localAccounts = mysqlTable(
  "local_accounts",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id),
    email: varchar("email", { length: 320 }).notNull(),
    passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("local_accounts_user_uq").on(table.userId),
    uniqueIndex("local_accounts_email_uq").on(table.email),
  ],
);

/** Password credential for an explicitly provisioned backoffice identity. */
export const backofficeAccounts = mysqlTable(
  "backoffice_accounts",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id),
    username: varchar("username", { length: 80 }).notNull(),
    passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
    mustChangePassword: boolean("mustChangePassword").default(true).notNull(),
    status: mysqlEnum("status", ["active", "suspended"]).default("active").notNull(),
    createdByUserId: int("createdByUserId").references(() => users.id),
    lastSignedIn: timestamp("lastSignedIn"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("backoffice_accounts_user_uq").on(table.userId),
    uniqueIndex("backoffice_accounts_username_uq").on(table.username),
    index("backoffice_accounts_status_idx").on(table.status),
  ],
);

/** Enterprise-scoped audit trail for credit-query navigation and returned assessment files. */
export const loanAssessmentEvents = mysqlTable(
  "loan_assessment_events",
  {
    id: int("id").autoincrement().primaryKey(),
    companyId: int("companyId").notNull().references(() => companies.id),
    userId: int("userId").notNull().references(() => users.id),
    provider: mysqlEnum("provider", ["enterprise_credit", "personal_credit", "jellyfish_report"]).notNull(),
    eventType: mysqlEnum("eventType", ["query_opened", "file_returned"]).notNull(),
    consentVersion: varchar("consentVersion", { length: 40 }).notNull(),
    fileId: varchar("fileId", { length: 36 }).references(() => uploadedFiles.id),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("loan_assessment_events_company_created_idx").on(table.companyId, table.createdAt),
    index("loan_assessment_events_provider_created_idx").on(table.provider, table.createdAt),
    index("loan_assessment_events_file_idx").on(table.fileId),
  ],
);

/** A customer-owned business contract. Its private document is never exposed to the agency workspace. */
export const businessContracts = mysqlTable(
  "business_contracts",
  {
    id: int("id").autoincrement().primaryKey(),
    ownerUserId: int("ownerUserId").notNull().references(() => users.id),
    companyId: int("companyId").references(() => companies.id),
    fileId: varchar("fileId", { length: 36 }).notNull().references(() => uploadedFiles.id),
    title: varchar("title", { length: 200 }).notNull(),
    counterparty: varchar("counterparty", { length: 200 }),
    contractType: varchar("contractType", { length: 100 }),
    status: mysqlEnum("status", ["uploaded", "analyzing", "analyzed", "failed"]).default("uploaded").notNull(),
    failureReason: text("failureReason"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("business_contracts_file_uq").on(table.fileId),
    index("business_contracts_owner_status_idx").on(table.ownerUserId, table.status),
    index("business_contracts_company_status_idx").on(table.companyId, table.status),
  ],
);

/** Every run is retained as immutable business-contract analysis history. */
export const contractAnalyses = mysqlTable(
  "contract_analyses",
  {
    id: int("id").autoincrement().primaryKey(),
    contractId: int("contractId").notNull().references(() => businessContracts.id),
    analysisPayload: text("analysisPayload").notNull(),
    riskLevel: mysqlEnum("riskLevel", ["high", "medium", "low", "unknown"]).default("unknown").notNull(),
    status: mysqlEnum("status", ["completed", "manual_required", "failed"]).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("contract_analyses_contract_created_idx").on(table.contractId, table.createdAt)],
);

/** Employee profile data is owned exclusively by the customer account that created it. */
export const employees = mysqlTable(
  "employees",
  {
    id: int("id").autoincrement().primaryKey(),
    ownerUserId: int("ownerUserId").notNull().references(() => users.id),
    companyId: int("companyId").references(() => companies.id),
    name: varchar("name", { length: 80 }).notNull(),
    jobTitle: varchar("jobTitle", { length: 100 }).notNull(),
    department: varchar("department", { length: 100 }),
    city: varchar("city", { length: 100 }),
    experienceYears: int("experienceYears"),
    employmentType: mysqlEnum("employmentType", ["full_time", "part_time", "contractor", "intern", "other"]).default("full_time").notNull(),
    joinedOn: date("joinedOn", { mode: "string" }),
    notes: text("notes"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("employees_owner_name_idx").on(table.ownerUserId, table.name),
    index("employees_company_name_idx").on(table.companyId, table.name),
  ],
);

/** A private employment agreement associated with one employee and its owning customer account. */
export const employeeContracts = mysqlTable(
  "employee_contracts",
  {
    id: int("id").autoincrement().primaryKey(),
    ownerUserId: int("ownerUserId").notNull().references(() => users.id),
    companyId: int("companyId").references(() => companies.id),
    employeeId: int("employeeId").notNull().references(() => employees.id),
    fileId: varchar("fileId", { length: 36 }).notNull().references(() => uploadedFiles.id),
    status: mysqlEnum("status", ["uploaded", "analyzing", "analyzed", "failed"]).default("uploaded").notNull(),
    failureReason: text("failureReason"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("employee_contracts_file_uq").on(table.fileId),
    index("employee_contracts_owner_employee_idx").on(table.ownerUserId, table.employeeId),
    index("employee_contracts_company_employee_idx").on(table.companyId, table.employeeId),
  ],
);

/** Historical AI assessment of a private employee agreement, including indicative salary and term observations. */
export const employeeContractAnalyses = mysqlTable(
  "employee_contract_analyses",
  {
    id: int("id").autoincrement().primaryKey(),
    employeeContractId: int("employeeContractId").notNull().references(() => employeeContracts.id),
    analysisPayload: text("analysisPayload").notNull(),
    status: mysqlEnum("status", ["completed", "manual_required", "failed"]).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("employee_contract_analyses_contract_created_idx").on(table.employeeContractId, table.createdAt)],
);

/** Proxy-accounting agency profile. Administrators act as the agency’s initial operating account. */
export const agencies = mysqlTable(
  "agencies",
  {
    id: int("id").autoincrement().primaryKey(),
    ownerUserId: int("ownerUserId").notNull().references(() => users.id),
    name: varchar("name", { length: 200 }).notNull(),
    contactName: varchar("contactName", { length: 50 }),
    contactPhone: varchar("contactPhone", { length: 30 }),
    status: mysqlEnum("status", ["active", "inactive"]).default("active").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [uniqueIndex("agencies_owner_user_uq").on(table.ownerUserId)],
);

/** Enterprise application owned by a platform user. */
export const companies = mysqlTable(
  "companies",
  {
    id: int("id").autoincrement().primaryKey(),
    ownerUserId: int("ownerUserId").notNull().references(() => users.id),
    agencyId: int("agencyId").references(() => agencies.id),
    name: varchar("name", { length: 200 }).notNull(),
    creditCode: varchar("creditCode", { length: 18 }).notNull(),
    legalPerson: varchar("legalPerson", { length: 50 }),
    licenseFileId: varchar("licenseFileId", { length: 36 }).references(
      () => uploadedFiles.id,
    ),
    status: mysqlEnum("status", ["pending", "active", "rejected"])
      .default("pending")
      .notNull(),
    rejectReason: text("rejectReason"),
    healthScore: int("healthScore"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("companies_credit_code_uq").on(table.creditCode),
    index("companies_owner_status_idx").on(table.ownerUserId, table.status),
    index("companies_agency_status_idx").on(table.agencyId, table.status),
  ],
);

/** A private declaration document uploaded by an agency for one entrusted company. */
export const declarationFiles = mysqlTable(
  "declaration_files",
  {
    id: int("id").autoincrement().primaryKey(),
    companyId: int("companyId").notNull().references(() => companies.id),
    fileId: varchar("fileId", { length: 36 }).notNull().references(() => uploadedFiles.id),
    uploadedByUserId: int("uploadedByUserId").notNull().references(() => users.id),
    period: varchar("period", { length: 7 }).notNull(),
    documentType: mysqlEnum("documentType", ["vat_return", "income_tax_return", "financial_statement", "other"]).default("other").notNull(),
    status: mysqlEnum("status", ["uploaded", "analyzing", "analyzed", "failed"]).default("uploaded").notNull(),
    failureReason: text("failureReason"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("declaration_files_file_uq").on(table.fileId),
    index("declaration_files_company_period_idx").on(table.companyId, table.period),
  ],
);

/** Structured AI analysis generated from one declaration file; it remains a draft until reviewed by an agency. */
export const declarationAnalyses = mysqlTable(
  "declaration_analyses",
  {
    id: int("id").autoincrement().primaryKey(),
    declarationFileId: int("declarationFileId").notNull().references(() => declarationFiles.id),
    extractedData: text("extractedData"),
    summary: text("summary"),
    confidence: decimal("confidence", { precision: 4, scale: 3 }),
    status: mysqlEnum("status", ["completed", "manual_required", "failed"]).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [uniqueIndex("declaration_analyses_declaration_uq").on(table.declarationFileId)],
);

/** Reviewable tax advice. Only advice explicitly published by an agency is visible to the enterprise. */
export const financialAdvices = mysqlTable(
  "financial_advices",
  {
    id: int("id").autoincrement().primaryKey(),
    companyId: int("companyId").notNull().references(() => companies.id),
    declarationFileId: int("declarationFileId").references(() => declarationFiles.id),
    title: varchar("title", { length: 200 }).notNull(),
    content: text("content").notNull(),
    priority: mysqlEnum("priority", ["high", "medium", "low"]).default("medium").notNull(),
    status: mysqlEnum("status", ["draft", "published"]).default("draft").notNull(),
    reviewedByUserId: int("reviewedByUserId").references(() => users.id),
    publishedAt: timestamp("publishedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("financial_advices_company_status_idx").on(table.companyId, table.status),
    index("financial_advices_declaration_idx").on(table.declarationFileId),
  ],
);

/** Verified tax-service data supplied by administrators for an active company. */
export const taxRecords = mysqlTable(
  "tax_records",
  {
    id: int("id").autoincrement().primaryKey(),
    companyId: int("companyId").notNull().references(() => companies.id),
    period: varchar("period", { length: 7 }).notNull(),
    taxType: varchar("taxType", { length: 50 }).notNull(),
    income: decimal("income", { precision: 15, scale: 2 }),
    cost: decimal("cost", { precision: 15, scale: 2 }),
    profit: decimal("profit", { precision: 15, scale: 2 }),
    taxPayable: decimal("taxPayable", { precision: 15, scale: 2 }),
    taxPaid: decimal("taxPaid", { precision: 15, scale: 2 }),
    remark: text("remark"),
    status: mysqlEnum("status", ["draft", "submitted", "accepted", "rejected"]).default("submitted").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("tax_records_company_period_type_uq").on(table.companyId, table.period, table.taxType),
    index("tax_records_company_period_idx").on(table.companyId, table.period),
  ],
);

/** Operational advice for closing a company's cost-invoice documentation gap. */
export const costAdvices = mysqlTable(
  "cost_advices",
  {
    id: int("id").autoincrement().primaryKey(),
    companyId: int("companyId").notNull().references(() => companies.id),
    createdByUserId: int("createdByUserId").notNull().references(() => users.id),
    period: varchar("period", { length: 7 }).notNull(),
    category: varchar("category", { length: 100 }).notNull(),
    suggestedAmount: decimal("suggestedAmount", { precision: 15, scale: 2 }).notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    index("cost_advices_company_period_idx").on(table.companyId, table.period),
  ],
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type BackofficeAccount = typeof backofficeAccounts.$inferSelect;
export type InsertBackofficeAccount = typeof backofficeAccounts.$inferInsert;
export type UploadedFile = typeof uploadedFiles.$inferSelect;
export type InsertUploadedFile = typeof uploadedFiles.$inferInsert;
export type Company = typeof companies.$inferSelect;
export type InsertCompany = typeof companies.$inferInsert;
export type Agency = typeof agencies.$inferSelect;
export type InsertAgency = typeof agencies.$inferInsert;
export type DeclarationFile = typeof declarationFiles.$inferSelect;
export type InsertDeclarationFile = typeof declarationFiles.$inferInsert;
export type DeclarationAnalysis = typeof declarationAnalyses.$inferSelect;
export type InsertDeclarationAnalysis = typeof declarationAnalyses.$inferInsert;
export type FinancialAdvice = typeof financialAdvices.$inferSelect;
export type InsertFinancialAdvice = typeof financialAdvices.$inferInsert;
export type TaxRecord = typeof taxRecords.$inferSelect;
export type InsertTaxRecord = typeof taxRecords.$inferInsert;
export type CostAdvice = typeof costAdvices.$inferSelect;
export type InsertCostAdvice = typeof costAdvices.$inferInsert;
