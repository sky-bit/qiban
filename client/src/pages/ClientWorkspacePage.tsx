import { useAuth } from "@/_core/hooks/useAuth";
import { ClientWorkspaceTabs } from "@/components/ClientWorkspaceTabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import type { ClientWorkspaceTabId } from "@/lib/clientWorkspaceTabs";

export default function ClientWorkspacePage() {
  const { user, isAuthenticated, loading } = useAuth();
  const [, navigate] = useLocation();
  const companiesQuery = trpc.companies.listMine.useQuery(undefined, { enabled: isAuthenticated && user?.role === "client" });
  const companies = useMemo(() => (companiesQuery.data ?? []).filter(company => company.status === "active"), [companiesQuery.data]);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [tab, setTab] = useState<ClientWorkspaceTabId>("overview");
  useEffect(() => { if (!companyId && companies[0]) setCompanyId(companies[0].id); }, [companyId, companies]);
  if (loading || companiesQuery.isLoading) return <div className="grid min-h-screen place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" /></div>;
  if (!isAuthenticated || user?.role !== "client") return <main className="grid min-h-screen place-items-center"><Card><CardHeader><CardTitle>需要客户账号登录</CardTitle></CardHeader><CardContent><Button onClick={() => navigate("/")}>返回服务中心</Button></CardContent></Card></main>;
  const company = companies.find(item => item.id === companyId);
  const route = tab === "contracts" ? "/contracts" : tab === "employees" ? "/employees" : tab === "tax" ? `/companies/${companyId}/tax-history` : `/companies/${companyId}`;
  return <div className="client-shell"><main className="client-main"><section className="client-hero rounded-[1.75rem] px-7 py-8 text-white"><div className="flex items-start justify-between gap-4"><div><p className="text-sm text-blue-200">企业服务中心</p><h1 className="mt-2 text-3xl font-semibold">我的企业工作台</h1><p className="mt-2 text-sm text-slate-300">在同一工作台切换企业，并按当前企业查看或使用各项服务。</p></div><Button variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => navigate("/")}>返回服务中心</Button></div></section><Card className="mt-6"><CardHeader><CardTitle>我的企业</CardTitle><CardDescription>当前企业决定财税、合同和员工数据范围。</CardDescription></CardHeader><CardContent><select className="h-10 w-full rounded-md border px-3" value={companyId ?? ""} onChange={event => setCompanyId(Number(event.target.value))}>{companies.map(item => <option key={item.id} value={item.id}>{item.name} · {item.creditCode}</option>)}</select>{company && <Badge className="mt-3" variant="outline">当前企业：{company.name}</Badge>}</CardContent></Card><section className="mt-6"><ClientWorkspaceTabs value={tab} onChange={setTab} /><Card className="mt-4"><CardHeader><CardTitle>{tab === "overview" ? "企业概览" : tab === "tax" ? "财税服务" : tab === "contracts" ? "合同分析" : "员工分析"}</CardTitle><CardDescription>内容仅归属当前选择的企业。</CardDescription></CardHeader><CardContent><Button className="bg-blue-700" onClick={() => navigate(route)}>进入当前模块</Button></CardContent></Card></section></main></div>;
}
