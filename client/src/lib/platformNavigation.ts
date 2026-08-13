export type PlatformSection = "overview" | "companies" | "taxServices" | "agencies" | "loanAssessments";

export const platformNavigation = [
  { id: "overview", label: "平台总览", description: "经营概览与待处理事项", href: "/admin" },
  { id: "companies", label: "企业管理", description: "申请审核与机构分配", href: "/admin/companies" },
  { id: "taxServices", label: "财税服务", description: "申报记录与成本票建议", href: "/admin/tax-services" },
  { id: "agencies", label: "代理机构", description: "账号开通与权限状态", href: "/admin/agencies" },
  { id: "loanAssessments", label: "贷款评估审计", description: "入口访问与文件回传", href: "/admin/loan-assessments" },
] as const satisfies ReadonlyArray<{ id: PlatformSection; label: string; description: string; href: string }>;

export function getPlatformSection(pathname: string): PlatformSection {
  if (pathname === "/admin/companies") return "companies";
  if (pathname === "/admin/tax-services") return "taxServices";
  if (pathname === "/admin/agencies") return "agencies";
  if (pathname === "/admin/loan-assessments") return "loanAssessments";
  return "overview";
}
