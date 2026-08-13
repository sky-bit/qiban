import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { resolveServicePanelState } from "@/lib/servicePanelState";
import { ArrowLeft, Building2, CalendarDays, CircleDollarSign, FileCheck2, FileText, Lightbulb, ShieldCheck, WalletCards } from "lucide-react";
import { useLocation, useRoute } from "wouter";

const statusMeta = {
  active: { label: "服务已开通", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  pending: { label: "审核中", className: "border-amber-200 bg-amber-50 text-amber-700" },
  rejected: { label: "需补充资料", className: "border-rose-200 bg-rose-50 text-rose-700" },
} as const;

export default function CompanyDashboardPage() {
  const { isAuthenticated, loading } = useAuth();
  const [, params] = useRoute("/companies/:companyId");
  const [, navigate] = useLocation();
  const companyId = Number(params?.companyId);
  const enabled = isAuthenticated && Number.isInteger(companyId) && companyId > 0;
  const companyQuery = trpc.companies.getById.useQuery({ companyId }, { enabled });
  const active = companyQuery.data?.status === "active";
  const recordsQuery = trpc.tax.listRecords.useQuery({ companyId }, { enabled: active });
  const costAdvicesQuery = trpc.tax.listCostAdvices.useQuery({ companyId }, { enabled: active });
  const publishedAdvicesQuery = trpc.financialAdvices.listPublished.useQuery({ companyId }, { enabled: active });
  const publishedAnalysesQuery = trpc.declarations.listPublishedAnalyses.useQuery({ companyId }, { enabled: active });

  if (loading || companyQuery.isLoading) return <Loading />;
  if (!isAuthenticated) return <AccessNotice title="需要登录" description="请登录后查看企业驾驶舱。" action="立即登录" onAction={() => startLogin()} />;
  if (companyQuery.isError || !companyQuery.data) return <AccessNotice title="暂时无法打开企业驾驶舱" description="企业档案可能不存在、尚未同步，或您没有访问权限。" action="返回企业中心" onAction={() => navigate("/")} />;

  const company = companyQuery.data;
  const meta = statusMeta[company.status];
  if (company.status !== "active") return <InactiveDashboard company={company} meta={meta} onBack={() => navigate("/")} />;

  const latestRecord = recordsQuery.data?.[0];
  return <div className="client-shell">
    <Topbar onBack={() => navigate("/")} />
    <main className="client-main">
      <section className="client-hero rounded-[1.75rem] px-7 py-8 text-white sm:px-9">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div><p className="text-sm font-medium text-blue-200">企业财税驾驶舱</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{company.name}</h1><p className="mt-2 font-mono text-xs text-slate-400">{company.creditCode}</p></div>
          <Badge variant="outline" className="w-fit border-emerald-400/40 bg-emerald-400/10 text-emerald-200">服务已开通</Badge>
        </div>
      </section>

      <Card className="client-action-strip mt-5">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-white p-2.5 text-blue-700 shadow-sm"><CalendarDays className="h-5 w-5" /></div><div><p className="font-semibold">每期财税服务历史</p><p className="mt-1 text-sm leading-6 text-slate-600">查看代理机构每次上传、分析并人工审核发布的申报记录与财税建议。</p></div></div>
          <Button variant="outline" className="border-blue-200 bg-white text-blue-800 hover:bg-blue-100" onClick={() => navigate(`/companies/${companyId}/tax-history`)}>查看历史记录</Button>
        </CardContent>
      </Card>

      <Card className="client-action-strip mt-5">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-white p-2.5 text-indigo-700 shadow-sm"><CircleDollarSign className="h-5 w-5" /></div><div><p className="font-semibold">贷款评估</p><p className="mt-1 text-sm leading-6 text-slate-600">使用合规的征信查询入口，回传查询报告，并保留当前企业的私有操作历史。</p></div></div>
          <Button variant="outline" className="border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100" onClick={() => navigate(`/companies/${companyId}/loan-assessment`)}>进入贷款评估</Button>
        </CardContent>
      </Card>

      <section className="mt-7 grid gap-4 md:grid-cols-3">
        <InfoCard icon={ShieldCheck} title="服务状态" value="已开通" detail="企业可查看已核验的服务信息" />
        <InfoCard icon={FileCheck2} title="最近申报期间" value={latestRecord?.period || "—"} detail={latestRecord ? `${latestRecord.taxType} · ${latestRecord.status}` : "申报数据录入后将在此展示"} />
        <InfoCard icon={CircleDollarSign} title="税务健康评分" value={company.healthScore?.toString() || "—"} detail="评分规则将在后续版本启用" />
      </section>

      <section className="mt-8 grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
        <ServicePanel title="财税申报记录" description="服务人员维护并经核验后的申报汇总数据。" icon={FileText} loading={recordsQuery.isLoading} error={recordsQuery.isError || (!recordsQuery.isLoading && recordsQuery.data === undefined)} empty="暂未录入申报记录" items={(recordsQuery.data ?? []).map(record => <div key={record.id}><p className="font-medium">{record.period} · {record.taxType}</p><p className="mt-1 text-sm text-slate-500">应纳税额：{record.taxPayable === null ? "—" : `¥${record.taxPayable}`} · 实缴：{record.taxPaid === null ? "—" : `¥${record.taxPaid}`}</p>{record.remark && <p className="mt-2 text-sm leading-6 text-slate-600">{record.remark}</p>}</div>)} />
        <ServicePanel title="成本票建议" description="帮助完善日常票据归集。" icon={WalletCards} tone="amber" loading={costAdvicesQuery.isLoading} error={costAdvicesQuery.isError || (!costAdvicesQuery.isLoading && costAdvicesQuery.data === undefined)} empty="暂时没有成本票建议" items={(costAdvicesQuery.data ?? []).map(advice => <div key={advice.id}><p className="font-medium">{advice.period} · {advice.category}</p><p className="mt-1 text-sm text-slate-500">建议补充：¥{advice.suggestedAmount}</p><p className="mt-2 text-sm leading-6 text-slate-600">{advice.reason}</p></div>)} />
      </section>

      <section className="mt-5 grid gap-5 lg:grid-cols-2">
        <ServicePanel title="代理记账机构已审核的财税建议" description="由受托服务机构基于申报文件完成复核后发布。" icon={Lightbulb} tone="emerald" loading={publishedAdvicesQuery.isLoading} error={publishedAdvicesQuery.isError || (!publishedAdvicesQuery.isLoading && publishedAdvicesQuery.data === undefined)} empty="暂时没有已发布的财税建议" items={(publishedAdvicesQuery.data ?? []).map(advice => <div key={advice.id}><div className="flex items-start justify-between gap-3"><p className="font-medium">{advice.title}</p><Badge variant="outline">{advice.priority === "high" ? "高优先级" : advice.priority === "low" ? "低优先级" : "中优先级"}</Badge></div><p className="mt-2 text-sm leading-6 text-slate-600">{advice.content}</p></div>)} />
        <ServicePanel title="已审核申报分析摘要" description="仅当对应申报分析已关联一条机构审核发布的建议时，企业才会看到摘要结论。" icon={FileCheck2} tone="emerald" loading={publishedAnalysesQuery.isLoading} error={publishedAnalysesQuery.isError || (!publishedAnalysesQuery.isLoading && publishedAnalysesQuery.data === undefined)} empty="暂时没有已发布的申报分析摘要" items={(publishedAnalysesQuery.data ?? []).map(item => <div key={item.analysis.id}><p className="font-medium">{item.declaration.period} · 申报分析</p><p className="mt-2 text-sm leading-6 text-slate-600">{analysisSummary(item.analysis.summary)}</p></div>)} />
      </section>
    </main>
  </div>;
}

function InactiveDashboard({ company, meta, onBack }: { company: { name: string; creditCode: string; status: "active" | "pending" | "rejected"; rejectReason: string | null }; meta: { label: string; className: string }; onBack: () => void }) {
  return <div className="min-h-screen bg-[#f7f9fc]"><Topbar onBack={onBack} /><main className="mx-auto max-w-3xl px-6 py-16"><Card className="border-slate-200 bg-white"><CardHeader><Badge variant="outline" className={`w-fit ${meta.className}`}>{meta.label}</Badge><CardTitle className="mt-4 text-2xl">{company.name}</CardTitle><CardDescription>统一社会信用代码：{company.creditCode}</CardDescription></CardHeader><CardContent><Separator className="mb-5" /><p className="leading-7 text-slate-600">{company.status === "rejected" ? company.rejectReason || "企业资料需要补充，请联系服务人员了解处理方式。" : "企业资料正在进行人工审核。审核通过后，这里将为您展示财税申报记录、成本票建议与服务进度。"}</p><Button className="mt-7" onClick={onBack}>返回企业中心</Button></CardContent></Card></main></div>;
}

function Topbar({ onBack }: { onBack: () => void }) { return <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex h-16 max-w-7xl items-center px-6 lg:px-8"><Button variant="ghost" size="sm" className="gap-2" onClick={onBack}><ArrowLeft className="h-4 w-4" />返回企业中心</Button><div className="ml-4 flex items-center gap-2 border-l border-slate-200 pl-4"><Building2 className="h-4 w-4 text-blue-700" /><span className="text-sm font-medium">企伴</span></div></div></header>; }
function analysisSummary(value: string | null) { try { const parsed = JSON.parse(value || "{}"); return typeof parsed.summary === "string" && parsed.summary ? parsed.summary : "代理记账机构已完成申报文件核验。"; } catch { return value || "代理记账机构已完成申报文件核验。"; } }
function InfoCard({ icon: Icon, title, value, detail }: { icon: typeof Building2; title: string; value: string; detail: string }) { return <Card className="client-metric-card"><CardContent className="p-5"><div className="flex items-center justify-between"><p className="text-sm text-slate-500">{title}</p><Icon className="h-4 w-4 text-blue-700" /></div><p className="mt-5 text-3xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p></CardContent></Card>; }
function ServicePanel({ title, description, icon: Icon, tone = "blue", loading, error, empty, items }: { title: string; description: string; icon: typeof FileText; tone?: "blue" | "amber" | "emerald"; loading: boolean; error: boolean; empty: string; items: React.ReactNode[] }) { const toneClass = tone === "amber" ? "bg-amber-50 text-amber-700" : tone === "emerald" ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700"; const state = resolveServicePanelState({ loading, error, itemCount: items.length }); return <Card className="client-service-card"><CardHeader><div className="flex items-center gap-3"><div className={`rounded-xl p-2.5 ${toneClass}`}><Icon className="h-5 w-5" /></div><div><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></div></div></CardHeader><CardContent><div className="space-y-4">{state === "loading" ? <p className="text-sm text-slate-500">正在读取服务数据…</p> : state === "error" ? <p className="text-sm text-rose-700">暂时无法读取服务数据，请稍后重试。</p> : state === "content" ? items : <div className="client-empty rounded-xl border border-dashed px-5 py-9 text-center"><p className="font-medium">{empty}</p><p className="mt-2 text-sm text-slate-500">服务人员完成维护后，信息将展示在这里。</p></div>}</div></CardContent></Card>; }
function Loading() { return <div className="grid min-h-screen place-items-center bg-[#f7f9fc]"><div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>; }
function AccessNotice({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-[#f7f9fc] px-6"><Card className="w-full max-w-md border-slate-200 bg-white"><CardHeader><CardTitle>{title}</CardTitle><CardDescription className="leading-6">{description}</CardDescription></CardHeader><CardContent><Button className="w-full bg-blue-700" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
