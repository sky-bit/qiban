import { useAuth } from "@/_core/hooks/useAuth";
import { PlatformSidebar } from "@/components/PlatformSidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { Building2, FileText, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";

const providerLabel = { enterprise_credit: "企业征信", personal_credit: "个人征信", jellyfish_report: "水母报告" } as const;

export default function LoanAssessmentAdminPage() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const [companyId, setCompanyId] = useState<number | undefined>();
  const companiesQuery = trpc.platform.listCompanies.useQuery(undefined, { enabled: isAuthenticated && user?.role === "super_admin" });
  const eventsQuery = trpc.loanAssessments.listForPlatform.useQuery(companyId ? { companyId } : undefined, { enabled: isAuthenticated && user?.role === "super_admin" });
  if (loading) return <Loading />;
  if (!isAuthenticated) return <Access title="需要后台登录" description="贷款评估审计仅向超级管理员开放。" action="前往后台登录" onAction={() => navigate("/backoffice/login")} />;
  if (user?.role !== "super_admin") return <Access title="无审计权限" description="当前账号不能查看企业贷款评估操作和回传文件。" action="返回服务中心" onAction={() => navigate("/")} />;
  const events = eventsQuery.data ?? [];
  const companies = companiesQuery.data ?? [];

  return <PlatformSidebar><main className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10"><section className="rounded-[1.5rem] bg-slate-950 px-6 py-8 text-white sm:px-8"><div className="flex items-start justify-between gap-4"><div><p className="text-sm font-medium text-indigo-200">平台审计</p><h1 className="mt-2 text-3xl font-semibold">企业贷款评估操作</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">查看每家企业对外部查询入口的访问记录和主动回传文件。此页面不展示或解析外部征信内容。</p></div><ShieldCheck className="h-7 w-7 text-indigo-200" /></div></section><Card className="mt-7"><CardHeader><CardTitle>企业操作与文件回传</CardTitle><CardDescription>可按企业筛选查看入口访问与回传文件；文件访问会继续受当前超级管理员会话保护。</CardDescription></CardHeader><CardContent><div className="mb-5 flex flex-col gap-2 sm:max-w-sm"><label className="text-sm font-medium" htmlFor="loan-audit-company">筛选企业</label><select id="loan-audit-company" className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" value={companyId ?? ""} onChange={event => setCompanyId(event.target.value ? Number(event.target.value) : undefined)}><option value="">全部企业</option>{companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>{eventsQuery.isLoading ? <p className="py-10 text-center text-sm text-slate-500">正在读取审计记录…</p> : eventsQuery.isError ? <p className="py-10 text-center text-sm text-rose-700">暂时无法读取审计记录，请稍后重试。</p> : events.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center text-sm text-slate-500">{companyId ? "该企业暂无贷款评估操作记录。" : "暂无企业贷款评估操作记录。"}</p> : <div className="divide-y divide-slate-100">{events.map(item => <div key={item.event.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between"><div className="flex min-w-0 items-start gap-3"><div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-700"><Building2 className="h-4 w-4" /></div><div><p className="font-semibold">{item.company.name}</p><p className="mt-1 text-sm text-slate-600">{providerLabel[item.event.provider]} · {item.event.eventType === "query_opened" ? "查询入口访问" : "文件回传"}</p><p className="mt-1 text-xs text-slate-500">操作人：{item.user.name || item.user.email || `用户 #${item.user.id}`} · {new Date(item.event.createdAt).toLocaleString("zh-CN")}</p></div></div><div className="flex items-center gap-2">{item.file ? <a className="inline-flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-100" href={`/api/files/${item.file.id}`} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" />查看回传文件</a> : <Badge variant="outline">无文件</Badge>}</div></div>)}</div>}</CardContent></Card></main></PlatformSidebar>;
}

function Loading() { return <div className="grid min-h-screen place-items-center bg-slate-50"><div className="h-9 w-9 animate-spin rounded-full border-2 border-slate-950 border-t-transparent" /></div>; }
function Access({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-slate-50 p-6"><Card className="w-full max-w-md"><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent><Button className="w-full" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
