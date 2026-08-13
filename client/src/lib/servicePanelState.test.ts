import { describe, expect, it } from "vitest";
import { resolveServicePanelState } from "./servicePanelState";

describe("enterprise service panel state", () => {
  it("prioritizes a safe readable failure state after loading completes", () => {
    expect(resolveServicePanelState({ loading: false, error: true, itemCount: 1 })).toBe("error");
  });

  it("distinguishes loading, content and an empty customer result", () => {
    expect(resolveServicePanelState({ loading: true, error: true, itemCount: 1 })).toBe("loading");
    expect(resolveServicePanelState({ loading: false, error: false, itemCount: 1 })).toBe("content");
    expect(resolveServicePanelState({ loading: false, error: false, itemCount: 0 })).toBe("empty");
  });
});
