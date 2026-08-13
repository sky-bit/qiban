import { Button } from "@/components/ui/button";
import { getPlatformSection, platformNavigation, type PlatformSection } from "@/lib/platformNavigation";
import { Building2, ClipboardCheck, Landmark, LayoutDashboard, ReceiptText, ShieldCheck, UserRoundPlus } from "lucide-react";
import type { ReactNode } from "react";
import { useLocation } from "wouter";

const iconBySection: Record<PlatformSection, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  companies: Building2,
  taxServices: ReceiptText,
  agencies: UserRoundPlus,
  loanAssessments: ClipboardCheck,
};

export function PlatformSidebar({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation();
  const activeSection = getPlatformSection(location);

  return <div className="min-h-screen bg-slate-50 text-slate-950 lg:flex">
    <aside className="hidden w-72 shrink-0 flex-col border-r border-slate-800 bg-slate-950 text-slate-100 lg:sticky lg:top-0 lg:flex lg:h-screen">
      <div className="border-b border-slate-800 px-6 py-6"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-500 text-white"><ShieldCheck className="h-5 w-5" /></div><div><p className="font-semibold tracking-tight">企伴</p><p className="mt-0.5 text-xs text-slate-400">平台管理中心</p></div></div></div>
      <nav className="flex-1 space-y-1 px-3 py-5" aria-label="平台管理模块"><p className="px-3 pb-2 text-[11px] font-semibold tracking-[0.16em] text-slate-500">管理模块</p>{platformNavigation.map(item => { const Icon = iconBySection[item.id]; const active = item.id === activeSection; return <button key={item.id} type="button" onClick={() => navigate(item.href)} className={`flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors ${active ? "bg-indigo-500 text-white shadow-sm" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`} aria-current={active ? "page" : undefined}><Icon className="mt-0.5 h-4 w-4 shrink-0" /><span><span className="block text-sm font-medium">{item.label}</span><span className={`mt-1 block text-xs leading-4 ${active ? "text-indigo-100" : "text-slate-500"}`}>{item.description}</span></span></button>; })}</nav>
      <div className="border-t border-slate-800 p-4"><Button variant="ghost" className="w-full justify-start gap-2 text-slate-300 hover:bg-slate-800 hover:text-white" onClick={() => navigate("/")}><Landmark className="h-4 w-4" />返回客户服务中心</Button></div>
    </aside>
    <div className="min-w-0 flex-1"><div className="border-b border-slate-200 bg-white px-4 py-3 lg:hidden"><div className="flex items-center gap-2"><div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-950 text-white"><ShieldCheck className="h-4 w-4" /></div><p className="text-sm font-semibold">企伴平台管理中心</p></div><nav className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="平台管理模块移动导航">{platformNavigation.map(item => { const active = item.id === activeSection; return <button key={item.id} type="button" onClick={() => navigate(item.href)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${active ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-600"}`}>{item.label}</button>; })}</nav></div>{children}</div>
  </div>;
}
