import { Building2, FileSearch, FileText, UsersRound } from "lucide-react";

export const clientWorkspaceTabs = [
  { id: "overview", label: "企业概览", description: "查看当前企业的服务状态与关键财税信息", icon: Building2 },
  { id: "tax", label: "财税服务", description: "查看申报记录、财税建议与服务历史", icon: FileText },
  { id: "contracts", label: "合同分析", description: "在当前企业空间内分析业务合同风险", icon: FileSearch },
  { id: "employees", label: "员工分析", description: "维护当前企业员工档案并分析劳动合同", icon: UsersRound },
] as const;

export type ClientWorkspaceTabId = (typeof clientWorkspaceTabs)[number]["id"];

export function isClientWorkspaceTabId(value: string | null): value is ClientWorkspaceTabId {
  return clientWorkspaceTabs.some(tab => tab.id === value);
}
