import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { resolveSelfServiceReadState } from "@/lib/selfServiceReadState";
import { AlertTriangle, ArrowLeft, Building2, FileText, History, Pencil, Plus, RefreshCw, ShieldAlert, Trash2, UploadCloud, UsersRound } from "lucide-react";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

type UploadedEmployeeContract = { id: string; originalFileName: string; mediaType: string; sizeBytes: number; url: string };
type EmployeeContractResult = {
  summary: string;
  compensation: { contractPay: string; compensationNotes: string; indicativeMarketRange: string; marketBasis: string };
  term: { contractPeriod: string; probationPeriod: string; renewalOrTermination: string };
  findings: Array<{ title: string; priority: "high" | "medium" | "low"; content: string }>;
  disclaimer: string;
  confidence: number;
  message: string;
};

type ProfileForm = { name: string; jobTitle: string; department: string; city: string; experienceYears: string; employmentType: "full_time" | "part_time" | "contractor" | "intern" | "other"; joinedOn: string; notes: string };
const blankProfile: ProfileForm = { name: "", jobTitle: "", department: "", city: "", experienceYears: "", employmentType: "full_time", joinedOn: "", notes: "" };
const employmentLabel = { full_time: "全职", part_time: "兼职", contractor: "劳务/外包", intern: "实习", other: "其他" } as const;
const priorityClass = { high: "border-rose-200 bg-rose-50 text-rose-700", medium: "border-amber-200 bg-amber-50 text-amber-700", low: "border-emerald-200 bg-emerald-50 text-emerald-700" } as const;
const priorityLabel = { high: "重点", medium: "提示", low: "参考" } as const;

function parseAnalysis(payload: string): EmployeeContractResult | null {
  try {
    const parsed = JSON.parse(payload) as Partial<EmployeeContractResult>;
    if (!parsed.compensation || !parsed.term) return null;
    return {
      summary: parsed.summary || "",
      compensation: parsed.compensation as EmployeeContractResult["compensation"],
      term: parsed.term as EmployeeContractResult["term"],
      findings: Array.isArray(parsed.findings) ? parsed.findings as EmployeeContractResult["findings"] : [],
      disclaimer: parsed.disclaimer || "AI 初步分析，仅供参考，不构成专业意见。",
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0,
      message: parsed.message || "AI 初步分析已生成。",
    };
  } catch {
    return null;
  }
}

function toForm(employee: { name: string; jobTitle: string; department: string | null; city: string | null; experienceYears: number | null; employmentType: ProfileForm["employmentType"]; joinedOn: string | null; notes: string | null }): ProfileForm {
  return { name: employee.name, jobTitle: employee.jobTitle, department: employee.department || "", city: employee.city || "", experienceYears: employee.experienceYears === null ? "" : String(employee.experienceYears), employmentType: employee.employmentType, joinedOn: employee.joinedOn || "", notes: employee.notes || "" };
}

function formatTime(value: Date | string) {
  return new Date(value).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
}

export default function EmployeeManagementPage() {
  const { user, isAuthenticated, loading } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const companiesQuery = trpc.companies.listMine.useQuery(undefined, { enabled: isAuthenticated && user?.role === "client" });
  const [companyId, setCompanyId] = useState<number | null>(null);
  const activeCompanies = useMemo(() => (companiesQuery.data ?? []).filter(company => company.status === "active"), [companiesQuery.data]);
  const employeesQuery = trpc.employees.list.useQuery({ companyId: companyId ?? 0 }, { enabled: isAuthenticated && user?.role === "client" && Boolean(companyId) });
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [editingEmployeeId, setEditingEmployeeId] = useState<number | null>(null);
  const [profile, setProfile] = useState<ProfileForm>(blankProfile);
  const [contractFile, setContractFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const employeeContractInput = useMemo(() => ({ companyId: companyId ?? 0, employeeId: selectedEmployeeId ?? undefined }), [companyId, selectedEmployeeId]);
  const contractsQuery = trpc.employees.listContracts.useQuery(employeeContractInput, { enabled: isAuthenticated && Boolean(companyId) });
  const [selectedEmployeeContractId, setSelectedEmployeeContractId] = useState<number | null>(null);
  const historyInput = useMemo(() => ({ companyId: companyId ?? 0, employeeContractId: selectedEmployeeContractId ?? 0 }), [companyId, selectedEmployeeContractId]);
  const historyQuery = trpc.employees.listContractHistory.useQuery(historyInput, { enabled: Boolean(selectedEmployeeContractId) && Boolean(companyId) && isAuthenticated });
  const createEmployee = trpc.employees.create.useMutation();
  const updateEmployee = trpc.employees.update.useMutation();
  const deleteEmployee = trpc.employees.delete.useMutation();
  const registerContract = trpc.employees.registerContract.useMutation();
  const analyzeContract = trpc.employees.analyzeContract.useMutation();
  const employees = employeesQuery.data ?? [];
  const contracts = contractsQuery.data ?? [];
  const latestAnalysis = historyQuery.data?.[0]?.analysis;
  const analysis = latestAnalysis ? parseAnalysis(latestAnalysis.analysisPayload) : null;
  const employeesReadState = resolveSelfServiceReadState({ isLoading: employeesQuery.isLoading, isError: employeesQuery.isError || (!employeesQuery.isLoading && employeesQuery.data === undefined), itemCount: employees.length });
  const contractsReadState = resolveSelfServiceReadState({ isLoading: contractsQuery.isLoading, isError: contractsQuery.isError || (!contractsQuery.isLoading && contractsQuery.data === undefined), itemCount: contracts.length });
  const historyReadState = resolveSelfServiceReadState({ isLoading: historyQuery.isLoading, isError: historyQuery.isError || (Boolean(selectedEmployeeContractId) && !historyQuery.isLoading && historyQuery.data === undefined), itemCount: historyQuery.data?.length ?? 0 });

  useEffect(() => {
    if (!companyId && activeCompanies[0]) setCompanyId(activeCompanies[0].id);
  }, [activeCompanies, companyId]);

  useEffect(() => {
    setSelectedEmployeeId(null);
    setSelectedEmployeeContractId(null);
    setEditingEmployeeId(null);
    setProfile(blankProfile);
  }, [companyId]);

  useEffect(() => {
    if (!selectedEmployeeId && employees[0]) setSelectedEmployeeId(employees[0].id);
  }, [employees, selectedEmployeeId]);

  useEffect(() => {
    if (contracts[0] && !contracts.some(item => item.contract.id === selectedEmployeeContractId)) setSelectedEmployeeContractId(contracts[0].contract.id);
    if (contracts.length === 0) setSelectedEmployeeContractId(null);
  }, [contracts, selectedEmployeeContractId]);

  function updateProfile<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setProfile(current => ({ ...current, [key]: value }));
  }

  function selectEmployee(employee: (typeof employees)[number]) {
    setSelectedEmployeeId(employee.id);
    setEditingEmployeeId(employee.id);
    setProfile(toForm(employee));
  }

  function startNewEmployee() {
    setEditingEmployeeId(null);
    setProfile(blankProfile);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyId) {
      toast.error("请先选择已认证通过的企业");
      return;
    }
    const experienceYears = profile.experienceYears === "" ? undefined : Number(profile.experienceYears);
    if (experienceYears !== undefined && (!Number.isInteger(experienceYears) || experienceYears < 0 || experienceYears > 80)) {
      toast.error("工作年限须为 0 至 80 的整数");
      return;
    }
    const input = { name: profile.name, jobTitle: profile.jobTitle, department: profile.department || undefined, city: profile.city || undefined, experienceYears, employmentType: profile.employmentType, joinedOn: profile.joinedOn || undefined, notes: profile.notes || undefined };
    try {
      if (editingEmployeeId) {
        await updateEmployee.mutateAsync({ companyId, employeeId: editingEmployeeId, ...input });
        toast.success("员工档案已更新");
      } else {
        const id = await createEmployee.mutateAsync({ companyId, ...input });
        setSelectedEmployeeId(id);
        setEditingEmployeeId(id);
        toast.success("员工档案已创建");
      }
      await utils.employees.list.invalidate({ companyId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "员工档案保存失败");
    }
  }

  async function removeEmployee(employeeId: number) {
    if (!companyId) return;
    if (!window.confirm("确定删除这名员工的档案吗？已有合同和分析记录的员工无法直接删除。")) return;
    try {
      await deleteEmployee.mutateAsync({ companyId, employeeId });
      if (selectedEmployeeId === employeeId) setSelectedEmployeeId(null);
      if (editingEmployeeId === employeeId) startNewEmployee();
      await utils.employees.list.invalidate({ companyId });
      toast.success("员工档案已删除");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "员工档案删除失败");
    }
  }

  async function runAnalysis(employeeContractId: number) {
    if (!companyId) return;
    try {
      const result = await analyzeContract.mutateAsync({ companyId, employeeContractId });
      await Promise.all([utils.employees.listContracts.invalidate({ companyId, employeeId: selectedEmployeeId ?? undefined }), utils.employees.listContractHistory.invalidate({ companyId, employeeContractId })]);
      toast.success(result.status === "completed" ? "员工合同初步分析已生成" : "员工合同已保存，建议人工核验");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "员工合同分析未完成，请稍后重试");
    }
  }

  async function uploadEmployeeContract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyId) {
      toast.error("请先选择已认证通过的企业");
      return;
    }
    if (!selectedEmployeeId) {
      toast.error("请先创建或选择员工档案");
      return;
    }
    if (!contractFile) {
      toast.error("请先选择员工合同文件");
      return;
    }
    if (contractFile.size > 10 * 1024 * 1024 || !["image/jpeg", "image/png", "application/pdf"].includes(contractFile.type)) {
      toast.error("员工合同仅支持 JPG、PNG、PDF，且单文件不超过 10 MB");
      return;
    }
    setUploading(true);
    try {
      const response = await fetch("/api/files/employee-contracts", { method: "PUT", headers: { "Content-Type": contractFile.type, "X-File-Name": encodeURIComponent(contractFile.name), "X-Company-Id": String(companyId) }, body: contractFile });
      const body = await response.json() as { file?: UploadedEmployeeContract; message?: string };
      if (!response.ok || !body.file) throw new Error(body.message || "员工合同上传失败");
      const employeeContractId = await registerContract.mutateAsync({ companyId, employeeId: selectedEmployeeId, fileId: body.file.id });
      setContractFile(null);
      setSelectedEmployeeContractId(employeeContractId);
      await utils.employees.listContracts.invalidate({ companyId, employeeId: selectedEmployeeId });
      toast.success("员工合同已安全保存，正在进行初步分析");
      await runAnalysis(employeeContractId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "员工合同上传失败");
    } finally {
      setUploading(false);
    }
  }

  function chooseContractFile(event: ChangeEvent<HTMLInputElement>) {
    setContractFile(event.target.files?.[0] || null);
    event.target.value = "";
  }

  if (loading) return <div className="grid min-h-screen place-items-center bg-[#f7f9fc]"><div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>;
  if (!isAuthenticated || user?.role !== "client") return <main className="grid min-h-screen place-items-center bg-[#f7f9fc] p-6"><Card className="max-w-md"><CardHeader><CardTitle>需要客户账号登录</CardTitle><CardDescription>员工档案和劳动合同仅可在客户企业工作台中访问，后台账号不可查看。</CardDescription></CardHeader><CardContent><Button onClick={() => navigate("/")}>返回客户登录页</Button></CardContent></Card></main>;

  return (
    <div className="client-shell">
      <header className="client-topbar"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 lg:px-8"><button className="flex items-center gap-2.5" onClick={() => navigate("/")}><div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-700 text-white"><Building2 className="h-5 w-5" /></div><span className="text-lg font-semibold tracking-tight">企伴</span></button><Button variant="ghost" className="gap-2" onClick={() => navigate("/")}><ArrowLeft className="h-4 w-4" />返回服务中心</Button></div></header>
      <main className="client-main">
        <section className="client-hero rounded-[1.75rem] px-7 py-8 text-white"><div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-sm font-medium text-blue-200">客户自主服务</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">员工管理与合同分析</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">维护员工档案和对应合同，提取薪酬待遇与合同周期信息，并获得非实时、仅供参考的岗位薪资判断。</p></div><div className="rounded-2xl bg-white/10 p-3 text-blue-100"><UsersRound className="h-7 w-7" /></div></div></section>

        <Card className="client-context-bar mt-8"><CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center"><Label htmlFor="employee-company" className="shrink-0">当前企业</Label><select id="employee-company" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm sm:max-w-xl" value={companyId ?? ""} onChange={event => setCompanyId(Number(event.target.value))} disabled={activeCompanies.length === 0}><option value="">{activeCompanies.length ? "选择已认证企业" : "暂无已认证企业"}</option>{activeCompanies.map(company => <option key={company.id} value={company.id}>{company.name} · {company.creditCode}</option>)}</select><Badge variant="outline" className="w-fit border-emerald-200 bg-emerald-50 text-emerald-700">数据仅归属当前企业</Badge></CardContent></Card>
        {activeCompanies.length === 0 && <Card className="mt-5 border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-900">请先在企业服务中心完成至少一间企业认证，才能创建员工档案或上传员工合同。</CardContent></Card>}
        {(employeesReadState === "error" || contractsReadState === "error" || historyReadState === "error") && <Card className="mt-5 border-rose-200 bg-rose-50"><CardContent className="p-4 text-sm text-rose-800">暂时无法读取当前企业的员工档案、合同或分析历史，请稍后重试。</CardContent></Card>}
        <div className="mt-6 grid gap-6 xl:grid-cols-[330px_400px_minmax(0,1fr)]">
          <Card className="client-work-card h-fit"><CardHeader className="flex-row items-center justify-between space-y-0"><div><CardTitle className="text-lg">当前企业员工档案</CardTitle><CardDescription>{employees.length} 名员工</CardDescription></div><Button size="icon" variant="outline" aria-label="新增员工" onClick={startNewEmployee} disabled={!companyId}><Plus className="h-4 w-4" /></Button></CardHeader><CardContent>{employeesQuery.isLoading ? <div className="h-32 animate-pulse rounded-xl bg-slate-100" /> : employees.length === 0 ? <div className="client-empty rounded-xl border border-dashed px-4 py-10 text-center text-sm text-slate-500">创建第一名员工后，可上传对应员工合同。</div> : <div className="space-y-2">{employees.map(employee => <div key={employee.id} className={`rounded-xl border p-3 ${selectedEmployeeId === employee.id ? "border-blue-300 bg-blue-50/60" : "border-slate-200 bg-white"}`}><button className="w-full text-left" onClick={() => selectEmployee(employee)}><div className="flex items-start justify-between gap-2"><p className="font-medium text-slate-900">{employee.name}</p><Badge variant="outline" className="border-slate-200 bg-white text-xs">{employmentLabel[employee.employmentType]}</Badge></div><p className="mt-1 text-sm text-slate-600">{employee.jobTitle}</p><p className="mt-1 text-xs text-slate-400">{employee.department || employee.city || "未补充部门/城市"}</p></button><div className="mt-3 flex gap-2"><Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => selectEmployee(employee)}><Pencil className="mr-1 h-3 w-3" />编辑</Button><Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => removeEmployee(employee.id)}><Trash2 className="mr-1 h-3 w-3" />删除</Button></div></div>)}</div>}</CardContent></Card>

          <div className="space-y-6"><Card className="client-work-card"><CardHeader><CardTitle className="text-lg">{editingEmployeeId ? "编辑员工" : "新增员工"}</CardTitle><CardDescription>城市和工作年限有助于 AI 给出更贴近岗位背景的非实时参考。</CardDescription></CardHeader><CardContent><form className="space-y-3" onSubmit={saveProfile}><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="employee-name">姓名</Label><Input id="employee-name" value={profile.name} onChange={event => updateProfile("name", event.target.value)} maxLength={80} required /></div><div className="space-y-1.5"><Label htmlFor="employee-title">岗位</Label><Input id="employee-title" value={profile.jobTitle} onChange={event => updateProfile("jobTitle", event.target.value)} maxLength={100} required /></div><div className="space-y-1.5"><Label htmlFor="employee-department">部门</Label><Input id="employee-department" value={profile.department} onChange={event => updateProfile("department", event.target.value)} maxLength={100} /></div><div className="space-y-1.5"><Label htmlFor="employee-city">城市</Label><Input id="employee-city" value={profile.city} onChange={event => updateProfile("city", event.target.value)} maxLength={100} placeholder="例如：上海" /></div><div className="space-y-1.5"><Label htmlFor="employee-years">工作年限</Label><Input id="employee-years" type="number" min="0" max="80" value={profile.experienceYears} onChange={event => updateProfile("experienceYears", event.target.value)} /></div><div className="space-y-1.5"><Label>用工类型</Label><Select value={profile.employmentType} onValueChange={value => updateProfile("employmentType", value as ProfileForm["employmentType"])}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="full_time">全职</SelectItem><SelectItem value="part_time">兼职</SelectItem><SelectItem value="contractor">劳务/外包</SelectItem><SelectItem value="intern">实习</SelectItem><SelectItem value="other">其他</SelectItem></SelectContent></Select></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="employee-date">入职日期</Label><Input id="employee-date" type="date" value={profile.joinedOn} onChange={event => updateProfile("joinedOn", event.target.value)} /></div></div><div className="space-y-1.5"><Label htmlFor="employee-notes">备注</Label><Textarea id="employee-notes" value={profile.notes} onChange={event => updateProfile("notes", event.target.value)} maxLength={2000} placeholder="仅记录与合同分析相关的信息，避免输入不必要的敏感个人信息。" /></div><Button type="submit" className="w-full bg-blue-700 hover:bg-blue-800" disabled={createEmployee.isPending || updateEmployee.isPending}>{createEmployee.isPending || updateEmployee.isPending ? "正在保存…" : editingEmployeeId ? "保存员工档案" : "创建员工档案"}</Button></form></CardContent></Card>
            <Card className="border-amber-100 bg-amber-50/60"><CardContent className="flex gap-3 p-4"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><p className="text-xs leading-5 text-amber-900">请避免录入身份证号、银行卡号等与合同分析无关的敏感个人信息。AI 薪酬参考并非实时招聘数据或专业人力资源意见。</p></CardContent></Card></div>

          <div className="min-w-0 space-y-6"><Card className="border-slate-200"><CardHeader><CardTitle className="text-lg">员工合同</CardTitle><CardDescription>{selectedEmployeeId ? "上传当前选中员工的劳动合同；文件仅向当前账号开放。" : "请先从左侧选择或创建员工。"}</CardDescription></CardHeader><CardContent><form className="flex flex-col gap-3 sm:flex-row sm:items-center" onSubmit={uploadEmployeeContract}><label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 hover:border-blue-300 hover:bg-blue-50/50"><UploadCloud className="h-5 w-5 shrink-0 text-blue-700" /><span className="min-w-0 truncate text-sm text-slate-700">{contractFile ? contractFile.name : "选择 JPG、PNG 或 PDF 合同"}</span><input className="sr-only" type="file" accept="image/jpeg,image/png,application/pdf" onChange={chooseContractFile} /></label><Button type="submit" className="bg-blue-700 hover:bg-blue-800" disabled={!selectedEmployeeId || uploading || registerContract.isPending || analyzeContract.isPending}>{uploading || registerContract.isPending ? "保存中…" : analyzeContract.isPending ? "分析中…" : "上传并分析"}</Button></form>{contracts.length > 0 && <div className="mt-5 grid gap-2">{contracts.map(item => <button key={item.contract.id} className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left ${selectedEmployeeContractId === item.contract.id ? "border-blue-300 bg-blue-50/60" : "border-slate-200 bg-white"}`} onClick={() => setSelectedEmployeeContractId(item.contract.id)}><div className="min-w-0"><p className="truncate text-sm font-medium">{item.file.originalFileName}</p><p className="mt-1 text-xs text-slate-500">{formatTime(item.contract.updatedAt)}</p></div><Badge variant="outline" className="shrink-0 border-slate-200 bg-white text-xs">{item.contract.status === "analyzed" ? "已分析" : item.contract.status === "failed" ? "待重试" : item.contract.status === "analyzing" ? "分析中" : "已上传"}</Badge></button>)}</div>}</CardContent></Card>
            <Card className="border-slate-200"><CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle className="flex items-center gap-2 text-lg"><History className="h-5 w-5 text-blue-700" />合同分析历史</CardTitle><CardDescription>每次重新分析都会保留一条记录。</CardDescription></div>{selectedEmployeeContractId && <Button size="sm" variant="outline" className="gap-2" disabled={analyzeContract.isPending} onClick={() => runAnalysis(selectedEmployeeContractId)}><RefreshCw className={`h-3.5 w-3.5 ${analyzeContract.isPending ? "animate-spin" : ""}`}/>重新分析</Button>}</CardHeader><CardContent>{!selectedEmployeeContractId ? <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">选择一份员工合同后查看分析。</p> : historyQuery.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> : !latestAnalysis || !analysis ? <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">该员工合同尚无可展示的分析结果。</p> : <div className="space-y-6"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-600">置信度 {Math.round(analysis.confidence * 100)}%</Badge><span className="text-xs text-slate-500">{formatTime(latestAnalysis.createdAt)}</span></div><div><h3 className="font-medium text-slate-900">初步摘要</h3><p className="mt-2 text-sm leading-6 text-slate-600">{analysis.summary || analysis.message}</p></div><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-medium text-slate-500">合同约定薪酬</p><p className="mt-2 text-sm leading-6 text-slate-800">{analysis.compensation.contractPay || "未可靠识别"}</p><p className="mt-2 text-xs leading-5 text-slate-600">{analysis.compensation.compensationNotes}</p></div><div className="rounded-xl bg-blue-50/60 p-4"><p className="text-xs font-medium text-blue-700">岗位薪资参考</p><p className="mt-2 text-sm leading-6 text-slate-800">{analysis.compensation.indicativeMarketRange || "信息不足，无法估算"}</p><p className="mt-2 text-xs leading-5 text-slate-600">{analysis.compensation.marketBasis}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-medium text-slate-500">合同周期</p><p className="mt-2 text-sm leading-6 text-slate-800">{analysis.term.contractPeriod || "未可靠识别"}</p><p className="mt-2 text-xs leading-5 text-slate-600">试用期：{analysis.term.probationPeriod || "未可靠识别"}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-medium text-slate-500">续签与解除</p><p className="mt-2 text-sm leading-6 text-slate-800">{analysis.term.renewalOrTermination || "未可靠识别"}</p></div></div>{analysis.findings.length > 0 && <div><h3 className="font-medium text-slate-900">需要复核的提示</h3><div className="mt-3 space-y-3">{analysis.findings.map((finding, index) => <div key={`${finding.title}-${index}`} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /><p className="font-medium text-slate-900">{finding.title}</p><Badge variant="outline" className={priorityClass[finding.priority]}>{priorityLabel[finding.priority]}</Badge></div><p className="mt-3 text-sm leading-6 text-slate-700">{finding.content}</p></div>)}</div></div>}<Separator /><p className="text-xs leading-5 text-slate-500">{analysis.disclaimer}</p></div>}</CardContent></Card>
          </div>
        </div>
      </main>
    </div>
  );
}
