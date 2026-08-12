import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isClientAccountRole } from "@/lib/accountRole";
import { mobilePaths } from "@/lib/mobileNavigation";
import { trpc } from "@/lib/trpc";
import { AlertTriangle, ArrowLeft, Building2, FileSearch, FileText, RefreshCw, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";

type RiskPoint = { title: string; riskLevel: "high" | "medium" | "low"; clause: string; concern: string; recommendation: string };
type ContractResult = { summary: string; riskLevel: "high" | "medium" | "low" | "unknown"; keyTerms: Array<{ label: string; value: string }>; riskPoints: RiskPoint[]; disclaimer: string; confidence: number; message: string };
const riskClass = { high: "bg-rose-50 text-rose-700", medium: "bg-amber-50 text-amber-700", low: "bg-emerald-50 text-emerald-700", unknown: "bg-slate-100 text-slate-600" } as const;
const riskLabel = { high: "高风险", medium: "中风险", low: "低风险", unknown: "待核验" } as const;

function parseContractResult(payload: string): ContractResult | null {
  try {
    const value = JSON.parse(payload) as Partial<ContractResult>;
    return typeof value.summary === "string" && Array.isArray(value.riskPoints) ? { summary: value.summary, riskLevel: value.riskLevel === "high" || value.riskLevel === "medium" || value.riskLevel === "low" ? value.riskLevel : "unknown", keyTerms: Array.isArray(value.keyTerms) ? value.keyTerms : [], riskPoints: value.riskPoints as RiskPoint[], disclaimer: value.disclaimer || "AI 初步分析，仅供参考，不构成法律意见。", confidence: typeof value.confidence === "number" ? value.confidence : 0, message: value.message || "分析结果已生成。" } : null;
  } catch { return null; }
}

export default function MobileContractResultsPage() {
  const auth = useAuth();
  const [, navigate] = useLocation();
  const isClient = isClientAccountRole(auth.user?.role);
  const companiesQuery = trpc.companies.listMine.useQuery(undefined, { enabled: auth.isAuthenticated && isClient });
  const activeCompanies = useMemo(() => (companiesQuery.data ?? []).filter(company => company.status === "active"), [companiesQuery.data]);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const contractsQuery = trpc.contracts.list.useQuery({ companyId: companyId ?? 0 }, { enabled: Boolean(companyId) && isClient });
  const contracts = contractsQuery.data ?? [];
  const [contractId, setContractId] = useState<number | null>(null);
  const historyQuery = trpc.contracts.listHistory.useQuery({ companyId: companyId ?? 0, contractId: contractId ?? 0 }, { enabled: Boolean(companyId && contractId) && isClient });

  useEffect(() => { if (!companyId && activeCompanies[0]) setCompanyId(activeCompanies[0].id); }, [activeCompanies, companyId]);
  useEffect(() => { setContractId(null); }, [companyId]);
  useEffect(() => { if (!contractId && contracts[0]) setContractId(contracts[0].contract.id); }, [contracts, contractId]);

  if (auth.loading) return <Loading />;
  if (!auth.isAuthenticated) return <MobileAccessNotice title="请先登录移动端" description="合同结果仅对客户账号及其当前企业可见。" action="前往移动端登录" onAction={() => navigate(mobilePaths.home)} />;
  if (!isClient) return <MobileAccessNotice title="移动端仅供企业客户使用" description="后台账号不会读取企业合同和分析结果。" action="退出登录" onAction={() => void auth.logout()} />;

  return <MobilePage title="合同分析结果" subtitle="仅展示当前企业已生成的分析结论" onBack={() => navigate(mobilePaths.home)} icon={<FileSearch className="h-5 w-5" />}><CompanyChooser companies={activeCompanies} value={companyId} onChange={setCompanyId} loading={companiesQuery.isLoading} error={companiesQuery.isError} onRetry={() => void companiesQuery.refetch()} />{companyId && <><section className="px-5 py-5"><p className="text-sm font-semibold">合同列表</p>{contractsQuery.isLoading ? <Skeleton /> : contractsQuery.isError ? <RetryCard text="暂时无法读取合同结果" onRetry={() => void contractsQuery.refetch()} /> : contracts.length === 0 ? <EmptyState icon={<FileText className="h-6 w-6" />} title="暂无合同分析结果" description="当前企业尚未生成可在移动端查看的合同分析结果。" /> : <div className="mt-3 space-y-2">{contracts.map(item => <button type="button" key={item.contract.id} onClick={() => setContractId(item.contract.id)} className={`w-full rounded-2xl border p-3 text-left ${contractId === item.contract.id ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-white"}`}><div className="flex items-center justify-between gap-3"><p className="truncate text-sm font-semibold">{item.contract.title}</p><Badge variant="outline" className="shrink-0 text-[10px]">{item.contract.status === "analyzed" ? "已分析" : item.contract.status === "failed" ? "待处理" : "处理中"}</Badge></div><p className="mt-1 truncate text-xs text-slate-500">{item.contract.counterparty || item.file.originalFileName}</p></button>)}</div>}</section><section className="border-t border-slate-100 px-5 py-5"><p className="text-sm font-semibold">分析结论</p>{historyQuery.isLoading ? <Skeleton /> : historyQuery.isError ? <RetryCard text="暂时无法读取分析结论" onRetry={() => void historyQuery.refetch()} /> : !contractId ? <EmptyState icon={<FileSearch className="h-6 w-6" />} title="请选择一份合同" description="分析结果将始终按当前企业隔离展示。" /> : !historyQuery.data?.length ? <EmptyState icon={<FileText className="h-6 w-6" />} title="该合同暂无结果" description="分析生成后会在移动端以只读形式展示。" /> : <div className="mt-3 space-y-4">{historyQuery.data.map(item => { const result = parseContractResult(item.analysis.analysisPayload); return result ? <ContractResultCard key={item.analysis.id} result={result} /> : <RetryCard text="该条分析结果暂时无法解析" />; })}</div>}</section></>}</MobilePage>;
}

function ContractResultCard({ result }: { result: ContractResult }) { return <Card className="border-slate-200"><CardContent className="p-4"><div className="flex items-center justify-between gap-3"><Badge className={`border-0 ${riskClass[result.riskLevel]}`}>{riskLabel[result.riskLevel]}</Badge><span className="text-[11px] text-slate-500">置信度 {Math.round(result.confidence * 100)}%</span></div><p className="mt-4 text-sm leading-6 text-slate-700">{result.summary || result.message}</p>{result.keyTerms.length > 0 && <div className="mt-4 grid gap-2">{result.keyTerms.map((term, index) => <div key={`${term.label}-${index}`} className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">{term.label}</p><p className="mt-1 text-sm">{term.value}</p></div>)}</div>}{result.riskPoints.length > 0 && <div className="mt-4 space-y-3">{result.riskPoints.map((point, index) => <div key={`${point.title}-${index}`} className="rounded-xl border border-slate-200 p-3"><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /><p className="text-sm font-semibold">{point.title}</p></div><p className="mt-2 text-xs leading-5 text-slate-600">{point.concern}</p>{point.recommendation && <p className="mt-2 text-xs leading-5 text-blue-800">建议：{point.recommendation}</p>}</div>)}</div>}<p className="mt-4 text-[11px] leading-5 text-slate-500">{result.disclaimer}</p></CardContent></Card>; }

export function MobilePage({ title, subtitle, onBack, icon, children }: { title: string; subtitle: string; onBack: () => void; icon: React.ReactNode; children: React.ReactNode }) { return <div className="min-h-screen bg-[#f5f7fb] text-slate-950"><main className="mx-auto min-h-screen max-w-[430px] bg-white pb-8"><header className="bg-[#07162f] px-5 pb-6 pt-5 text-white"><button type="button" onClick={onBack} className="flex items-center gap-1 text-xs text-blue-200"><ArrowLeft className="h-3.5 w-3.5" />返回移动端首页</button><div className="mt-6 flex items-start gap-3"><div className="rounded-xl bg-white/10 p-2.5 text-blue-100">{icon}</div><div><p className="text-lg font-semibold">{title}</p><p className="mt-1 text-xs leading-5 text-slate-300">{subtitle}</p></div></div></header>{children}</main></div>; }
export function CompanyChooser({ companies, value, onChange, loading, error, onRetry }: { companies: Array<{ id: number; name: string; creditCode: string }>; value: number | null; onChange: (id: number) => void; loading: boolean; error: boolean; onRetry: () => void }) { if (loading) return <section className="px-5 py-5"><Skeleton /></section>; if (error) return <section className="px-5 py-5"><RetryCard text="暂时无法读取企业档案" onRetry={onRetry} /></section>; if (!companies.length) return <section className="px-5 py-5"><EmptyState icon={<Building2 className="h-6 w-6" />} title="暂无已认证企业" description="仅已认证企业的分析结果可在移动端查看。" /></section>; return <section className="border-b border-slate-100 px-5 py-4"><p className="text-[11px] font-semibold tracking-wide text-slate-400">当前企业</p><select aria-label="切换企业" value={value ?? ""} onChange={event => onChange(Number(event.target.value))} className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium">{companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}</select></section>; }
export function RetryCard({ text, onRetry }: { text: string; onRetry?: () => void }) { return <Card className="mt-3 border-rose-100 bg-rose-50"><CardContent className="p-4"><p className="text-sm font-semibold text-rose-900">{text}</p><p className="mt-1 text-xs leading-5 text-rose-700">请稍后重试；不会显示其他企业的数据。</p>{onRetry && <Button size="sm" variant="outline" onClick={onRetry} className="mt-3 border-rose-200 bg-white text-rose-800"><RefreshCw className="mr-1.5 h-3.5 w-3.5" />重新加载</Button>}</CardContent></Card>; }
export function EmptyState({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) { return <div className="mt-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-9 text-center"><div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-white text-blue-700">{icon}</div><p className="mt-3 text-sm font-semibold">{title}</p><p className="mt-1 text-xs leading-5 text-slate-500">{description}</p></div>; }
export function Skeleton() { return <div className="mt-3 h-20 animate-pulse rounded-2xl bg-slate-100" />; }
export function Loading() { return <div className="grid min-h-screen place-items-center bg-[#07162f]"><div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-300 border-t-transparent" /></div>; }
export function MobileAccessNotice({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-[#07162f] px-5"><Card className="w-full max-w-[390px] border-0"><CardContent className="p-6"><ShieldAlert className="h-6 w-6 text-blue-700" /><p className="mt-5 text-lg font-semibold">{title}</p><p className="mt-2 text-sm leading-6 text-slate-600">{description}</p><Button className="mt-6 w-full bg-blue-700" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
