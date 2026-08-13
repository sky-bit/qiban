import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, CalendarDays, FileCheck2, Lightbulb, ReceiptText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useRoute } from "wouter";

type StoredSummary = { summary?: string; message?: string; suggestions?: Array<{ title?: string; content?: string; priority?: "high" | "medium" | "low" }> };
type TaxHistoryDetail = {
  declaration: { id: number; period: string; documentType: "vat_return" | "income_tax_return" | "financial_statement" | "other" };
  analysis: { summary: string | null } | null;
  advices: Array<{ id: number; title: string; content: string; priority: "high" | "medium" | "low"; publishedAt: Date | null }>;
};

function parseStoredSummary(raw: string | null): StoredSummary {
  try { const value = JSON.parse(raw || "{}"); return value && typeof value === "object" ? value as StoredSummary : {}; } catch { return { summary: raw || undefined }; }
}

const priorityLabel = { high: "高优先级", medium: "中优先级", low: "低优先级" } as const;

export default function TaxHistoryPage() {
  const { isAuthenticated, loading } = useAuth();
  const [, params] = useRoute("/companies/:companyId/tax-history");
  const [, navigate] = useLocation();
  const companyId = Number(params?.companyId);
  const historyQuery = trpc.declarations.listPublishedHistory.useQuery({ companyId }, { enabled: isAuthenticated && Number.isInteger(companyId) && companyId > 0 });
  const history = useMemo(() => historyQuery.data ?? [], [historyQuery.data]);
  const [selectedDeclarationId, setSelectedDeclarationId] = useState<number | null>(null);
  const activeDeclarationId = selectedDeclarationId ?? history[0]?.declaration.id ?? null;
  const detailQuery = trpc.declarations.getPublishedHistoryDetail.useQuery({ companyId, declarationFileId: activeDeclarationId ?? 0 }, { enabled: Boolean(activeDeclarationId) && isAuthenticated });

  useEffect(() => { setSelectedDeclarationId(null); }, [companyId]);
  if (loading) return <Loading />;
  if (!isAuthenticated) return <Access title="需要登录" description="请登录后查看企业已审核发布的财税服务历史。" action="立即登录" onAction={() => startLogin()} />;

  return <div className="min-h-screen bg-[#f7f9fc] text-slate-950"><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex h-16 max-w-7xl items-center px-6 lg:px-8"><Button variant="ghost" size="sm" className="gap-2" onClick={() => navigate(`/companies/${companyId}`)}><ArrowLeft className="h-4 w-4" />返回企业驾驶舱</Button><div className="ml-4 flex items-center gap-2 border-l border-slate-200 pl-4"><ReceiptText className="h-4 w-4 text-blue-700" /><span className="text-sm font-medium">企伴 · 财税服务历史</span></div></div></header><main className="mx-auto max-w-7xl px-6 py-10 lg:px-8"><section className="rounded-[1.5rem] bg-slate-950 px-7 py-8 text-white"><p className="text-sm font-medium text-blue-200">企业财税服务</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">每期分析与审核建议</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">仅展示当前企业由受托代理记账机构人工审核并发布的申报分析和财税建议。每次上传均按申报期间独立留存。</p></section><div className="mt-7 grid gap-5 lg:grid-cols-[.9fr_1.1fr]"><Card className="border-slate-200 bg-white"><CardHeader><CardTitle className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-blue-700" />历史记录</CardTitle><CardDescription>按申报期间倒序排列；同一期间可以有多份上传记录。</CardDescription></CardHeader><CardContent><div className="space-y-3">{historyQuery.isLoading ? <p className="py-8 text-center text-sm text-slate-500">正在读取历史记录…</p> : historyQuery.isError ? <ErrorState onRetry={() => void historyQuery.refetch()} /> : history.length === 0 ? <EmptyState /> : history.map(item => <button type="button" key={item.declaration.id} onClick={() => setSelectedDeclarationId(item.declaration.id)} className={`w-full rounded-xl border p-4 text-left transition-colors ${activeDeclarationId === item.declaration.id ? "border-blue-300 bg-blue-50" : "border-slate-200 hover:border-blue-200 hover:bg-slate-50"}`}><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{item.declaration.period} · 申报服务记录</p><p className="mt-1 text-sm text-slate-500">{item.advices.length} 条已审核建议 · {item.analysis ? "含分析摘要" : "人工审核发布"}</p></div><Badge variant="outline" className="shrink-0 border-emerald-200 bg-emerald-50 text-emerald-700">已发布</Badge></div></button>)}</div></CardContent></Card><Card className="border-slate-200 bg-white"><CardHeader><CardTitle className="flex items-center gap-2"><FileCheck2 className="h-5 w-5 text-emerald-700" />本期服务详情</CardTitle><CardDescription>分析结论为工作辅助信息，重要事项请结合完整资料与专业意见处理。</CardDescription></CardHeader><CardContent>{detailQuery.isLoading ? <p className="py-10 text-center text-sm text-slate-500">正在读取本期详情…</p> : detailQuery.isError ? <ErrorState onRetry={() => void detailQuery.refetch()} /> : !activeDeclarationId ? <EmptyState /> : !detailQuery.data ? <EmptyState text="当前记录暂不可查看" /> : <TaxPeriodDetail item={detailQuery.data as TaxHistoryDetail} />}</CardContent></Card></div></main></div>;
}

function TaxPeriodDetail({ item }: { item: TaxHistoryDetail }) {
  const result = parseStoredSummary(item.analysis?.summary ?? null);
  return <div className="space-y-5"><div className="rounded-xl bg-slate-50 p-4"><div className="flex items-center justify-between gap-3"><p className="font-semibold">{item.declaration.period} · 申报分析</p><Badge variant="outline">{item.declaration.documentType === "vat_return" ? "增值税申报" : item.declaration.documentType === "income_tax_return" ? "所得税申报" : item.declaration.documentType === "financial_statement" ? "财务报表" : "申报材料"}</Badge></div><p className="mt-3 text-sm leading-6 text-slate-700">{result.summary || result.message || "机构已完成本期申报材料复核并发布服务建议。"}</p></div><div><div className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-600" /><p className="font-semibold">已审核财税建议</p></div><div className="mt-3 space-y-3">{item.advices.map(advice => <div className="rounded-xl border border-slate-200 p-4" key={advice.id}><div className="flex items-start justify-between gap-3"><p className="font-medium">{advice.title}</p><Badge variant="outline">{priorityLabel[advice.priority]}</Badge></div><p className="mt-2 text-sm leading-6 text-slate-600">{advice.content}</p><p className="mt-3 text-xs text-slate-400">发布时间：{advice.publishedAt ? new Date(advice.publishedAt).toLocaleString("zh-CN") : "已审核发布"}</p></div>)}</div></div></div>;
}

function EmptyState({ text = "暂时没有已发布的财税历史" }: { text?: string }) { return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center"><ReceiptText className="mx-auto h-7 w-7 text-blue-700" /><p className="mt-3 font-medium">{text}</p><p className="mt-2 text-sm leading-6 text-slate-500">代理机构完成本期复核并发布后，记录会在这里按企业隔离展示。</p></div>; }
function ErrorState({ onRetry }: { onRetry: () => void }) { return <div className="rounded-xl border border-rose-100 bg-rose-50 p-5"><p className="font-medium text-rose-900">暂时无法读取财税历史</p><p className="mt-2 text-sm leading-6 text-rose-700">请稍后重试；系统不会以其他企业的数据替代当前记录。</p><Button variant="outline" size="sm" className="mt-4 border-rose-200 bg-white text-rose-800" onClick={onRetry}>重新加载</Button></div>; }
function Loading() { return <div className="grid min-h-screen place-items-center bg-[#f7f9fc]"><div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>; }
function Access({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-[#f7f9fc] px-6"><Card className="w-full max-w-md"><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent><Button className="w-full bg-blue-700" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
