import { z } from "zod";
import { COOKIE_NAME, ONE_YEAR_MS } from "../shared/const";
import * as db from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";
import { getLocalUploadRoot, readLocalBusinessLicense } from "./localFileStorage";
import { hashBootstrapPassword, hashPassword, verifyPassword } from "./localPasswordAuth";
import { analyzeDeclarationDocument } from "./declarationAnalysis";
import { analyzeBusinessContract } from "./contractAnalysis";
import { analyzeEmployeeContract } from "./employeeContractAnalysis";
import { recognizeLicenseDocument } from "./licenseOcr";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, agencyProcedure, backofficeProcedure, clientProcedure, protectedProcedure, publicProcedure, router, superAdminProcedure } from "./_core/trpc";

const servicePeriod = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "期间格式须为 YYYY-MM");
const monetaryAmount = z.number().finite().nonnegative();
const localAccountEmail = z.string().trim().email("请输入有效的邮箱地址").max(320).transform(value => value.toLowerCase());
const backofficeUsername = z.string().trim().min(3, "后台账号至少 3 个字符").max(80).transform(value => value.toLowerCase());
const loanAssessmentProvider = z.enum(["enterprise_credit", "personal_credit", "jellyfish_report"]);
const employeeProfileInput = z.object({
  name: z.string().trim().min(1, "请输入员工姓名").max(80),
  jobTitle: z.string().trim().min(1, "请输入岗位").max(100),
  department: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  experienceYears: z.number().int().min(0).max(80).optional(),
  employmentType: z.enum(["full_time", "part_time", "contractor", "intern", "other"]).default("full_time"),
  joinedOn: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "日期格式须为 YYYY-MM-DD").optional(),
  notes: z.string().trim().max(2000).optional(),
});

async function establishPasswordSession(ctx: { req: Parameters<typeof getSessionCookieOptions>[0]; res: { cookie: (name: string, value: string, options: Record<string, unknown>) => unknown } }, user: { openId: string; name: string | null; email: string | null }) {
  const displayName = user.name?.trim() || user.email || "企伴用户";
  const sessionToken = await sdk.createSessionToken(user.openId, { name: displayName, expiresInMs: ONE_YEAR_MS });
  ctx.res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(ctx.req), maxAge: ONE_YEAR_MS });
}

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    registerWithPassword: publicProcedure
      .input(z.object({ email: localAccountEmail, displayName: z.string().trim().min(2, "名称至少 2 个字符").max(100).optional(), password: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const passwordHash = await hashPassword(input.password);
        const user = await db.createLocalAccount({ email: input.email, displayName: input.displayName, passwordHash });
        await establishPasswordSession(ctx, user);
        return { user: { id: user.id, name: user.name, email: user.email, role: user.role } };
      }),
    loginWithPassword: publicProcedure
      .input(z.object({ email: localAccountEmail, password: z.string().min(1, "请输入密码") }))
      .mutation(async ({ ctx, input }) => {
        const record = await db.getLocalAccountWithUser(input.email);
        if (!record || !(await verifyPassword(input.password, record.account.passwordHash))) {
          throw new Error("账号或密码错误");
        }
        await db.updateUserLastSignedIn(record.user.id);
        await establishPasswordSession(ctx, record.user);
        return { user: { id: record.user.id, name: record.user.name, email: record.user.email, role: record.user.role } };
      }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),
  backofficeAuth: router({
    login: publicProcedure
      .input(z.object({ username: backofficeUsername, password: z.string().min(1, "请输入密码") }))
      .mutation(async ({ ctx, input }) => {
        let record = await db.getBackofficeAccountWithUser(input.username);
        const bootstrapPassword = process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD;
        if (!record && input.username === "admin" && bootstrapPassword) {
          await db.ensureSuperAdminBootstrap(await hashBootstrapPassword(bootstrapPassword));
          record = await db.getBackofficeAccountWithUser(input.username);
        }
        if (!record || record.account.status !== "active" || !(await verifyPassword(input.password, record.account.passwordHash))) {
          throw new Error("账号或密码错误");
        }
        if (record.user.role !== "super_admin" && record.user.role !== "agency_operator") {
          throw new Error("该账号不是有效的后台管理账号");
        }
        await db.updateBackofficeLastSignedIn(record.user.id);
        await establishPasswordSession(ctx, record.user);
        return {
          user: { id: record.user.id, name: record.user.name, role: record.user.role },
          mustChangePassword: record.account.mustChangePassword,
        };
      }),
    changePassword: backofficeProcedure
      .input(z.object({ currentPassword: z.string().min(1, "请输入当前密码"), newPassword: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const record = await db.getBackofficeAccountByUserId(ctx.user.id);
        if (!record || record.account.status !== "active" || !(await verifyPassword(input.currentPassword, record.account.passwordHash))) {
          throw new Error("当前密码不正确");
        }
        await db.updateBackofficePassword({ userId: ctx.user.id, passwordHash: await hashPassword(input.newPassword) });
        return { success: true } as const;
      }),
  }),
  companies: router({
    listMine: clientProcedure.query(({ ctx }) =>
      db.listCompaniesForUser(ctx.user.id, false),
    ),
    getById: clientProcedure
      .input(z.object({ companyId: z.number().int().positive() }))
      .query(async ({ ctx, input }) => {
        const company = await db.getCompanyAccessibleToUser(input.companyId, ctx.user.id, false);
        if (!company) throw new Error("未找到可访问的企业档案");
        return company;
      }),
    recognizeLicense: clientProcedure
      .input(z.object({ fileId: z.string().uuid() }))
      .mutation(async ({ ctx, input }) => {
        const file = await db.getUploadedFileAccessibleToUser(input.fileId, ctx.user.id, false);
        if (!file || file.category !== "business_license") throw new Error("未找到可识别的营业执照文件");
        const content = await readLocalBusinessLicense(file.storageKey, getLocalUploadRoot());
        return recognizeLicenseDocument({ content, mediaType: file.mediaType });
      }),
    submitApplication: clientProcedure
      .input(
        z.object({
          name: z.string().trim().min(2, "企业名称至少 2 个字符").max(200),
          creditCode: z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[0-9A-Z]{18}$/, "统一社会信用代码须为 18 位数字或大写字母"),
          legalPerson: z.string().trim().max(50).optional(),
          licenseFileId: z.string().uuid().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          const id = await db.createCompanyApplication({
            ownerUserId: ctx.user.id,
            ...input,
          });
          return { id, status: "pending" as const };
        } catch (error) {
          const code = (error as { code?: string }).code;
          if (code === "ER_DUP_ENTRY") {
            throw new Error("该统一社会信用代码已提交，不允许重复申请");
          }
          throw error;
        }
      }),
    auditApplication: superAdminProcedure
      .input(
        z.object({
          companyId: z.number().int().positive(),
          status: z.enum(["active", "rejected"]),
          rejectReason: z.string().trim().max(2000).optional(),
        }).superRefine((value, ctx) => {
          if (value.status === "rejected" && !value.rejectReason) {
            ctx.addIssue({ code: "custom", path: ["rejectReason"], message: "拒绝企业申请时必须填写原因" });
          }
        }),
      )
      .mutation(async ({ input }) => {
        await db.auditCompanyApplication(input);
        return { success: true } as const;
      }),
  }),
  loanAssessments: router({
    recordQueryOpen: clientProcedure
      .input(z.object({ companyId: z.number().int().positive(), provider: loanAssessmentProvider, consent: z.literal(true) }))
      .mutation(async ({ ctx, input }) => {
        await db.createLoanAssessmentEvent({ companyId: input.companyId, userId: ctx.user.id, provider: input.provider, eventType: "query_opened" });
        return { success: true } as const;
      }),
    recordFileReturned: clientProcedure
      .input(z.object({ companyId: z.number().int().positive(), provider: loanAssessmentProvider, fileId: z.string().uuid(), consent: z.literal(true) }))
      .mutation(async ({ ctx, input }) => {
        await db.createLoanAssessmentEvent({ companyId: input.companyId, userId: ctx.user.id, provider: input.provider, eventType: "file_returned", fileId: input.fileId });
        return { success: true } as const;
      }),
    listMine: clientProcedure
      .input(z.object({ companyId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listLoanAssessmentEventsForCompany(input.companyId, ctx.user.id)),
    listForPlatform: superAdminProcedure
      .input(z.object({ companyId: z.number().int().positive().optional() }).optional())
      .query(({ input }) => db.listLoanAssessmentEventsForPlatform(input?.companyId)),
  }),
  platform: router({
    listCompanies: superAdminProcedure.query(() => db.listCompaniesForPlatform()),
    listAgencies: superAdminProcedure.query(() => db.listAgenciesForPlatform()),
    provisionAgency: superAdminProcedure
      .input(z.object({ agencyName: z.string().trim().min(2).max(200), contactName: z.string().trim().max(50).optional(), contactPhone: z.string().trim().max(30).optional(), username: backofficeUsername, displayName: z.string().trim().max(100).optional(), initialPassword: z.string().min(10).max(128) }))
      .mutation(async ({ ctx, input }) => {
        const { initialPassword, ...profile } = input;
        const result = await db.provisionAgencyWithAccount({ ...profile, passwordHash: await hashPassword(initialPassword), createdByUserId: ctx.user.id });
        return { agencyId: result.agencyId, username: input.username, mustChangePassword: true };
      }),
    resetAgencyPassword: superAdminProcedure
      .input(z.object({ agencyId: z.number().int().positive(), newPassword: z.string().min(10).max(128) }))
      .mutation(async ({ input }) => {
        await db.resetAgencyAccountPassword({ agencyId: input.agencyId, passwordHash: await hashPassword(input.newPassword) });
        return { success: true, mustChangePassword: true } as const;
      }),
    setAgencyAccountStatus: superAdminProcedure
      .input(z.object({ agencyId: z.number().int().positive(), status: z.enum(["active", "inactive"]) }))
      .mutation(async ({ input }) => {
        await db.setAgencyAccountStatus(input);
        return { success: true } as const;
      }),
    assignCompany: superAdminProcedure
      .input(z.object({ companyId: z.number().int().positive(), agencyId: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        await db.assignCompanyToAgency(input);
        return { success: true } as const;
      }),
    tax: router({
      listRecords: superAdminProcedure
        .input(z.object({ companyId: z.number().int().positive() }))
        .query(({ ctx, input }) => db.listTaxRecordsForCompany(input.companyId, ctx.user.id, true)),
      listCostAdvices: superAdminProcedure
        .input(z.object({ companyId: z.number().int().positive() }))
        .query(({ ctx, input }) => db.listCostAdvicesForCompany(input.companyId, ctx.user.id, true)),
      upsertRecord: superAdminProcedure
        .input(z.object({
          companyId: z.number().int().positive(),
          period: servicePeriod,
          taxType: z.string().trim().min(1).max(50),
          income: monetaryAmount.optional(),
          cost: monetaryAmount.optional(),
          profit: z.number().finite().optional(),
          taxPayable: monetaryAmount.optional(),
          taxPaid: monetaryAmount.optional(),
          remark: z.string().trim().max(2000).optional(),
          status: z.enum(["draft", "submitted", "accepted", "rejected"]).default("submitted"),
        }))
        .mutation(async ({ input }) => {
          await db.upsertTaxRecord(input);
          return { success: true } as const;
        }),
      createCostAdvice: superAdminProcedure
        .input(z.object({
          companyId: z.number().int().positive(),
          period: servicePeriod,
          category: z.string().trim().min(1).max(100),
          suggestedAmount: monetaryAmount,
          reason: z.string().trim().min(1).max(2000),
        }))
        .mutation(async ({ ctx, input }) => {
          await db.createCostAdvice({ ...input, createdByUserId: ctx.user.id });
          return { success: true } as const;
        }),
    }),
  }),
  agency: router({
    getProfile: agencyProcedure.query(({ ctx }) => db.getAgencyForOwner(ctx.user.id)),
    saveProfile: agencyProcedure
      .input(z.object({ name: z.string().trim().min(2).max(200), contactName: z.string().trim().max(50).optional(), contactPhone: z.string().trim().max(30).optional() }))
      .mutation(({ ctx, input }) => db.saveAgencyProfile({ ownerUserId: ctx.user.id, ...input })),
    listEntrustedCompanies: agencyProcedure.query(({ ctx }) => db.listCompaniesForAgencyOwner(ctx.user.id)),
  }),
  declarations: router({
    listForAgency: agencyProcedure
      .input(z.object({ companyId: z.number().int().positive().optional() }).optional())
      .query(({ ctx, input }) => db.listDeclarationsForAgency(ctx.user.id, input?.companyId)),
    registerUploadedFile: agencyProcedure
      .input(z.object({
        companyId: z.number().int().positive(),
        fileId: z.string().uuid(),
        period: servicePeriod,
        documentType: z.enum(["vat_return", "income_tax_return", "financial_statement", "other"]),
      }))
      .mutation(({ ctx, input }) => db.createDeclarationFile({ agencyOwnerUserId: ctx.user.id, ...input })),
    analyze: agencyProcedure
      .input(z.object({ declarationFileId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const record = await db.getDeclarationFileForAgency(ctx.user.id, input.declarationFileId);
        if (!record) throw new Error("未找到当前代理记账机构可分析的申报文件");
        await db.setDeclarationStatus({ declarationFileId: record.declaration.id, status: "analyzing" });
        const content = await readLocalBusinessLicense(record.file.storageKey, getLocalUploadRoot());
        const result = await analyzeDeclarationDocument({ content, mediaType: record.file.mediaType, expectedPeriod: record.declaration.period, documentType: record.declaration.documentType });
        await db.saveDeclarationAnalysis({
          declarationFileId: record.declaration.id,
          extractedData: JSON.stringify(result.extracted),
          summary: JSON.stringify({ summary: result.summary, suggestions: result.suggestions, message: result.message }),
          confidence: result.confidence,
          status: result.status,
        });
        await db.setDeclarationStatus({ declarationFileId: record.declaration.id, status: result.status === "failed" ? "failed" : "analyzed", failureReason: result.status === "failed" ? result.message : undefined });
        return result;
      }),
    listPublishedAnalyses: clientProcedure
      .input(z.object({ companyId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listPublishedDeclarationAnalyses(input.companyId, ctx.user.id, false)),
    listPublishedHistory: clientProcedure
      .input(z.object({ companyId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listPublishedTaxServiceHistory(input.companyId, ctx.user.id, false)),
    getPublishedHistoryDetail: clientProcedure
      .input(z.object({ companyId: z.number().int().positive(), declarationFileId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.getPublishedTaxServiceHistoryDetail(input.companyId, input.declarationFileId, ctx.user.id, false)),
  }),
  contracts: router({
    list: clientProcedure.input(z.object({ companyId: z.number().int().positive() })).query(({ ctx, input }) => db.listBusinessContractsForCompany(ctx.user.id, input.companyId)),
    registerUploadedFile: clientProcedure
      .input(z.object({ companyId: z.number().int().positive(), fileId: z.string().uuid(), title: z.string().trim().min(2, "合同名称至少 2 个字符").max(200), counterparty: z.string().trim().max(200).optional(), contractType: z.string().trim().max(100).optional() }))
      .mutation(({ ctx, input }) => db.createBusinessContract({ ownerUserId: ctx.user.id, ...input })),
    analyze: clientProcedure
      .input(z.object({ companyId: z.number().int().positive(), contractId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const record = await db.getBusinessContractForCompany(ctx.user.id, input.companyId, input.contractId);
        if (!record) throw new Error("未找到当前企业可分析的业务合同");
        await db.setBusinessContractStatus({ ownerUserId: ctx.user.id, companyId: input.companyId, contractId: record.contract.id, status: "analyzing" });
        const content = await readLocalBusinessLicense(record.file.storageKey, getLocalUploadRoot());
        const result = await analyzeBusinessContract({ content, mediaType: record.file.mediaType, contractTitle: record.contract.title, contractType: record.contract.contractType });
        await db.saveContractAnalysis({ contractId: record.contract.id, analysisPayload: JSON.stringify(result), riskLevel: result.riskLevel, status: result.status });
        await db.setBusinessContractStatus({ ownerUserId: ctx.user.id, companyId: input.companyId, contractId: record.contract.id, status: result.status === "failed" ? "failed" : "analyzed", failureReason: result.status === "failed" ? result.message : undefined });
        return result;
      }),
    listHistory: clientProcedure
      .input(z.object({ companyId: z.number().int().positive(), contractId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listContractAnalysesForCompany(ctx.user.id, input.companyId, input.contractId)),
  }),
  employees: router({
    list: clientProcedure.input(z.object({ companyId: z.number().int().positive() })).query(({ ctx, input }) => db.listEmployeesForCompany(ctx.user.id, input.companyId)),
    create: clientProcedure.input(employeeProfileInput.extend({ companyId: z.number().int().positive() })).mutation(({ ctx, input }) => {
      const { companyId, ...profile } = input;
      return db.createEmployee(ctx.user.id, companyId, profile);
    }),
    update: clientProcedure.input(employeeProfileInput.extend({ companyId: z.number().int().positive(), employeeId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const { companyId, employeeId, ...profile } = input;
      await db.updateEmployee(ctx.user.id, companyId, employeeId, profile);
      return { success: true };
    }),
    delete: clientProcedure.input(z.object({ companyId: z.number().int().positive(), employeeId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await db.deleteEmployee(ctx.user.id, input.companyId, input.employeeId);
      return { success: true };
    }),
    listContracts: clientProcedure.input(z.object({ companyId: z.number().int().positive(), employeeId: z.number().int().positive().optional() })).query(({ ctx, input }) => db.listEmployeeContractsForCompany(ctx.user.id, input.companyId, input.employeeId)),
    registerContract: clientProcedure.input(z.object({ companyId: z.number().int().positive(), employeeId: z.number().int().positive(), fileId: z.string().uuid() })).mutation(({ ctx, input }) => db.createEmployeeContract({ ownerUserId: ctx.user.id, ...input })),
    analyzeContract: clientProcedure.input(z.object({ companyId: z.number().int().positive(), employeeContractId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const record = await db.getEmployeeContractForCompany(ctx.user.id, input.companyId, input.employeeContractId);
      if (!record) throw new Error("未找到当前企业可分析的员工合同");
      await db.setEmployeeContractStatus({ ownerUserId: ctx.user.id, companyId: input.companyId, employeeContractId: record.contract.id, status: "analyzing" });
      const content = await readLocalBusinessLicense(record.file.storageKey, getLocalUploadRoot());
      const result = await analyzeEmployeeContract({ content, mediaType: record.file.mediaType, jobTitle: record.employee.jobTitle, city: record.employee.city, experienceYears: record.employee.experienceYears, employmentType: record.employee.employmentType });
      await db.saveEmployeeContractAnalysis({ employeeContractId: record.contract.id, analysisPayload: JSON.stringify(result), status: result.status });
      await db.setEmployeeContractStatus({ ownerUserId: ctx.user.id, companyId: input.companyId, employeeContractId: record.contract.id, status: result.status === "failed" ? "failed" : "analyzed", failureReason: result.status === "failed" ? result.message : undefined });
      return result;
    }),
    listContractHistory: clientProcedure.input(z.object({ companyId: z.number().int().positive(), employeeContractId: z.number().int().positive() })).query(({ ctx, input }) => db.listEmployeeContractAnalysesForCompany(ctx.user.id, input.companyId, input.employeeContractId)),
  }),
  financialAdvices: router({
    listPublished: clientProcedure
      .input(z.object({ companyId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listPublishedFinancialAdvices(input.companyId, ctx.user.id, false)),
    listDraftsForAgency: agencyProcedure
      .input(z.object({ companyId: z.number().int().positive().optional() }).optional())
      .query(({ ctx, input }) => db.listFinancialAdviceDraftsForAgency(ctx.user.id, input?.companyId)),
    createDraft: agencyProcedure
      .input(z.object({
        companyId: z.number().int().positive(),
        declarationFileId: z.number().int().positive().optional(),
        title: z.string().trim().min(2).max(200),
        content: z.string().trim().min(2).max(4000),
        priority: z.enum(["high", "medium", "low"]).default("medium"),
      }))
      .mutation(({ ctx, input }) => db.createFinancialAdviceDraft({ agencyOwnerUserId: ctx.user.id, ...input })),
    publish: agencyProcedure
      .input(z.object({ adviceId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        await db.publishFinancialAdvice({ agencyOwnerUserId: ctx.user.id, adviceId: input.adviceId });
        return { success: true } as const;
      }),
  }),
  tax: router({
    listRecords: clientProcedure
      .input(z.object({ companyId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listTaxRecordsForCompany(input.companyId, ctx.user.id, false)),
    listCostAdvices: clientProcedure
      .input(z.object({ companyId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listCostAdvicesForCompany(input.companyId, ctx.user.id, false)),
    upsertRecord: agencyProcedure
      .input(z.object({
        companyId: z.number().int().positive(),
        period: servicePeriod,
        taxType: z.string().trim().min(1).max(50),
        income: monetaryAmount.optional(),
        cost: monetaryAmount.optional(),
        profit: z.number().finite().optional(),
        taxPayable: monetaryAmount.optional(),
        taxPaid: monetaryAmount.optional(),
        remark: z.string().trim().max(2000).optional(),
        status: z.enum(["draft", "submitted", "accepted", "rejected"]).default("submitted"),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.assertAgencyCompanyAccess(ctx.user.id, input.companyId);
        await db.upsertTaxRecord(input);
        return { success: true } as const;
      }),
    createCostAdvice: agencyProcedure
      .input(z.object({
        companyId: z.number().int().positive(),
        period: servicePeriod,
        category: z.string().trim().min(1).max(100),
        suggestedAmount: monetaryAmount,
        reason: z.string().trim().min(1).max(2000),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.assertAgencyCompanyAccess(ctx.user.id, input.companyId);
        await db.createCostAdvice({ ...input, createdByUserId: ctx.user.id });
        return { success: true } as const;
      }),
  }),
});

export type AppRouter = typeof appRouter;
