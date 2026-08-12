export type MobileCompanyOption = {
  id: number;
  status: "active" | "pending" | "rejected";
};

export function pickMobileDashboardCompanyId(
  companies: MobileCompanyOption[],
  currentCompanyId: number | null,
): number | null {
  if (currentCompanyId && companies.some(company => company.id === currentCompanyId)) {
    return currentCompanyId;
  }

  return companies.find(company => company.status === "active")?.id ?? companies[0]?.id ?? null;
}
