import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { isClientAccountRole } from "@/lib/accountRole";
import { mobilePaths } from "@/lib/mobileNavigation";
import { trpc } from "@/lib/trpc";
import { FileCheck2, Lightbulb, ReceiptText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { CompanyChooser, EmptyState, Loading, MobileAccessNotice, MobilePage, RetryCard, Skeleton } from "./MobileContractResultsPage";

type HistoryDetail = {
  declaration: { id: number; period: string; documentType: "vat_return" | "income_tax_return" | "financial_statement" | "other" };
  analysis: { summary: string | null } | null;
  advices: Array<{ id: number; title: string; content: string; priority: "high" | "medium" | "low" }>;
};

const priorityLabel = { high: "高", medium: "中", low: "低" } as const;

function summary(raw: string | null | undefined) {
  try { const value = JSON.parse(raw || "{}"); return typeof value?.summary === "string" ? value.summary : typeof value?.message === "string" ? value.message : "机构已完成本期申报材料复核。"; } catch { return raw || "机构已完成本期申报材料复核。"; }
}

export default function MobileTaxHistoryPage() {
  const auth = useAuth();
  const [, navigate] = useLocation();
  const isClient = isClientAccountRole(auth.user?.role);
  const companiesQuery = trpc.companies.listMine.useQuery(undefined, { enabled: auth.isAuthenticated && isClient });
  const companies = useMemo(() => (companiesQuery.data ?? []).filter(company => company.status === "active"), [companiesQuery.data]);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const historyQuery = trpc.declarations.listPublishedHistory.useQuery({ companyId: companyId ?? 0 }, { enabled: Boolean(companyId) && isClient });
  const history = historyQuery.data ?? [];
  const [declarationFileId, setDeclarationFileId] = useState<number | null>(null);
  const selectedId = declarationFileId ?? history[0]?.declaration.id ?? null;
  const detailQuery = trpc.declarations.getPublishedHistoryDetail.useQuery({ companyId: companyId ?? 0, declarationFileId: selectedId ?? 0 }, { enabled: Boolean(companyId && selectedId) && isClient });

  useEffect(() => { if (!companyId && companies[0]) setCompanyId(companies[0].id); }, [companies, companyId]);
  useEffect(() => { setDeclarationFileId(null); }, [companyId]);
  if (auth.loading) return <Loading />;
  if (!auth.isAuthenticated) return <MobileAccessNotice title="请先登录移动端" description="财税历史仅对客户账号及其当前企业可见。" action="前往移动端登录" onAction={() => navigate(mobilePaths.home)} />;
  if (!isClient) return <MobileAccessNotice title="移动端仅供企业客户使用" description="后台账号不会读取企业财税服务历史。" action="退出登录" onAction={() => void auth.logout()} />;

  return <MobilePage title="财税服务历史" subtitle="按期查看已审核发布的申报分析与财税建议" onBack={() => navigate(mobilePaths.home)} icon={<ReceiptText className="h-5 w-5" />}>
    <CompanyChooser companies={companies} value={companyId} onChange={setCompanyId} loading={companiesQuery.isLoading} error={companiesQuery.isError} onRetry={() => void companiesQuery.refetch()} />
    {companyId && <><section className="px-5 py-5"><p className="text-sm font-semibold">历史记录</p>{historyQuery.isLoading ? <Skeleton /> : historyQuery.isError ? <RetryCard text="暂时无法读取财税历史" onRetry={() => void historyQuery.refetch()} /> : history.length === 0 ? <EmptyState icon={<ReceiptText className="h-6 w-6" />} title="暂无已发布财税记录" description="代理机构完成上传、分析、人工审核并发布后，每期记录会显示在这里。" /> : <div className="mt-3 space-y-2">{history.map(item => <button type="button" key={item.declaration.id} onClick={() => setDeclarationFileId(item.declaration.id)} className={`w-full rounded-2xl border p-3 text-left ${selectedId === item.declaration.id ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-white"}`}><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold">{item.declaration.period} · 申报服务</p><p className="mt-1 text-xs text-slate-500">{item.advices.length} 条已审核建议</p></div><Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700">已发布</Badge></div></button>)}</div>}</section><section className="border-t border-slate-100 px-5 py-5"><p className="text-sm font-semibold">本期详情</p>{detailQuery.isLoading ? <Skeleton /> : detailQuery.isError ? <RetryCard text="暂时无法读取本期详情" onRetry={() => void detailQuery.refetch()} /> : !selectedId || !detailQuery.data ? <EmptyState icon={<FileCheck2 className="h-6 w-6" />} title="请选择一条服务记录" description="详情始终按当前企业隔离，只展示已审核发布内容。" /> : <HistoryDetailCard item={detailQuery.data as HistoryDetail} />}</section></>}
  </MobilePage>;
}

function HistoryDetailCard({ item }: { item: HistoryDetail }) { return <div className="mt-3 space-y-3"><div className="rounded-2xl bg-slate-50 p-4"><div className="flex items-center gap-2"><FileCheck2 className="h-4 w-4 text-blue-700" /><p className="text-sm font-semibold">{item.declaration.period} · 申报分析</p></div><p className="mt-3 text-xs leading-5 text-slate-600">{summary(item.analysis?.summary)}</p></div><div className="space-y-2">{item.advices.map(advice => <div className="rounded-2xl border border-slate-200 p-4" key={advice.id}><div className="flex items-start justify-between gap-3"><div className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-600" /><p className="text-sm font-semibold">{advice.title}</p></div><Badge variant="outline" className="text-[10px]">{priorityLabel[advice.priority]}</Badge></div><p className="mt-2 text-xs leading-5 text-slate-600">{advice.content}</p></div>)}</div></div>; }
