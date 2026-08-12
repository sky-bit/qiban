import { describe, expect, it } from "vitest";
import { resolveRuntimeRole } from "./roleIsolation";

describe("resolveRuntimeRole", () => {
  it("treats unified-login identities as clients even when legacy storage still marks them elevated", () => {
    expect(resolveRuntimeRole({ loginMethod: "manus", role: "super_admin" })).toBe("client");
    expect(resolveRuntimeRole({ loginMethod: "oauth", role: "agency_operator" })).toBe("client");
  });

  it("preserves roles issued by the dedicated backoffice-password flow", () => {
    expect(resolveRuntimeRole({ loginMethod: "backoffice_password", role: "super_admin" })).toBe("super_admin");
    expect(resolveRuntimeRole({ loginMethod: "backoffice_password", role: "agency_operator" })).toBe("agency_operator");
  });
});
