import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Building2, FileBarChart2, FileUp, Lightbulb, Send, ShieldAlert, Sparkles } from "lucide-react";
import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

const currentPeriod = new Date().toISOString().slice(0, 7);
const documentLabels = { vat_return: "增值税申报表", income_tax_return: "所得税申报表", financial_statement: "财务报表", other: "其他申报材料" } as const;
type DocumentType = keyof typeof documentLabels;

export default function AdminServicePage() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const profileQuery = trpc.agency.getProfile.useQuery(undefined, { enabled: isAuthenticated && user?.role === "agency_operator" });
  const entrustedQuery = trpc.agency.listEntrustedCompanies.useQuery(undefined, { enabled: isAuthenticated && user?.role === "agency_operator" && Boolean(profileQuery.data) });
  const declarationsQuery = trpc.declarations.listForAgency.useQuery(undefined, { enabled: isAuthenticated && user?.role === "agency_operator" && Boolean(profileQuery.data) });
  const saveProfile = trpc.agency.saveProfile.useMutation();
  const registerDeclaration = trpc.declarations.registerUploadedFile.useMutation();
  const analyzeDeclaration = trpc.declarations.analyze.useMutation();
  const createDraft = trpc.financialAdvices.createDraft.useMutation();
  const publishAdvice = trpc.financialAdvices.publish.useMutation();
  const [profile, setProfile] = useState({ name: "", contactName: "", contactPhone: "" });
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | undefined>();
  const [uploadForm, setUploadForm] = useState({ period: currentPeriod, documentType: "vat_return" as DocumentType });
  const [uploading, setUploading] = useState(false);
  const [analysis, setAnalysis] = useState<{ declarationFileId: number; summary: string; suggestions: Array<{ title: string; content: string; priority: "high" | "medium" | "low" }>; message: string } | null>(null);
  const [manualAdvice, setManualAdvice] = useState({ title: "", content: "", priority: "medium" as "high" | "medium" | "low" });
  const companies = useMemo(() => entrustedQuery.data ?? [], [entrustedQuery.data]);
  const companyId = selectedCompanyId ?? companies[0]?.id;
  const draftsQuery = trpc.financialAdvices.listDraftsForAgency.useQuery({ companyId }, { enabled: isAuthenticated && user?.role === "agency_operator" && Boolean(profileQuery.data) && Boolean(companyId) });

  if (loading) return <Loading />;
  if (!isAuthenticated) return <Access title="需要后台登录" description="代理记账机构工作台仅向已开通机构账号开放。" action="前往后台登录" onAction={() => navigate("/backoffice/login")} />;
  if (user?.role !== "agency_operator") return <Access title="无工作台权限" description="当前账号不具备代理记账机构管理权限。" action="返回企业中心" onAction={() => navigate("/")} />;

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await saveProfile.mutateAsync({ name: profile.name.trim(), contactName: profile.contactName.trim() || undefined, contactPhone: profile.contactPhone.trim() || undefined });
      toast.success("代理记账机构资料已保存");
      profileQuery.refetch();
    } catch (error) { toast.error(error instanceof Error ? error.message : "机构资料保存失败"); }
  }

  async function uploadDeclaration(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !companyId) return;
    if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) { toast.error("仅支持 JPG、PNG 或 PDF 格式的申报文件"); return; }
    if (file.size > 10 * 1024 * 1024) { toast.error("申报文件不得超过 10 MB"); return; }
    setUploading(true);
    try {
      const response = await fetch("/api/files/declarations", { method: "PUT", headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) }, body: file });
      const upload = await response.json() as { file?: { id: string }; message?: string };
      if (!response.ok || !upload.file) throw new Error(upload.message || "申报文件上传失败");
      const declarationFileId = await registerDeclaration.mutateAsync({ companyId, fileId: upload.file.id, period: uploadForm.period, documentType: uploadForm.documentType });
      toast.success("申报文件已保存，正在生成 AI 初步分析");
      const result = await analyzeDeclaration.mutateAsync({ declarationFileId });
      setAnalysis({ declarationFileId, summary: result.summary, suggestions: result.suggestions, message: result.message });
      toast.success(result.status === "completed" ? "AI 初步分析已完成，请审核建议" : "文件已保存，请人工核验并录入建议");
      declarationsQuery.refetch();
    } catch (error) { toast.error(error instanceof Error ? error.message : "申报文件处理失败"); }
    finally { setUploading(false); }
  }

  async function saveDraft(advice: { title: string; content: string; priority: "high" | "medium" | "low" }) {
    if (!companyId) return;
    try {
      const id = await createDraft.mutateAsync({ companyId, declarationFileId: analysis?.declarationFileId, ...advice });
      await draftsQuery.refetch();
      toast.success("财税建议草稿已创建，请复核后再发布");
    } catch (error) { toast.error(error instanceof Error ? error.message : "建议草稿创建失败"); }
  }

  async function publishDraft(adviceId: number) {
    try {
      await publishAdvice.mutateAsync({ adviceId });
      await draftsQuery.refetch();
      toast.success("财税建议已发布给企业");
    } catch (error) { toast.error(error instanceof Error ? error.message : "财税建议发布失败"); }
  }

  return <div className="min-h-screen bg-[#f7f9fc] text-slate-950"><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 lg:px-8"><div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-xl bg-slate-950 text-white"><FileBarChart2 className="h-5 w-5" /></div><div><p className="text-sm font-semibold">代理记账机构工作台</p><p className="text-xs text-slate-500">企业申报文件 · AI 初步分析 · 建议审核发布</p></div></div><Button variant="outline" size="sm" className="gap-2" onClick={() => navigate("/admin")}><ArrowLeft className="h-4 w-4" />返回管理中心</Button></div></header><main className="mx-auto max-w-7xl px-6 py-10 lg:px-8"><section className="mb-8"><p className="text-sm font-medium text-blue-700">受托企业服务</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">申报文件分析与财税建议</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">上传的申报文件仅对受托企业和当前代理记账机构可见。AI 输出始终是待审核草稿，只有人工确认发布后才会在企业驾驶舱展示。</p></section>{profileQuery.isLoading ? <Loading /> : !profileQuery.data ? <Card className="max-w-2xl border-blue-100 bg-white"><CardHeader><CardTitle>先完善代理记账机构资料</CardTitle><CardDescription>机构资料用于确认当前管理账号的服务边界；完成后即可接收并处理已开通企业的申报文件。</CardDescription></CardHeader><CardContent><form className="grid gap-4 sm:grid-cols-2" onSubmit={submitProfile}><Field label="机构名称"><Input value={profile.name} onChange={event => setProfile(value => ({ ...value, name: event.target.value }))} placeholder="例如：企伴代理记账有限公司" required maxLength={200} /></Field><Field label="联系人"><Input value={profile.contactName} onChange={event => setProfile(value => ({ ...value, contactName: event.target.value }))} maxLength={50} /></Field><Field label="联系电话"><Input value={profile.contactPhone} onChange={event => setProfile(value => ({ ...value, contactPhone: event.target.value }))} maxLength={30} /></Field><Button type="submit" disabled={saveProfile.isPending} className="self-end bg-blue-700 hover:bg-blue-800">{saveProfile.isPending ? "正在保存…" : "保存机构资料"}</Button></form></CardContent></Card> : <>{entrustedQuery.isLoading ? <Loading /> : companies.length === 0 ? <Card className="border-dashed border-slate-300"><CardContent className="p-10 text-center"><Building2 className="mx-auto h-8 w-8 text-slate-400" /><p className="mt-3 font-medium">暂无受托企业</p><p className="mt-1 text-sm text-slate-500">请先在管理中心审核企业并将已开通企业纳入本机构服务范围。</p></CardContent></Card> : <><Card className="border-slate-200 bg-white"><CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center"><Label htmlFor="agency-company" className="shrink-0">受托企业</Label><select id="agency-company" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm sm:max-w-lg" value={companyId} onChange={event => { setSelectedCompanyId(Number(event.target.value)); setAnalysis(null); }}>{companies.map(company => <option key={company.id} value={company.id}>{company.name} · {company.creditCode}</option>)}</select><Badge variant="outline" className="w-fit border-emerald-200 bg-emerald-50 text-emerald-700">已开通</Badge></CardContent></Card><div className="mt-5 grid gap-5 xl:grid-cols-[1.05fr_.95fr]"><Card className="border-slate-200 bg-white"><CardHeader><div className="flex items-center gap-3"><div className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><FileUp className="h-5 w-5" /></div><div><CardTitle>上传申报文件</CardTitle><CardDescription>支持 JPG、PNG、PDF，单文件不超过 10 MB。上传后会自动发起 AI 初步分析。</CardDescription></div></div></CardHeader><CardContent className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="申报期间"><Input type="month" value={uploadForm.period} onChange={event => setUploadForm(value => ({ ...value, period: event.target.value }))} required /></Field><Field label="文件类型"><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={uploadForm.documentType} onChange={event => setUploadForm(value => ({ ...value, documentType: event.target.value as DocumentType }))}>{Object.entries(documentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field></div><label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/40 px-4 py-6 text-sm font-medium text-blue-800 hover:bg-blue-50"><FileUp className="h-5 w-5" />{uploading ? "正在安全上传并分析…" : "选择并上传申报文件"}<input className="sr-only" type="file" accept="image/jpeg,image/png,application/pdf" disabled={uploading} onChange={uploadDeclaration} /></label></CardContent></Card><Card className="border-slate-200 bg-white"><CardHeader><div className="flex items-center gap-3"><div className="rounded-xl bg-amber-50 p-2.5 text-amber-700"><Sparkles className="h-5 w-5" /></div><div><CardTitle>AI 初步分析</CardTitle><CardDescription>识别结果仅作为工作底稿，需由代理记账人员复核。</CardDescription></div></div></CardHeader><CardContent>{analysis ? <div className="space-y-4"><div className="rounded-xl bg-slate-50 p-4"><p className="text-sm font-medium">{analysis.message}</p><p className="mt-2 text-sm leading-6 text-slate-600">{analysis.summary || "未能提取可靠摘要，请查看原文件并手工录入建议。"}</p></div>{analysis.suggestions.length ? <div className="space-y-3">{analysis.suggestions.map((advice, index) => <div key={`${advice.title}-${index}`} className="rounded-xl border p-3"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{advice.title}</p><p className="mt-1 text-sm leading-6 text-slate-600">{advice.content}</p></div><Badge variant="outline">{advice.priority === "high" ? "高" : advice.priority === "low" ? "低" : "中"}</Badge></div><Button size="sm" variant="outline" className="mt-3" onClick={() => saveDraft(advice)} disabled={createDraft.isPending}>创建审核草稿</Button></div>)}</div> : <p className="text-sm text-slate-500">暂无可自动生成的建议；您可在下方手工创建建议草稿。</p>}</div> : <p className="py-10 text-center text-sm text-slate-500">上传文件后将在此展示 AI 初步分析与建议草稿。</p>}</CardContent></Card></div><div className="mt-5 grid gap-5 xl:grid-cols-2"><Card className="border-slate-200 bg-white"><CardHeader><CardTitle className="text-base">手工创建财税建议草稿</CardTitle><CardDescription>适用于 AI 无法可靠识别或需要专业人员补充判断的情形。</CardDescription></CardHeader><CardContent><form className="space-y-3" onSubmit={event => { event.preventDefault(); if (manualAdvice.title.trim() && manualAdvice.content.trim()) { saveDraft({ title: manualAdvice.title.trim(), content: manualAdvice.content.trim(), priority: manualAdvice.priority }); setManualAdvice({ title: "", content: "", priority: "medium" }); } }}><Input value={manualAdvice.title} onChange={event => setManualAdvice(value => ({ ...value, title: event.target.value }))} placeholder="建议标题" maxLength={200} required /><Textarea value={manualAdvice.content} onChange={event => setManualAdvice(value => ({ ...value, content: event.target.value }))} placeholder="建议内容与业务依据" maxLength={4000} required /><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={manualAdvice.priority} onChange={event => setManualAdvice(value => ({ ...value, priority: event.target.value as "high" | "medium" | "low" }))}><option value="high">高优先级</option><option value="medium">中优先级</option><option value="low">低优先级</option></select><Button type="submit" variant="outline" disabled={createDraft.isPending}><Lightbulb className="mr-2 h-4 w-4" />创建审核草稿</Button></form></CardContent></Card><Card className="border-slate-200 bg-white"><CardHeader><CardTitle className="text-base">待人工审核的建议</CardTitle><CardDescription>刷新页面后仍会保留；点击发布后，企业才会看到对应建议。</CardDescription></CardHeader><CardContent><div className="space-y-3">{draftsQuery.isLoading ? <p className="py-8 text-center text-sm text-slate-500">正在读取建议草稿…</p> : (draftsQuery.data ?? []).length ? (draftsQuery.data ?? []).map(({ advice }) => <div key={advice.id} className="rounded-xl border p-3"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{advice.title}</p><p className="mt-1 text-sm leading-6 text-slate-600">{advice.content}</p></div><Badge variant="outline">{advice.priority === "high" ? "高" : advice.priority === "low" ? "低" : "中"}</Badge></div><Button size="sm" className="mt-3 bg-emerald-700 hover:bg-emerald-800" onClick={() => publishDraft(advice.id)} disabled={publishAdvice.isPending}><Send className="mr-2 h-4 w-4" />审核并发布</Button></div>) : <p className="py-8 text-center text-sm text-slate-500">暂无待审核建议草稿。</p>}</div></CardContent></Card></div><Card className="mt-5 border-slate-200 bg-white"><CardHeader><CardTitle className="text-base">近期申报文件</CardTitle></CardHeader><CardContent><div className="divide-y">{(declarationsQuery.data ?? []).filter(item => item.declaration.companyId === companyId).map(item => <div key={item.declaration.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium">{item.declaration.period} · {documentLabels[item.declaration.documentType]}</p><p className="mt-1 text-sm text-slate-500">{item.file.originalFileName}</p></div><Badge variant="outline">{item.declaration.status === "analyzed" ? "已分析" : item.declaration.status === "failed" ? "需人工处理" : item.declaration.status === "analyzing" ? "分析中" : "已上传"}</Badge></div>)}{!declarationsQuery.isLoading && !(declarationsQuery.data ?? []).filter(item => item.declaration.companyId === companyId).length && <p className="py-8 text-center text-sm text-slate-500">当前企业暂无申报文件。</p>}</div></CardContent></Card></>}</>}</main></div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div><Label>{label}</Label><div className="mt-2">{children}</div></div>; }
function Loading() { return <div className="grid min-h-[220px] place-items-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>; }
function Access({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-[#f7f9fc] px-6"><Card className="w-full max-w-md"><CardHeader><div className="mb-2 grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-700"><ShieldAlert className="h-5 w-5" /></div><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent><Button className="w-full bg-blue-700 hover:bg-blue-800" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
