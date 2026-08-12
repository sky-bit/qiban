import { describe, expect, it } from "vitest";
import { pickMobileDashboardCompanyId } from "./mobileDashboardState";

describe("pickMobileDashboardCompanyId", () => {
  it("keeps the selected company when it remains accessible", () => {
    expect(pickMobileDashboardCompanyId([{ id: 3, status: "active" }, { id: 5, status: "pending" }], 5)).toBe(5);
  });

  it("prefers an active company when no current selection is available", () => {
    expect(pickMobileDashboardCompanyId([{ id: 3, status: "pending" }, { id: 5, status: "active" }], null)).toBe(5);
  });

  it("falls back safely for a pending-only or empty portfolio", () => {
    expect(pickMobileDashboardCompanyId([{ id: 3, status: "pending" }], 99)).toBe(3);
    expect(pickMobileDashboardCompanyId([], null)).toBeNull();
  });
});
