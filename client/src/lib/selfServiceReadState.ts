export type SelfServiceReadState = "loading" | "error" | "empty" | "ready";

export function resolveSelfServiceReadState(input: { isLoading: boolean; isError: boolean; itemCount: number }): SelfServiceReadState {
  if (input.isLoading) return "loading";
  if (input.isError) return "error";
  return input.itemCount > 0 ? "ready" : "empty";
}
