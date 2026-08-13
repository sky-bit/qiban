import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { resolveSelfServiceReadState } from "@/lib/selfServiceReadState";
import { AlertTriangle, ArrowLeft, Building2, FileSearch, FileText, History, RefreshCw, ShieldAlert, UploadCloud } from "lucide-react";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

type UploadedContractFile = { id: string; originalFileName: string; mediaType: string; sizeBytes: number; url: string };
type RiskPoint = { title: string; riskLevel: "high" | "medium" | "low"; clause: string; concern: string; recommendation: string };
type ContractResult = { summary: string; riskLevel: "high" | "medium" | "low" | "unknown"; keyTerms: Array<{ label: string; value: string }>; riskPoints: RiskPoint[]; disclaimer: string; message: string; confidence: number };

const riskClass = {
  high: "border-rose-200 bg-rose-50 text-rose-700",
  medium: "border-amber-200 bg-amber-50 text-amber-700",
  low: "border-emerald-200 bg-emerald-50 text-emerald-700",
  unknown: "border-slate-200 bg-slate-50 text-slate-600",
} as const;

const riskLabel = { high: "高风险", medium: "中风险", low: "低风险", unknown: "待核验" } as const;

function parseResult(payload: string): ContractResult | null {
  try {
    const parsed = JSON.parse(payload) as Partial<ContractResult>;
    return typeof parsed.summary === "string" && Array.isArray(parsed.riskPoints) ? {
      summary: parsed.summary,
      riskLevel: parsed.riskLevel === "high" || parsed.riskLevel === "medium" || parsed.riskLevel === "low" ? parsed.riskLevel : "unknown",
      keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [],
      riskPoints: parsed.riskPoints as RiskPoint[],
      disclaimer: parsed.disclaimer || "AI 初步分析，仅供参考，不构成法律意见。",
      message: parsed.message || "AI 初步分析已生成。",
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0,
    } : null;
  } catch {
    return null;
  }
}

function formatTime(value: Date | string) {
  return new Date(value).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
}

export default function ContractAnalysisPage() {
  const { user, isAuthenticated, loading } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const companiesQuery = trpc.companies.listMine.useQuery(undefined, { enabled: isAuthenticated && user?.role === "client" });
  const [companyId, setCompanyId] = useState<number | null>(null);
  const activeCompanies = useMemo(() => (companiesQuery.data ?? []).filter(company => company.status === "active"), [companiesQuery.data]);
  const contractsQuery = trpc.contracts.list.useQuery({ companyId: companyId ?? 0 }, { enabled: isAuthenticated && user?.role === "client" && Boolean(companyId) });
  const [selectedContractId, setSelectedContractId] = useState<number | null>(null);
  const historyInput = useMemo(() => ({ companyId: companyId ?? 0, contractId: selectedContractId ?? 0 }), [companyId, selectedContractId]);
  const historyQuery = trpc.contracts.listHistory.useQuery(historyInput, { enabled: Boolean(selectedContractId) && Boolean(companyId) && isAuthenticated });
  const register = trpc.contracts.registerUploadedFile.useMutation();
  const analyze = trpc.contracts.analyze.useMutation();
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [contractType, setContractType] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const contracts = contractsQuery.data ?? [];
  const latestAnalysis = historyQuery.data?.[0]?.analysis;
  const result = latestAnalysis ? parseResult(latestAnalysis.analysisPayload) : null;
  const contractsReadState = resolveSelfServiceReadState({ isLoading: contractsQuery.isLoading, isError: contractsQuery.isError || (!contractsQuery.isLoading && contractsQuery.data === undefined), itemCount: contracts.length });
  const historyReadState = resolveSelfServiceReadState({ isLoading: historyQuery.isLoading, isError: historyQuery.isError || (Boolean(selectedContractId) && !historyQuery.isLoading && historyQuery.data === undefined), itemCount: historyQuery.data?.length ?? 0 });

  useEffect(() => {
    if (!companyId && activeCompanies[0]) setCompanyId(activeCompanies[0].id);
  }, [activeCompanies, companyId]);

  useEffect(() => {
    setSelectedContractId(null);
  }, [companyId]);

  useEffect(() => {
    if (!selectedContractId && contracts[0]) setSelectedContractId(contracts[0].contract.id);
  }, [contracts, selectedContractId]);

  async function runAnalysis(contractId: number) {
    if (!companyId) return;
    try {
      const result = await analyze.mutateAsync({ companyId, contractId });
      await Promise.all([utils.contracts.list.invalidate({ companyId }), utils.contracts.listHistory.invalidate({ companyId, contractId })]);
      toast.success(result.status === "completed" ? "合同初步分析已生成" : "合同已保存，建议人工核验");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "合同分析未完成，请稍后重试");
    }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyId) {
      toast.error("请先选择已认证通过的企业");
      return;
    }
    if (!selectedFile) {
      toast.error("请先选择业务合同文件");
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      toast.error("业务合同文件不得超过 10 MB");
      return;
    }
    const accepted = ["image/jpeg", "image/png", "application/pdf"];
    if (!accepted.includes(selectedFile.type)) {
      toast.error("仅支持 JPG、PNG 或 PDF 格式的业务合同");
      return;
    }
    setUploading(true);
    try {
      const response = await fetch("/api/files/contracts", { method: "PUT", headers: { "Content-Type": selectedFile.type, "X-File-Name": encodeURIComponent(selectedFile.name), "X-Company-Id": String(companyId) }, body: selectedFile });
      const body = await response.json() as { file?: UploadedContractFile; message?: string };
      if (!response.ok || !body.file) throw new Error(body.message || "业务合同上传失败");
      const contractId = await register.mutateAsync({ companyId, fileId: body.file.id, title: title.trim(), counterparty: counterparty.trim() || undefined, contractType: contractType.trim() || undefined });
      setSelectedContractId(contractId);
      setSelectedFile(null);
      setTitle("");
      setCounterparty("");
      setContractType("");
      await utils.contracts.list.invalidate({ companyId });
      toast.success("业务合同已安全保存，正在进行初步分析");
      await runAnalysis(contractId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "业务合同上传失败，请稍后重试");
    } finally {
      setUploading(false);
    }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (file) {
      setSelectedFile(file);
      if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 200));
    }
  }

  if (loading) return <div className="grid min-h-screen place-items-center bg-[#f7f9fc]"><div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>;
  if (!isAuthenticated || user?.role !== "client") return <main className="grid min-h-screen place-items-center bg-[#f7f9fc] p-6"><Card className="max-w-md"><CardHeader><CardTitle>需要客户账号登录</CardTitle><CardDescription>业务合同仅可在客户企业工作台中访问，后台账号不可查看。</CardDescription></CardHeader><CardContent><Button onClick={() => navigate("/")}>返回客户登录页</Button></CardContent></Card></main>;

  return (
    <div className="client-shell">
      <header className="client-topbar"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 lg:px-8"><button className="flex items-center gap-2.5" onClick={() => navigate("/")}><div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-700 text-white"><Building2 className="h-5 w-5" /></div><span className="text-lg font-semibold tracking-tight">企伴</span></button><Button variant="ghost" className="gap-2" onClick={() => navigate("/")}><ArrowLeft className="h-4 w-4" />返回服务中心</Button></div></header>
      <main className="client-main">
        <section className="client-hero rounded-[1.75rem] px-7 py-8 text-white"><div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-sm font-medium text-blue-200">客户自主服务</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">业务合同 AI 风险分析</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">安全上传业务合同，识别需要重点复核的条款，并在您的私有工作空间保留每次分析历史。</p></div><div className="rounded-2xl bg-white/10 p-3 text-blue-100"><FileSearch className="h-7 w-7" /></div></div></section>

        {activeCompanies.length === 0 ? <Card className="mt-8 border-amber-200 bg-amber-50"><CardHeader><CardTitle>请先完成企业认证</CardTitle><CardDescription>业务合同、财税与员工数据必须归属一间已认证通过的企业。请先在企业服务中心提交并完成企业认证。</CardDescription></CardHeader><CardContent><Button onClick={() => navigate("/")}>返回企业服务中心</Button></CardContent></Card> : <><Card className="client-context-bar mt-8"><CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center"><Label htmlFor="contract-company" className="shrink-0">当前企业</Label><select id="contract-company" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:max-w-xl" value={companyId ?? ""} onChange={event => setCompanyId(Number(event.target.value))}>{activeCompanies.map(company => <option key={company.id} value={company.id}>{company.name} · {company.creditCode}</option>)}</select><Badge variant="outline" className="w-fit border-emerald-200 bg-emerald-50 text-emerald-700">数据仅归属当前企业</Badge></CardContent></Card>
        <div className="mt-6 grid gap-6 xl:grid-cols-[390px_minmax(0,1fr)]">
          <div className="space-y-6">
            <Card className="client-work-card"><CardHeader><CardTitle className="text-lg">上传业务合同</CardTitle><CardDescription>支持 JPG、PNG、PDF，单文件最大 10 MB。</CardDescription></CardHeader><CardContent><form className="space-y-4" onSubmit={handleUpload}><div className="space-y-2"><Label htmlFor="contract-title">合同名称</Label><Input id="contract-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={200} placeholder="例如：软件服务合同" required /></div><div className="space-y-2"><Label htmlFor="contract-counterparty">交易相对方 <span className="text-slate-400">（选填）</span></Label><Input id="contract-counterparty" value={counterparty} onChange={event => setCounterparty(event.target.value)} maxLength={200} placeholder="例如：甲方公司名称" /></div><div className="space-y-2"><Label htmlFor="contract-type">合同类型 <span className="text-slate-400">（选填）</span></Label><Input id="contract-type" value={contractType} onChange={event => setContractType(event.target.value)} maxLength={100} placeholder="例如：采购、服务、技术开发" /></div><label className="client-empty flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors hover:border-blue-300 hover:bg-blue-50/50"><UploadCloud className="h-5 w-5 text-blue-700" /><span className="mt-2 text-sm font-medium text-slate-800">{selectedFile ? selectedFile.name : "选择合同文件"}</span><span className="mt-1 text-xs text-slate-500">文件将仅向当前账号开放</span><input className="sr-only" type="file" accept="image/jpeg,image/png,application/pdf" onChange={chooseFile} /></label><Button className="w-full bg-blue-700 hover:bg-blue-800" disabled={uploading || register.isPending || analyze.isPending}>{uploading || register.isPending ? "正在安全保存…" : analyze.isPending ? "正在初步分析…" : "上传并分析"}</Button></form></CardContent></Card>
            <Card className="border-amber-100 bg-amber-50/60"><CardContent className="flex gap-3 p-4"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><p className="text-xs leading-5 text-amber-900">AI 结果仅用于辅助发现需核验条款，不构成法律意见。涉及签署、履行、争议或重大权益的事项，请咨询具备资质的法律专业人士。</p></CardContent></Card>
          </div>

          <div className="min-w-0 space-y-6">
            {contractsReadState === "error" && <Card className="border-rose-200 bg-rose-50"><CardContent className="p-4 text-sm text-rose-800">暂时无法读取当前企业的业务合同，请稍后重试。</CardContent></Card>}
            {selectedContractId && historyReadState === "error" && <Card className="border-rose-200 bg-rose-50"><CardContent className="p-4 text-sm text-rose-800">暂时无法读取该合同的分析历史，请稍后重试。</CardContent></Card>}
            <Card className="client-work-card"><CardHeader className="flex-row items-center justify-between space-y-0"><div><CardTitle className="text-lg">当前企业合同</CardTitle><CardDescription>选择合同以查看其分析历史。</CardDescription></div><Badge variant="outline" className="border-slate-200 bg-white">{contracts.length} 份</Badge></CardHeader><CardContent>{contractsQuery.isLoading ? <div className="h-28 animate-pulse rounded-xl bg-slate-100" /> : contracts.length === 0 ? <div className="client-empty rounded-xl border border-dashed px-5 py-12 text-center"><FileText className="mx-auto h-8 w-8 text-slate-400" /><p className="mt-3 font-medium">当前企业尚未上传业务合同</p><p className="mt-1 text-sm text-slate-500">上传后即可生成第一份初步风险分析。</p></div> : <div className="grid gap-3 md:grid-cols-2">{contracts.map(item => <button key={item.contract.id} className={`rounded-xl border p-4 text-left transition ${selectedContractId === item.contract.id ? "border-blue-300 bg-blue-50/60 shadow-sm" : "border-slate-200 bg-white hover:border-slate-300"}`} onClick={() => setSelectedContractId(item.contract.id)}><div className="flex items-start justify-between gap-2"><FileText className="h-5 w-5 shrink-0 text-blue-700" /><Badge variant="outline" className="border-slate-200 bg-white text-xs">{item.contract.status === "analyzed" ? "已分析" : item.contract.status === "analyzing" ? "分析中" : item.contract.status === "failed" ? "待重试" : "已上传"}</Badge></div><p className="mt-4 line-clamp-1 font-medium text-slate-900">{item.contract.title}</p><p className="mt-1 line-clamp-1 text-xs text-slate-500">{item.contract.counterparty || item.file.originalFileName}</p><p className="mt-3 text-xs text-slate-400">{formatTime(item.contract.updatedAt)}</p></button>)}</div>}</CardContent></Card>

            <Card className="client-work-card"><CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle className="flex items-center gap-2 text-lg"><History className="h-5 w-5 text-blue-700" />分析历史</CardTitle><CardDescription>每次重新分析都会保留一条历史记录。</CardDescription></div>{selectedContractId && <Button size="sm" variant="outline" className="gap-2" disabled={analyze.isPending} onClick={() => runAnalysis(selectedContractId)}><RefreshCw className={`h-3.5 w-3.5 ${analyze.isPending ? "animate-spin" : ""}`} />重新分析</Button>}</CardHeader><CardContent>{!selectedContractId ? <p className="client-empty rounded-xl px-4 py-8 text-center text-sm text-slate-500">请从上方选择一份合同。</p> : historyQuery.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> : !latestAnalysis || !result ? <p className="client-empty rounded-xl px-4 py-8 text-center text-sm text-slate-500">该合同尚无可展示的分析结果。</p> : <div className="space-y-6"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className={riskClass[result.riskLevel]}>{riskLabel[result.riskLevel]}</Badge><span className="text-xs text-slate-500">置信度 {Math.round(result.confidence * 100)}% · {formatTime(latestAnalysis.createdAt)}</span></div><div><h3 className="font-medium text-slate-900">初步摘要</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{result.summary || result.message}</p></div>{result.keyTerms.length > 0 && <div><h3 className="font-medium text-slate-900">已识别关键条款</h3><div className="mt-3 grid gap-3 sm:grid-cols-2">{result.keyTerms.map((term, index) => <div key={`${term.label}-${index}`} className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-medium text-slate-500">{term.label}</p><p className="mt-1 text-sm leading-5 text-slate-800">{term.value}</p></div>)}</div></div>}{result.riskPoints.length > 0 && <div><h3 className="font-medium text-slate-900">需要重点复核的风险点</h3><div className="mt-3 space-y-3">{result.riskPoints.map((point, index) => <div key={`${point.title}-${index}`} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /><p className="font-medium text-slate-900">{point.title}</p><Badge variant="outline" className={riskClass[point.riskLevel]}>{riskLabel[point.riskLevel]}</Badge></div>{point.clause && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">条款依据：{point.clause}</p>}<p className="mt-3 text-sm leading-6 text-slate-700">{point.concern}</p>{point.recommendation && <p className="mt-2 text-sm leading-6 text-blue-800">建议：{point.recommendation}</p>}</div>)}</div></div>}<Separator /><p className="text-xs leading-5 text-slate-500">{result.disclaimer}</p></div>}</CardContent></Card>
          </div>
        </div></>}
      </main>
    </div>
  );
}
