export type ServicePanelState = "loading" | "error" | "content" | "empty";

export function resolveServicePanelState({ loading, error, itemCount }: { loading: boolean; error: boolean; itemCount: number }): ServicePanelState {
  if (loading) return "loading";
  if (error) return "error";
  return itemCount > 0 ? "content" : "empty";
}
