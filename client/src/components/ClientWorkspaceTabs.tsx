import { clientWorkspaceTabs, type ClientWorkspaceTabId } from "@/lib/clientWorkspaceTabs";

export function ClientWorkspaceTabs({ value, onChange }: { value: ClientWorkspaceTabId; onChange: (tab: ClientWorkspaceTabId) => void }) {
  return <div className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-2 sm:grid-cols-4" role="tablist" aria-label="企业服务模块">
    {clientWorkspaceTabs.map(tab => {
      const Icon = tab.icon;
      const active = tab.id === value;
      return <button key={tab.id} type="button" role="tab" aria-selected={active} onClick={() => onChange(tab.id)} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-left transition ${active ? "bg-blue-700 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"}`}><Icon className="h-4 w-4 shrink-0" /><span><span className="block text-sm font-medium">{tab.label}</span><span className={`mt-0.5 block text-xs leading-4 ${active ? "text-blue-100" : "text-slate-400"}`}>{tab.description}</span></span></button>;
    })}
  </div>;
}
