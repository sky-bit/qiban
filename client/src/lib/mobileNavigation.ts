export const mobilePaths = {
  home: "/m",
  contracts: "/m/contracts",
  employees: "/m/employees",
} as const;

export function isMobileOnlyPath(path: string): boolean {
  return Object.values(mobilePaths).includes(path as (typeof mobilePaths)[keyof typeof mobilePaths]);
}
