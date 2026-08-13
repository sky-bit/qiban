import { PlatformSidebar } from "@/components/PlatformSidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { FileText, WalletCards } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

const currentPeriod = new Date().toISOString().slice(0, 7);

function emptyRecord() {
  return { period: currentPeriod, taxType: "增值税", income: "", cost: "", profit: "", taxPayable: "", taxPaid: "", remark: "", status: "submitted" as const };
}

function emptyCostAdvice() {
  return { period: currentPeriod, category: "票据归集", suggestedAmount: "", reason: "" };
}

function numberOrUndefined(value: string) {
  return value.trim() === "" ? undefined : Number(value);
}

export default function TaxServiceAdminPage() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const companiesQuery = trpc.platform.listCompanies.useQuery(undefined, { enabled: isAuthenticated && user?.role === "super_admin" });
  const companies = useMemo(() => (companiesQuery.data ?? []).filter(company => company.status === "active"), [companiesQuery.data]);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [record, setRecord] = useState(emptyRecord);
  const [costAdvice, setCostAdvice] = useState(emptyCostAdvice);
  const recordsQuery = trpc.platform.tax.listRecords.useQuery({ companyId: companyId ?? 0 }, { enabled: Boolean(companyId) });
  const costAdvicesQuery = trpc.platform.tax.listCostAdvices.useQuery({ companyId: companyId ?? 0 }, { enabled: Boolean(companyId) });
  const upsertRecord = trpc.platform.tax.upsertRecord.useMutation();
  const createCostAdvice = trpc.platform.tax.createCostAdvice.useMutation();

  useEffect(() => {
    if (!companyId && companies[0]) setCompanyId(companies[0].id);
  }, [companyId, companies]);

  if (loading) return <Loading />;
  if (!isAuthenticated) return <Access title="需要后台登录" description="财税服务管理仅向超级管理员开放。" action="前往后台登录" onAction={() => navigate("/backoffice/login")} />;
  if (user?.role !== "super_admin") return <Access title="无平台管理权限" description="当前账号不是企伴超级管理员。" action="返回服务中心" onAction={() => navigate("/")} />;

  async function saveRecord(event: FormEvent) {
    event.preventDefault();
    if (!companyId) return toast.error("请选择已认证企业");
    const numericValues = [record.income, record.cost, record.profit, record.taxPayable, record.taxPaid].map(numberOrUndefined);
    if (numericValues.some(value => value !== undefined && (!Number.isFinite(value) || value < 0))) return toast.error("金额应填写为不小于 0 的数字");
    try {
      await upsertRecord.mutateAsync({
        companyId,
        period: record.period,
        taxType: record.taxType.trim(),
        income: numberOrUndefined(record.income),
        cost: numberOrUndefined(record.cost),
        profit: numberOrUndefined(record.profit),
        taxPayable: numberOrUndefined(record.taxPayable),
        taxPaid: numberOrUndefined(record.taxPaid),
        remark: record.remark.trim() || undefined,
        status: record.status,
      });
      await utils.platform.tax.listRecords.invalidate({ companyId });
      toast.success("财税申报记录已保存");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "财税申报记录保存失败");
    }
  }

  async function saveCostAdvice(event: FormEvent) {
    event.preventDefault();
    if (!companyId) return toast.error("请选择已认证企业");
    const suggestedAmount = numberOrUndefined(costAdvice.suggestedAmount);
    if (suggestedAmount === undefined || !Number.isFinite(suggestedAmount) || suggestedAmount < 0) return toast.error("建议金额应填写为不小于 0 的数字");
    try {
      await createCostAdvice.mutateAsync({ companyId, period: costAdvice.period, category: costAdvice.category.trim(), suggestedAmount, reason: costAdvice.reason.trim() });
      await utils.platform.tax.listCostAdvices.invalidate({ companyId });
      toast.success("成本票建议已保存");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "成本票建议保存失败");
    }
  }

  const selectedCompany = companies.find(company => company.id === companyId);
  return <PlatformSidebar><main className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10"><section className="mb-7"><p className="text-sm font-semibold text-indigo-700">财税服务</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">基础财税记录与成本票建议</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">超级管理员可为已认证企业维护经核验的申报汇总与成本票建议。数据仅展示给对应企业客户，不会授予代理机构跨企业访问权限。</p></section><Card className="border-slate-200"><CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center"><Label htmlFor="tax-service-company" className="shrink-0">已认证企业</Label><select id="tax-service-company" className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm" value={companyId ?? ""} onChange={event => setCompanyId(Number(event.target.value))}><option value="" disabled>选择企业</option>{companies.map(company => <option key={company.id} value={company.id}>{company.name} · {company.creditCode}</option>)}</select>{selectedCompany && <Badge variant="outline" className="w-fit border-emerald-200 bg-emerald-50 text-emerald-700">已认证</Badge>}</CardContent></Card>{!companiesQuery.isLoading && companies.length === 0 ? <Empty text="暂无已认证企业，无法维护财税服务数据。" /> : <section className="mt-6 grid gap-6 xl:grid-cols-2"><Card className="border-slate-200"><CardHeader><CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-indigo-700" />维护申报汇总</CardTitle><CardDescription>同一企业、申报期间与税种重复提交将更新该条记录。</CardDescription></CardHeader><CardContent><form className="grid gap-4" onSubmit={saveRecord}><div className="grid gap-4 sm:grid-cols-2"><Field label="申报期间"><Input type="month" value={record.period} onChange={event => setRecord(value => ({ ...value, period: event.target.value }))} required /></Field><Field label="税种"><Input value={record.taxType} onChange={event => setRecord(value => ({ ...value, taxType: event.target.value }))} maxLength={50} required /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="营业收入"><Input inputMode="decimal" value={record.income} onChange={event => setRecord(value => ({ ...value, income: event.target.value }))} placeholder="可选" /></Field><Field label="成本"><Input inputMode="decimal" value={record.cost} onChange={event => setRecord(value => ({ ...value, cost: event.target.value }))} placeholder="可选" /></Field><Field label="利润"><Input inputMode="decimal" value={record.profit} onChange={event => setRecord(value => ({ ...value, profit: event.target.value }))} placeholder="可选" /></Field><Field label="应纳税额"><Input inputMode="decimal" value={record.taxPayable} onChange={event => setRecord(value => ({ ...value, taxPayable: event.target.value }))} placeholder="可选" /></Field><Field label="实缴税额"><Input inputMode="decimal" value={record.taxPaid} onChange={event => setRecord(value => ({ ...value, taxPaid: event.target.value }))} placeholder="可选" /></Field><Field label="状态"><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={record.status} onChange={event => setRecord(value => ({ ...value, status: event.target.value as typeof record.status }))}><option value="draft">草稿</option><option value="submitted">已申报</option><option value="accepted">已核验</option><option value="rejected">需处理</option></select></Field></div><Field label="说明"><Textarea value={record.remark} onChange={event => setRecord(value => ({ ...value, remark: event.target.value }))} maxLength={2000} placeholder="可选的核验说明" /></Field><Button type="submit" disabled={!companyId || upsertRecord.isPending}>{upsertRecord.isPending ? "正在保存…" : "保存申报汇总"}</Button></form></CardContent></Card><Card className="border-slate-200"><CardHeader><CardTitle className="flex items-center gap-2"><WalletCards className="h-5 w-5 text-amber-700" />新增成本票建议</CardTitle><CardDescription>每次保存均留下独立建议，供对应企业查看。</CardDescription></CardHeader><CardContent><form className="grid gap-4" onSubmit={saveCostAdvice}><div className="grid gap-4 sm:grid-cols-2"><Field label="建议期间"><Input type="month" value={costAdvice.period} onChange={event => setCostAdvice(value => ({ ...value, period: event.target.value }))} required /></Field><Field label="票据类别"><Input value={costAdvice.category} onChange={event => setCostAdvice(value => ({ ...value, category: event.target.value }))} maxLength={100} required /></Field></div><Field label="建议补充金额"><Input inputMode="decimal" value={costAdvice.suggestedAmount} onChange={event => setCostAdvice(value => ({ ...value, suggestedAmount: event.target.value }))} required placeholder="例如：0" /></Field><Field label="建议依据"><Textarea value={costAdvice.reason} onChange={event => setCostAdvice(value => ({ ...value, reason: event.target.value }))} maxLength={2000} required placeholder="说明票据归集或核验建议" /></Field><Button type="submit" variant="outline" disabled={!companyId || createCostAdvice.isPending}>{createCostAdvice.isPending ? "正在保存…" : "保存成本票建议"}</Button></form></CardContent></Card></section>}<section className="mt-6 grid gap-6 xl:grid-cols-2"><ListCard title="当前企业申报记录" loading={recordsQuery.isLoading} empty="暂无申报汇总记录。">{(recordsQuery.data ?? []).map(item => <div key={item.id} className="rounded-lg border border-slate-200 p-3"><div className="flex items-start justify-between gap-3"><p className="font-medium">{item.period} · {item.taxType}</p><Badge variant="outline">{item.status === "accepted" ? "已核验" : item.status === "submitted" ? "已申报" : item.status === "draft" ? "草稿" : "需处理"}</Badge></div><p className="mt-2 text-sm text-slate-600">应纳 ¥{item.taxPayable ?? "—"} · 实缴 ¥{item.taxPaid ?? "—"}</p>{item.remark && <p className="mt-2 text-sm leading-6 text-slate-600">{item.remark}</p>}</div>)}</ListCard><ListCard title="当前企业成本票建议" loading={costAdvicesQuery.isLoading} empty="暂无成本票建议。">{(costAdvicesQuery.data ?? []).map(item => <div key={item.id} className="rounded-lg border border-slate-200 p-3"><p className="font-medium">{item.period} · {item.category}</p><p className="mt-2 text-sm text-slate-600">建议补充：¥{item.suggestedAmount}</p><p className="mt-2 text-sm leading-6 text-slate-600">{item.reason}</p></div>)}</ListCard></section></main></PlatformSidebar>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-2"><Label>{label}</Label>{children}</div>; }
function ListCard({ title, loading, empty, children }: { title: string; loading: boolean; empty: string; children: React.ReactNode[] }) { return <Card className="border-slate-200"><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent><div className="space-y-3">{loading ? <p className="py-6 text-center text-sm text-slate-500">正在读取…</p> : children.length ? children : <p className="py-6 text-center text-sm text-slate-500">{empty}</p>}</div></CardContent></Card>; }
function Empty({ text }: { text: string }) { return <Card className="mt-6 border-dashed"><CardContent className="p-10 text-center text-sm text-slate-500">{text}</CardContent></Card>; }
function Loading() { return <div className="grid min-h-screen place-items-center bg-slate-50"><div className="h-9 w-9 animate-spin rounded-full border-2 border-slate-950 border-t-transparent" /></div>; }
function Access({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-slate-50 p-6"><Card className="w-full max-w-md"><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent><Button className="w-full" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
