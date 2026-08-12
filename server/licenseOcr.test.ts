import { describe, expect, it } from "vitest";
import { normalizeLicenseOcrOutput, recognizeLicenseDocument } from "./licenseOcr";

describe("business license OCR normalization", () => {
  it("accepts high-confidence visible business fields and normalizes the credit code", () => {
    expect(normalizeLicenseOcrOutput({ companyName: "企伴科技（上海）有限公司", creditCode: "91310000 ma1k123456", legalPerson: "张三", confidence: 0.93 })).toEqual({
      status: "recognized",
      companyName: "企伴科技（上海）有限公司",
      creditCode: "91310000MA1K123456",
      legalPerson: "张三",
      confidence: "high",
      message: "已识别营业执照信息，请核对后提交。",
    });
  });

  it("requires manual completion when mandatory fields are missing or malformed", () => {
    const result = normalizeLicenseOcrOutput({ companyName: "企伴", creditCode: "not-a-credit-code", legalPerson: "", confidence: 0.99 });
    expect(result.status).toBe("manual_required");
    expect(result.confidence).toBe("low");
  });

  it("uses manual entry fallback for a PDF license without issuing a vision request", async () => {
    const result = await recognizeLicenseDocument({ content: Buffer.from("%PDF-1.7"), mediaType: "application/pdf" });
    expect(result).toMatchObject({ status: "manual_required", confidence: "low" });
  });
});
