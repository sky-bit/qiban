import { describe, expect, it } from "vitest";
import { clientWorkspaceTabs, isClientWorkspaceTabId } from "./clientWorkspaceTabs";

describe("clientWorkspaceTabs", () => {
  it("exposes the four client workspace modules", () => {
    expect(clientWorkspaceTabs.map(tab => tab.id)).toEqual(["overview", "tax", "contracts", "employees"]);
  });

  it("accepts only supported workspace tab identifiers", () => {
    expect(isClientWorkspaceTabId("contracts")).toBe(true);
    expect(isClientWorkspaceTabId("admin")).toBe(false);
    expect(isClientWorkspaceTabId(null)).toBe(false);
  });
});
