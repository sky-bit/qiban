import { describe, expect, it } from "vitest";
import { isClientAccountRole } from "./accountRole";

describe("isClientAccountRole", () => {
  it("allows current and legacy client roles into the client workspace", () => {
    expect(isClientAccountRole("client")).toBe(true);
    expect(isClientAccountRole("user")).toBe(true);
  });

  it("keeps backoffice roles out of client-only enterprise queries", () => {
    expect(isClientAccountRole("super_admin")).toBe(false);
    expect(isClientAccountRole("agency_operator")).toBe(false);
    expect(isClientAccountRole(undefined)).toBe(false);
  });
});
