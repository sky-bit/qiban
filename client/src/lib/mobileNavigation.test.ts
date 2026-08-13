import { describe, expect, it } from "vitest";
import { isMobileOnlyPath, mobilePaths } from "./mobileNavigation";

describe("mobile navigation boundary", () => {
  it("keeps every built-in mobile destination under the independent H5 route namespace", () => {
    expect(Object.values(mobilePaths).every(path => path === "/m" || path.startsWith("/m/"))).toBe(true);
    expect(Object.values(mobilePaths).some(path => ["/", "/contracts", "/employees"].includes(path))).toBe(false);
  });

  it("recognises H5 destinations without accepting PC routes", () => {
    expect(isMobileOnlyPath("/m/contracts")).toBe(true);
    expect(isMobileOnlyPath("/m/tax-history")).toBe(true);
    expect(isMobileOnlyPath("/contracts")).toBe(false);
  });
});
