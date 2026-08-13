import { describe, expect, it } from "vitest";
import { getPlatformSection, platformNavigation } from "./platformNavigation";

describe("platform navigation", () => {
  it("provides an independent path for each current platform management module", () => {
    expect(platformNavigation.map(item => item.href)).toEqual([
      "/admin",
      "/admin/companies",
      "/admin/tax-services",
      "/admin/agencies",
      "/admin/loan-assessments",
    ]);
  });

  it("resolves known management paths and falls back to the overview", () => {
    expect(getPlatformSection("/admin/companies")).toBe("companies");
    expect(getPlatformSection("/admin/tax-services")).toBe("taxServices");
    expect(getPlatformSection("/admin/agencies")).toBe("agencies");
    expect(getPlatformSection("/admin/loan-assessments")).toBe("loanAssessments");
    expect(getPlatformSection("/admin/unknown")).toBe("overview");
  });
});
