import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { startLogin } from "@/const";
import { isClientAccountRole } from "@/lib/accountRole";
import { clientWorkspaceTabs, type ClientWorkspaceTabId } from "@/lib/clientWorkspaceTabs";
import { trpc } from "@/lib/trpc";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileSearch,
  FileText,
  KeyRound,
  LogOut,
  LayoutPanelTop,
  UsersRound,
  Plus,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

const statusMeta = {
  active: { label: "已开通", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  pending: { label: "审核中", className: "border-amber-200 bg-amber-50 text-amber-700" },
  rejected: { label: "需补充资料", className: "border-rose-200 bg-rose-50 text-rose-700" },
} as const;

type LicenseFile = {
  id: string;
  originalFileName: string;
  mediaType: string;
  sizeBytes: number;
};

type LicenseOcrResult = {
  status: "recognized" | "manual_required";
  companyName: string;
  creditCode: string;
  legalPerson: string;
  confidence: "high" | "low";
  message: string;
};

function formatFileSize(sizeBytes: number) {
  return `${(sizeBytes / 1024 / 1024).toFixed(sizeBytes > 1024 * 1024 ? 1 : 2)} MB`;
}

function EnterpriseApplicationDialog({
  open,
  onOpenChange,
  onSubmitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitted: () => void;
}) {
  const [name, setName] = useState("");
  const [creditCode, setCreditCode] = useState("");
  const [legalPerson, setLegalPerson] = useState("");
  const [licenseFile, setLicenseFile] = useState<LicenseFile | null>(null);
  const [ocrResult, setOcrResult] = useState<LicenseOcrResult | null>(null);
  const [ocrConfirmed, setOcrConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitApplication = trpc.companies.submitApplication.useMutation();
  const recognizeLicense = trpc.companies.recognizeLicense.useMutation();

  const needsOcrConfirmation = licenseFile && ocrResult?.status === "recognized" && !ocrConfirmed;
  const isReady = name.trim().length >= 2 && /^[0-9A-Z]{18}$/.test(creditCode.trim().toUpperCase()) && !uploading && !recognizeLicense.isPending && !needsOcrConfirmation;

  useEffect(() => {
    if (!open) {
      setName("");
      setCreditCode("");
      setLegalPerson("");
      setLicenseFile(null);
      setOcrResult(null);
      setOcrConfirmed(false);
      setUploading(false);
      setSubmitting(false);
    }
  }, [open]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const acceptedTypes = ["image/jpeg", "image/png", "application/pdf"];
    if (!acceptedTypes.includes(file.type)) {
      toast.error("仅支持 JPG、PNG 或 PDF 格式的营业执照");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("营业执照文件不得超过 10 MB");
      return;
    }

    setUploading(true);
    try {
      const response = await fetch("/api/files/licenses", {
        method: "PUT",
        headers: {
          "Content-Type": file.type,
          "X-File-Name": encodeURIComponent(file.name),
        },
        body: file,
      });
      const result = (await response.json()) as { file?: LicenseFile; message?: string };
      if (!response.ok || !result.file) throw new Error(result.message || "营业执照上传失败");
      setLicenseFile(result.file);
      toast.success("营业执照已安全保存");
      setOcrResult(null);
      setOcrConfirmed(false);
      try {
        const recognized = await recognizeLicense.mutateAsync({ fileId: result.file.id });
        setOcrResult(recognized);
        if (recognized.companyName) setName(recognized.companyName);
        if (recognized.creditCode) setCreditCode(recognized.creditCode);
        if (recognized.legalPerson) setLegalPerson(recognized.legalPerson);
        if (recognized.status === "recognized") {
          toast.success("营业执照信息已识别，请核对后确认");
        } else {
          toast.message("营业执照已保存，请手工补全企业信息");
        }
      } catch {
        setOcrResult({ status: "manual_required", companyName: "", creditCode: "", legalPerson: "", confidence: "low", message: "营业执照识别暂时不可用，您仍可手工填写企业信息。" });
        toast.message("识别暂不可用，您可继续手工填写");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "营业执照上传失败，请稍后重试");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (needsOcrConfirmation) {
      toast.error("请先核对并确认营业执照识别结果");
      return;
    }
    if (!isReady) {
      toast.error("请正确填写企业名称和 18 位统一社会信用代码");
      return;
    }
    setSubmitting(true);
    try {
      await submitApplication.mutateAsync({
        name: name.trim(),
        creditCode: creditCode.trim().toUpperCase(),
        legalPerson: legalPerson.trim() || undefined,
        licenseFileId: licenseFile?.id,
      });
      toast.success("企业资料已提交，平台将尽快完成审核");
      onOpenChange(false);
      onSubmitted();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "企业申请提交失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Building2 className="h-5 w-5" />
          </div>
          <DialogTitle>登记企业主体</DialogTitle>
          <DialogDescription>提交后将进入人工审核。审核通过后即可使用企业驾驶舱与财税服务。</DialogDescription>
        </DialogHeader>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="company-name">企业名称 <span className="text-rose-600">*</span></Label>
              <Input id="company-name" value={name} onChange={event => setName(event.target.value)} placeholder="例如：企伴科技（上海）有限公司" maxLength={200} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="credit-code">统一社会信用代码 <span className="text-rose-600">*</span></Label>
              <Input id="credit-code" value={creditCode} onChange={event => setCreditCode(event.target.value.toUpperCase())} placeholder="18 位数字或大写字母" maxLength={18} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="legal-person">法定代表人 <span className="text-muted-foreground">（选填）</span></Label>
              <Input id="legal-person" value={legalPerson} onChange={event => setLegalPerson(event.target.value)} placeholder="请输入姓名" maxLength={50} />
            </div>
          </div>

          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg bg-white p-2 text-blue-700 shadow-sm"><UploadCloud className="h-4 w-4" /></div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">营业执照附件 <span className="font-normal text-slate-500">（建议上传）</span></p>
                <p className="mt-1 text-xs leading-5 text-slate-500">支持 JPG、PNG、PDF，单文件最大 10 MB。文件仅向您和审核人员开放。</p>
                {licenseFile ? (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border bg-white px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-blue-700" /><span className="truncate text-sm">{licenseFile.originalFileName}</span><span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(licenseFile.sizeBytes)}</span></div>
                    <button type="button" onClick={() => { setLicenseFile(null); setOcrResult(null); setOcrConfirmed(false); }} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="移除营业执照"><X className="h-4 w-4" /></button>
                  </div>
                ) : (
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-medium text-blue-700 shadow-sm ring-1 ring-inset ring-blue-100 transition-colors hover:bg-blue-50">
                    <UploadCloud className="h-4 w-4" />
                    {uploading ? "正在安全上传…" : "选择营业执照"}
                    <input type="file" className="sr-only" accept="image/jpeg,image/png,application/pdf" disabled={uploading} onChange={handleFileChange} />
                  </label>
                )}
                {licenseFile && recognizeLicense.isPending && <div className="mt-3 flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm text-blue-800"><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />正在识别营业执照信息…</div>}
                {licenseFile && ocrResult && !recognizeLicense.isPending && <div className={`mt-3 rounded-xl border px-3 py-3 ${ocrResult.status === "recognized" ? "border-emerald-100 bg-emerald-50/70" : "border-amber-100 bg-amber-50/70"}`}><div className="flex items-start gap-2"><CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${ocrResult.status === "recognized" ? "text-emerald-700" : "text-amber-700"}`} /><div><p className={`text-sm font-medium ${ocrResult.status === "recognized" ? "text-emerald-900" : "text-amber-900"}`}>{ocrResult.status === "recognized" ? `已完成识别${ocrResult.confidence === "high" ? "（高置信度）" : "（请仔细核对）"}` : "请手工补全企业信息"}</p><p className={`mt-1 text-xs leading-5 ${ocrResult.status === "recognized" ? "text-emerald-800" : "text-amber-800"}`}>{ocrResult.message}</p>{ocrResult.status === "recognized" && <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-emerald-900"><input type="checkbox" className="h-4 w-4 rounded border-emerald-300 accent-emerald-700" checked={ocrConfirmed} onChange={event => setOcrConfirmed(event.target.checked)} />我已核对企业名称、统一社会信用代码和法定代表人</label>}</div></div></div>}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>取消</Button>
            <Button type="submit" disabled={!isReady || submitting} className="gap-2 bg-blue-700 hover:bg-blue-800">
              {submitting ? "正在提交…" : "提交企业申请"}<ArrowRight className="h-4 w-4" />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordAccessDialog({
  open,
  onOpenChange,
  onAuthenticated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAuthenticated: () => Promise<unknown>;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const register = trpc.auth.registerWithPassword.useMutation();
  const login = trpc.auth.loginWithPassword.useMutation();
  const busy = register.isPending || login.isPending;

  useEffect(() => {
    if (!open) {
      setPassword("");
    }
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (mode === "register") {
        await register.mutateAsync({ email, displayName, password });
        toast.success("账号已创建，欢迎使用企伴");
      } else {
        await login.mutateAsync({ email, password });
        toast.success("登录成功");
      }
      await onAuthenticated();
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作未完成，请稍后重试");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><KeyRound className="h-5 w-5" /></div>
          <DialogTitle>{mode === "login" ? "账号密码登录" : "创建客户端账号"}</DialogTitle>
          <DialogDescription>{mode === "login" ? "使用已注册的邮箱和密码进入您的私有企业服务工作空间。" : "注册后可管理企业主体与财税服务进度，并使用合同风险分析和员工管理等客户端自助能力。"}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit}>
          {mode === "register" && <div className="space-y-2"><Label htmlFor="password-display-name">称呼</Label><Input id="password-display-name" value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="例如：张女士" maxLength={100} required /></div>}
          <div className="space-y-2"><Label htmlFor="password-email">注册邮箱</Label><Input id="password-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" maxLength={320} required /></div>
          <div className="space-y-2"><Label htmlFor="password-value">密码</Label><Input id="password-value" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === "register" ? "至少 10 位，包含字母和数字" : "请输入密码"} minLength={mode === "register" ? 10 : 1} maxLength={128} required /><p className="text-xs leading-5 text-slate-500">密码仅以安全哈希形式保存，企伴不会显示或存储明文密码。</p></div>
          <Button type="submit" disabled={busy} className="w-full bg-blue-700 hover:bg-blue-800">{busy ? "正在处理…" : mode === "login" ? "登录" : "创建账号并登录"}</Button>
        </form>
        <div className="flex items-center gap-3"><Separator className="flex-1" /><span className="text-xs text-slate-400">或</span><Separator className="flex-1" /></div>
        <Button variant="outline" className="w-full border-slate-200" onClick={() => startLogin()}>使用统一登录</Button>
        <p className="text-center text-sm text-slate-600">{mode === "login" ? "还没有账号？" : "已经注册？"} <button type="button" className="font-medium text-blue-700 hover:text-blue-800" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "创建账号" : "返回登录"}</button></p>
      </DialogContent>
    </Dialog>
  );
}

export default function Home() {
  const { user, loading, isAuthenticated, logout, refresh } = useAuth();
  const [, navigate] = useLocation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const isClientAccount = isClientAccountRole(user?.role);
  const managementPath = user?.role === "agency_operator" ? "/admin/services" : "/admin";
  const companiesQuery = trpc.companies.listMine.useQuery(undefined, { enabled: isAuthenticated && isClientAccount });
  const companies = useMemo(() => companiesQuery.data ?? [], [companiesQuery.data]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<ClientWorkspaceTabId>("overview");
  const activeCompanies = useMemo(() => companies.filter(company => company.status === "active"), [companies]);

  useEffect(() => {
    if (!selectedCompanyId && activeCompanies[0]) setSelectedCompanyId(activeCompanies[0].id);
    if (selectedCompanyId && !activeCompanies.some(company => company.id === selectedCompanyId)) setSelectedCompanyId(activeCompanies[0]?.id ?? null);
  }, [activeCompanies, selectedCompanyId]);

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-[#f7f9fc]"><div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>;
  }

  if (!isAuthenticated) {
    return (
      <div className="client-shell overflow-hidden">
        <header className="client-topbar"><div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-8">
          <Brand />
          <div className="flex items-center gap-2"><Button variant="ghost" className="text-slate-600" onClick={() => navigate("/backoffice/login")}>后台管理登录</Button><Button variant="outline" className="border-slate-200 bg-white" onClick={() => setPasswordDialogOpen(true)}>客户登录 / 注册</Button></div>
        </div></header>
        <main className="mx-auto grid max-w-7xl gap-12 px-6 pb-16 pt-12 lg:grid-cols-[1.1fr_.9fr] lg:px-8 lg:pb-24 lg:pt-20">
          <section className="relative z-10 max-w-2xl">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 shadow-sm"><Sparkles className="h-3.5 w-3.5" />企业财税服务协作平台</div>
            <h1 className="max-w-xl text-5xl font-semibold tracking-[-0.055em] text-slate-950 sm:text-6xl">让每一次经营，<br /><span className="text-blue-700">都有清晰的财税答案。</span></h1>
            <p className="mt-7 max-w-lg text-lg leading-8 text-slate-600">企伴将企业资料、财税服务协同、合同风险分析与员工管理汇集到安全、清晰的工作空间，让企业与服务团队更高效地协同。</p>
            <div className="mt-9 flex flex-wrap gap-3"><Button size="lg" className="gap-2 bg-blue-700 px-5 hover:bg-blue-800" onClick={() => setPasswordDialogOpen(true)}>立即登录 <ArrowRight className="h-4 w-4" /></Button><div className="flex items-center gap-2 px-2 text-sm text-slate-500"><ShieldCheck className="h-4 w-4 text-emerald-600" />资料仅向授权人员开放</div></div>
          </section>
          <section className="relative rounded-[2rem] border border-white bg-white p-5 shadow-[0_24px_70px_-30px_rgba(15,23,42,.32)] sm:p-7">
            <div className="absolute -right-16 -top-20 -z-10 h-64 w-64 rounded-full bg-blue-200/50 blur-3xl" /><div className="absolute -bottom-20 -left-20 -z-10 h-56 w-56 rounded-full bg-emerald-100/70 blur-3xl" />
            <div className="flex items-center justify-between"><div><p className="text-sm font-medium text-slate-500">企伴服务流程</p><h2 className="mt-1 text-xl font-semibold">企业开通，一目了然</h2></div><div className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><Building2 className="h-5 w-5" /></div></div>
            <div className="mt-8 space-y-5">{[["01", "管理企业主体", "登记企业资料、查看审核进度与服务状态"], ["02", "协同财税服务", "持续查看申报记录、财税建议与服务动态"], ["03", "开展企业自助", "独立使用业务合同风险分析和员工档案管理"]].map(([index, title, description]) => <div key={index} className="flex gap-4"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">{index}</div><div><p className="font-medium text-slate-900">{title}</p><p className="mt-1 text-sm leading-5 text-slate-500">{description}</p></div></div>)}</div>
          </section>
        </main>
        <PasswordAccessDialog open={passwordDialogOpen} onOpenChange={setPasswordDialogOpen} onAuthenticated={refresh} />
      </div>
    );
  }

  return (
    <div className="client-shell">
      <header className="client-topbar"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 lg:px-8"><Brand /><div className="flex items-center gap-3">{user?.role === "client" && <><Button size="sm" variant="outline" className="gap-2 border-slate-200 bg-white" onClick={() => navigate("/contracts")}><FileSearch className="h-4 w-4" /><span className="hidden md:inline">合同分析</span></Button><Button size="sm" variant="outline" className="gap-2 border-slate-200 bg-white" onClick={() => navigate("/employees")}><UsersRound className="h-4 w-4" /><span className="hidden lg:inline">员工管理</span></Button></>}{user?.role === "super_admin" && <Button size="sm" variant="outline" className="gap-2 border-slate-200 bg-white" onClick={() => navigate("/admin")}><LayoutPanelTop className="h-4 w-4" /><span className="hidden sm:inline">平台管理中心</span></Button>}{user?.role === "agency_operator" && <Button size="sm" variant="outline" className="gap-2 border-slate-200 bg-white" onClick={() => navigate("/admin/services")}><LayoutPanelTop className="h-4 w-4" /><span className="hidden sm:inline">机构工作台</span></Button>}<div className="hidden text-right sm:block"><p className="text-sm font-medium">{user?.name || "企伴用户"}</p><p className="text-xs text-slate-500">{user?.role === "super_admin" ? "平台超级管理员" : user?.role === "agency_operator" ? "代理记账机构账号" : "企业客户账号"}</p></div><Button size="sm" variant="ghost" className="gap-2 text-slate-600" onClick={logout}><LogOut className="h-4 w-4" /><span className="hidden sm:inline">退出</span></Button></div></div></header>
      <main className="client-main">
        {isClientAccount && <div className="mb-4 flex justify-end"><Button variant="outline" className="border-blue-200 bg-white text-blue-800 hover:bg-blue-50" onClick={() => navigate("/workspace")}>我的企业工作台</Button></div>}
        <section className="client-hero flex flex-col gap-5 rounded-[1.75rem] px-6 py-8 text-white sm:flex-row sm:items-end sm:justify-between sm:px-9">
          <div><p className="text-sm font-medium text-blue-200">企业服务中心</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">你好，{user?.name || "企伴用户"}</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">在这里登记企业主体、查看审核状态，并在开通后获取对应企业的财税服务信息。</p></div><Button className="gap-2 bg-white text-slate-950 hover:bg-blue-50" onClick={() => isClientAccount ? setDialogOpen(true) : navigate(managementPath)}>{isClientAccount ? <><Plus className="h-4 w-4" />添加新企业</> : <><LayoutPanelTop className="h-4 w-4" />前往管理后台</>}</Button>
        </section>
        {isClientAccount ? <section className="mt-10"><div className="mb-5 flex items-end justify-between"><div><p className="text-sm font-medium text-blue-700">我的企业</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">企业开通进度</h2></div>{companies.length > 0 && <p className="text-sm text-slate-500">共 {companies.length} 家企业</p>}</div>
          {companiesQuery.isLoading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(item => <div key={item} className="h-52 animate-pulse rounded-2xl bg-white" />)}</div> : companiesQuery.isError ? <Card className="border-rose-100 bg-rose-50/50"><CardContent className="flex flex-col items-start gap-3 p-6"><p className="font-medium text-rose-900">暂时无法读取企业档案</p><p className="text-sm text-rose-700">请稍后重试；若问题持续，请联系平台服务人员。</p><Button variant="outline" onClick={() => companiesQuery.refetch()}>重新加载</Button></CardContent></Card> : companies.length === 0 ? <EmptyCompanies onAdd={() => setDialogOpen(true)} /> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{companies.map(company => { const meta = statusMeta[company.status]; return <Card key={company.id} className="client-enterprise-card transition-all"><CardHeader className="pb-3"><div className="flex items-start justify-between gap-3"><div className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><Building2 className="h-5 w-5" /></div><Badge variant="outline" className={meta.className}>{meta.label}</Badge></div><CardTitle className="mt-3 line-clamp-1 text-lg">{company.name}</CardTitle><CardDescription className="font-mono text-xs">{company.creditCode}</CardDescription></CardHeader><CardContent><Separator className="mb-4" /><p className="text-sm text-slate-600">{company.status === "active" ? "服务已开通，可进入驾驶舱查看财税服务信息。" : company.status === "rejected" ? company.rejectReason || "资料需要补充，请联系服务人员了解处理方式。" : "资料已提交，平台正在进行人工审核。"}</p>{company.status === "active" && <Button variant="outline" className="mt-4 w-full gap-2" onClick={() => navigate(`/companies/${company.id}`)}>进入企业驾驶舱 <ArrowRight className="h-4 w-4" /></Button>}</CardContent></Card> })}</div>}
        </section> : <BackofficeAccountNotice role={user?.role} onOpenManagement={() => navigate(managementPath)} />}
      </main>
      <EnterpriseApplicationDialog open={dialogOpen} onOpenChange={setDialogOpen} onSubmitted={() => companiesQuery.refetch()} />
    </div>
  );
}

function Brand() {
  return <div className="flex items-center gap-2.5"><div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-700 text-white shadow-[0_8px_18px_-8px_rgba(29,78,216,.9)]"><Building2 className="h-5 w-5" /></div><span className="text-lg font-semibold tracking-tight">企伴</span></div>;
}

function BackofficeAccountNotice({ role, onOpenManagement }: { role: string | null | undefined; onOpenManagement: () => void }) {
  const accountLabel = role === "super_admin" ? "平台超级管理员" : "代理记账机构账号";
  return <Card className="mt-10 border-blue-100 bg-blue-50/50"><CardHeader><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-blue-700 shadow-sm"><ShieldCheck className="h-5 w-5" /></div><CardTitle className="mt-4">当前为{accountLabel}</CardTitle><CardDescription className="max-w-2xl leading-6">前台企业档案仅供客户账号管理，系统已阻止后台账号调用客户企业列表，避免跨端数据混用。请进入对应的后台工作台；如需管理企业客户资料，请使用独立的客户账号登录。</CardDescription></CardHeader><CardContent><Button className="gap-2 bg-blue-700 hover:bg-blue-800" onClick={onOpenManagement}><LayoutPanelTop className="h-4 w-4" />进入管理后台</Button></CardContent></Card>;
}

function EmptyCompanies({ onAdd }: { onAdd: () => void }) {
  return <Card className="border-dashed border-slate-300 bg-white"><CardContent className="flex flex-col items-center px-6 py-14 text-center"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Building2 className="h-6 w-6" /></div><h3 className="mt-5 text-lg font-semibold">还没有登记企业</h3><p className="mt-2 max-w-md text-sm leading-6 text-slate-500">添加第一家企业后，平台将进行人工审核；审核通过后即可查看相应的财税服务信息。</p><Button className="mt-6 gap-2 bg-blue-700 hover:bg-blue-800" onClick={onAdd}><Plus className="h-4 w-4" />添加新企业</Button></CardContent></Card>;
}
