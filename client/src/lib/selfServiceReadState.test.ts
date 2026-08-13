import { describe, expect, it } from "vitest";
import { resolveSelfServiceReadState } from "./selfServiceReadState";

describe("resolveSelfServiceReadState", () => {
  it("keeps a query error distinct from an empty collection", () => {
    expect(resolveSelfServiceReadState({ isLoading: false, isError: true, itemCount: 0 })).toBe("error");
    expect(resolveSelfServiceReadState({ isLoading: false, isError: false, itemCount: 0 })).toBe("empty");
  });

  it("preserves loading precedence and reports ready records", () => {
    expect(resolveSelfServiceReadState({ isLoading: true, isError: true, itemCount: 0 })).toBe("loading");
    expect(resolveSelfServiceReadState({ isLoading: false, isError: false, itemCount: 1 })).toBe("ready");
  });
});
