import { describe, expect, it } from "vitest";
import { assertAcceptablePassword, hashPassword, verifyPassword } from "./localPasswordAuth";

describe("local password authentication", () => {
  it("creates a salted password hash that verifies only the original password", async () => {
    const password = "Qiban2026Secure";
    const hash = await hashPassword(password);

    expect(hash).not.toContain(password);
    expect(hash.split("$")).toHaveLength(6);
    await expect(verifyPassword(password, hash)).resolves.toBe(true);
    await expect(verifyPassword("Qiban2026Wrong", hash)).resolves.toBe(false);
  });

  it("rejects short or weak registration passwords", () => {
    expect(() => assertAcceptablePassword("short1")).toThrow("10 至 128");
    expect(() => assertAcceptablePassword("onlylettersxx")).toThrow("字母和数字");
    expect(() => assertAcceptablePassword("12345678901")).toThrow("字母和数字");
  });

  it("rejects malformed stored password hashes without throwing", async () => {
    await expect(verifyPassword("Qiban2026Secure", "not-a-password-hash")).resolves.toBe(false);
  });
});
