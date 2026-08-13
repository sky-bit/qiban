import { PlatformSidebar } from "@/components/PlatformSidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/_core/hooks/useAuth";
import { getPlatformSection } from "@/lib/platformNavigation";
import { trpc } from "@/lib/trpc";
import { ArrowRight, Building2, ClipboardCheck, KeyRound, UserRoundPlus } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

const statusLabel = { pending: "待审核", active: "已认证", rejected: "已拒绝" } as const;

export default function AdminPage() {
  const { user, loading, isAuthenticated } = useAuth();
  const [location, navigate] = useLocation();
  const utils = trpc.useUtils();
  const companiesQuery = trpc.platform.listCompanies.useQuery(undefined, { enabled: isAuthenticated && user?.role === "super_admin" });
  const agenciesQuery = trpc.platform.listAgencies.useQuery(undefined, { enabled: isAuthenticated && user?.role === "super_admin" });
  const audit = trpc.companies.auditApplication.useMutation();
  const provision = trpc.platform.provisionAgency.useMutation();
  const resetAgencyPassword = trpc.platform.resetAgencyPassword.useMutation();
  const setAgencyAccountStatus = trpc.platform.setAgencyAccountStatus.useMutation();
  const assign = trpc.platform.assignCompany.useMutation();
  const [agencyForm, setAgencyForm] = useState({ agencyName: "", contactName: "", contactPhone: "", username: "", displayName: "", initialPassword: "" });
  const [assignment, setAssignment] = useState<Record<number, string>>({});
  const companies = companiesQuery.data ?? [];
  const agencies = agenciesQuery.data ?? [];
  const pendingCount = useMemo(() => companies.filter(company => company.status === "pending").length, [companies]);
  const section = getPlatformSection(location);

  if (loading) return <Loading />;
  if (!isAuthenticated) return <Access title="需要后台登录" description="平台管理中心仅向超级管理员开放。" action="前往后台登录" onAction={() => navigate("/backoffice/login")} />;
  if (user?.role !== "super_admin") return <Access title="无平台管理权限" description="当前账号不是企伴超级管理员。" action="返回服务中心" onAction={() => navigate("/")} />;

  async function auditCompany(companyId: number, status: "active" | "rejected") {
    const rejectReason = status === "rejected" ? window.prompt("请输入拒绝原因")?.trim() : undefined;
    if (status === "rejected" && !rejectReason) return;
    try { await audit.mutateAsync({ companyId, status, rejectReason }); await utils.platform.listCompanies.invalidate(); toast.success(status === "active" ? "企业已认证通过" : "企业申请已拒绝"); } catch (error) { toast.error(error instanceof Error ? error.message : "企业审核失败"); }
  }
  async function submitAgency(event: FormEvent) {
    event.preventDefault();
    try { await provision.mutateAsync({ agencyName: agencyForm.agencyName, contactName: agencyForm.contactName || undefined, contactPhone: agencyForm.contactPhone || undefined, username: agencyForm.username, displayName: agencyForm.displayName || undefined, initialPassword: agencyForm.initialPassword }); setAgencyForm({ agencyName: "", contactName: "", contactPhone: "", username: "", displayName: "", initialPassword: "" }); await utils.platform.listAgencies.invalidate(); toast.success("代理记账机构账号已开通，首次登录后必须修改密码"); } catch (error) { toast.error(error instanceof Error ? error.message : "机构账号开通失败"); }
  }
  async function assignCompany(companyId: number) {
    const agencyId = Number(assignment[companyId]);
    if (!agencyId) return toast.error("请选择代理记账机构");
    try { await assign.mutateAsync({ companyId, agencyId }); await utils.platform.listCompanies.invalidate(); toast.success("企业已分配给代理记账机构"); } catch (error) { toast.error(error instanceof Error ? error.message : "企业分配失败"); }
  }
  async function resetPassword(agency: { id: number; name: string }) {
    const newPassword = window.prompt(`为“${agency.name}”设置新的临时密码（至少 10 位）。机构下次登录必须修改密码。`);
    if (!newPassword) return;
    if (newPassword.length < 10) return toast.error("临时密码至少需要 10 位");
    try { await resetAgencyPassword.mutateAsync({ agencyId: agency.id, newPassword }); await utils.platform.listAgencies.invalidate(); toast.success("临时密码已重置，机构下次登录必须修改"); } catch (error) { toast.error(error instanceof Error ? error.message : "密码重置失败"); }
  }
  async function changeAgencyStatus(agency: { id: number; name: string; status: "active" | "inactive" }) {
    const status = agency.status === "active" ? "inactive" : "active";
    const action = status === "inactive" ? "停用" : "恢复";
    if (!window.confirm(`确认${action}“${agency.name}”的后台账号吗？`)) return;
    try { await setAgencyAccountStatus.mutateAsync({ agencyId: agency.id, status }); await utils.platform.listAgencies.invalidate(); toast.success(status === "inactive" ? "机构账号已停用" : "机构账号已恢复"); } catch (error) { toast.error(error instanceof Error ? error.message : "账号状态更新失败"); }
  }

  return <PlatformSidebar><main className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
    {section === "overview" && <Overview pendingCount={pendingCount} companyCount={companies.length} agencyCount={agencies.length} onNavigate={navigate} />}
    {section === "companies" && <><PageIntro eyebrow="企业管理" title="企业审核与服务归属" description="集中处理企业申请、认证状态及代理记账机构分配。企业通过认证后才可分配受托服务机构。" /><Card><CardHeader><CardTitle>企业申请与机构分配</CardTitle><CardDescription>先审核企业；已认证企业可被分配给一间代理记账机构，重新选择即可调整服务归属。</CardDescription></CardHeader><CardContent>{companiesQuery.isLoading ? <p className="text-sm text-slate-500">正在读取企业列表…</p> : companies.length === 0 ? <Empty text="暂无企业申请。" /> : <div className="divide-y divide-slate-100">{companies.map(company => <div className="flex flex-col gap-3 py-4 xl:flex-row xl:items-center xl:justify-between" key={company.id}><div className="min-w-0"><p className="font-medium">{company.name}</p><p className="mt-1 font-mono text-xs text-slate-500">{company.creditCode}</p>{company.rejectReason && <p className="mt-1 text-xs text-rose-600">拒绝原因：{company.rejectReason}</p>}</div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{statusLabel[company.status]}</Badge>{company.status === "pending" && <><Button size="sm" onClick={() => auditCompany(company.id, "active")}>通过</Button><Button size="sm" variant="outline" onClick={() => auditCompany(company.id, "rejected")}>拒绝</Button></>}{company.status === "active" && <><select aria-label={`${company.name} 的代理机构`} className="h-9 max-w-52 rounded-md border border-slate-200 bg-white px-2 text-sm" value={assignment[company.id] ?? String(company.agencyId ?? "")} onChange={event => setAssignment(value => ({ ...value, [company.id]: event.target.value }))}><option value="">选择机构</option>{agencies.map(agency => <option key={agency.id} value={agency.id}>{agency.name}</option>)}</select><Button size="sm" variant="outline" disabled={assign.isPending || agencies.length === 0} onClick={() => assignCompany(company.id)}>分配</Button></>}</div></div>)}</div>}</CardContent></Card></>}
    {section === "agencies" && <><PageIntro eyebrow="代理机构" title="机构账号与服务能力" description="为代理记账机构开通独立后台账号，并管理首次改密、账号停用和恢复状态。" /><section className="grid gap-6 xl:grid-cols-[.85fr_1.15fr]"><Card><CardHeader><CardTitle className="flex items-center gap-2"><UserRoundPlus className="h-5 w-5 text-indigo-700" />开通代理机构账号</CardTitle><CardDescription>账号仅用于后台机构工作台。初始密码仅由您输入，机构首次登录必须修改。</CardDescription></CardHeader><CardContent><form className="grid gap-4" onSubmit={submitAgency}><Field label="机构名称"><Input value={agencyForm.agencyName} onChange={event => setAgencyForm(value => ({ ...value, agencyName: event.target.value }))} required /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="联系人"><Input value={agencyForm.contactName} onChange={event => setAgencyForm(value => ({ ...value, contactName: event.target.value }))} /></Field><Field label="联系电话"><Input value={agencyForm.contactPhone} onChange={event => setAgencyForm(value => ({ ...value, contactPhone: event.target.value }))} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="后台账号"><Input value={agencyForm.username} onChange={event => setAgencyForm(value => ({ ...value, username: event.target.value }))} minLength={3} required /></Field><Field label="显示名称"><Input value={agencyForm.displayName} onChange={event => setAgencyForm(value => ({ ...value, displayName: event.target.value }))} /></Field></div><Field label="初始密码"><Input type="password" value={agencyForm.initialPassword} onChange={event => setAgencyForm(value => ({ ...value, initialPassword: event.target.value }))} minLength={10} required /></Field><Button type="submit" disabled={provision.isPending} className="bg-slate-950 hover:bg-slate-800">{provision.isPending ? "正在开通…" : "开通机构账号"}</Button></form></CardContent></Card><Card><CardHeader><CardTitle>已开通代理机构</CardTitle><CardDescription>可重置机构临时密码或停用账号；停用后将无法登录后台且不能继续处理企业服务。</CardDescription></CardHeader><CardContent>{agenciesQuery.isLoading ? <p className="text-sm text-slate-500">正在读取机构资料…</p> : agencies.length === 0 ? <Empty text="暂未开通代理记账机构账号。" /> : <div className="divide-y divide-slate-100">{agencies.map(agency => <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between" key={agency.id}><div><p className="font-medium">{agency.name}</p><p className="mt-1 text-xs text-slate-500">账号：{agency.username} · {agency.contactName || "未填联系人"}</p></div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className={agency.status === "inactive" ? "border-rose-200 bg-rose-50 text-rose-700" : agency.mustChangePassword ? "border-amber-200 bg-amber-50 text-amber-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}>{agency.status === "inactive" ? "已停用" : agency.mustChangePassword ? "待首次改密" : "可用"}</Badge><Button size="sm" variant="outline" onClick={() => resetPassword(agency)} disabled={resetAgencyPassword.isPending}>重置密码</Button><Button size="sm" variant="outline" onClick={() => changeAgencyStatus(agency)} disabled={setAgencyAccountStatus.isPending}>{agency.status === "active" ? "停用" : "恢复"}</Button></div></div>)}</div>}</CardContent></Card></section></>}
  </main></PlatformSidebar>;
}

function Overview({ pendingCount, companyCount, agencyCount, onNavigate }: { pendingCount: number; companyCount: number; agencyCount: number; onNavigate: (path: string) => void }) { return <><section className="rounded-[1.5rem] bg-slate-950 px-6 py-8 text-white sm:px-8"><p className="text-sm font-medium text-indigo-200">平台运营</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">管理工作有序分流</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">通过侧边导航进入相应模块，分别处理企业审核、代理机构账号与贷款评估审计，避免在同一页面混合操作。</p></section><section className="mt-6 grid gap-4 md:grid-cols-3"><Metric icon={<ClipboardCheck />} label="待审核企业" value={String(pendingCount)} /><Metric icon={<Building2 />} label="企业总数" value={String(companyCount)} /><Metric icon={<KeyRound />} label="已开通机构" value={String(agencyCount)} /></section><section className="mt-6 grid gap-4 lg:grid-cols-3"><Shortcut title="企业管理" description="审核企业申请并分配受托机构。" action="处理企业" onClick={() => onNavigate("/admin/companies")} /><Shortcut title="代理机构" description="开通机构账号，管理改密和启停状态。" action="管理机构" onClick={() => onNavigate("/admin/agencies")} /><Shortcut title="贷款评估审计" description="按企业查看入口操作与私有回传文件。" action="进入审计" onClick={() => onNavigate("/admin/loan-assessments")} /></section></>; }
function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) { return <section className="mb-7"><p className="text-sm font-semibold text-indigo-700">{eyebrow}</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{description}</p></section>; }
function Shortcut({ title, description, action, onClick }: { title: string; description: string; action: string; onClick: () => void }) { return <Card><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent><Button variant="outline" className="w-full justify-between" onClick={onClick}>{action}<ArrowRight className="h-4 w-4" /></Button></CardContent></Card>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-2"><Label>{label}</Label>{children}</div>; }
function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) { return <Card><CardContent className="flex items-center gap-3 p-5"><div className="rounded-lg bg-slate-100 p-2.5 text-slate-700">{icon}</div><div><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div></CardContent></Card>; }
function Empty({ text }: { text: string }) { return <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">{text}</div>; }
function Loading() { return <div className="grid min-h-screen place-items-center bg-slate-50"><div className="h-9 w-9 animate-spin rounded-full border-2 border-slate-950 border-t-transparent" /></div>; }
function Access({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-slate-50 p-6"><Card className="w-full max-w-md"><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent><Button className="w-full" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
