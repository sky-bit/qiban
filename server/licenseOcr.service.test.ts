import { describe, expect, it, vi } from "vitest";

const llmMocks = vi.hoisted(() => ({ invokeLLM: vi.fn(), listLLMModels: vi.fn() }));

vi.mock("./_core/llm", () => llmMocks);

import { recognizeLicenseDocument } from "./licenseOcr";

describe("business license OCR service", () => {
  it("converts a structured vision response into a high-confidence form-fill result", async () => {
    llmMocks.listLLMModels.mockResolvedValueOnce({ data: [{ id: "gemini-vision-test" }] });
    llmMocks.invokeLLM.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ companyName: "企伴科技（上海）有限公司", creditCode: "91310000MA1K123456", legalPerson: "张三", confidence: 0.95 }) } }],
    });

    await expect(recognizeLicenseDocument({ content: Buffer.from([0x89, 0x50, 0x4e, 0x47]), mediaType: "image/png" })).resolves.toMatchObject({
      status: "recognized",
      confidence: "high",
      companyName: "企伴科技（上海）有限公司",
      creditCode: "91310000MA1K123456",
    });
    expect(llmMocks.invokeLLM).toHaveBeenCalledWith(expect.objectContaining({ model: "gemini-vision-test", outputSchema: expect.any(Object) }));
  });

  it("falls back to manual entry if the vision service fails", async () => {
    llmMocks.listLLMModels.mockResolvedValueOnce({ data: [] });
    llmMocks.invokeLLM.mockRejectedValueOnce(new Error("upstream unavailable"));

    await expect(recognizeLicenseDocument({ content: Buffer.from([0xff, 0xd8, 0xff]), mediaType: "image/jpeg" })).resolves.toMatchObject({
      status: "manual_required",
      confidence: "low",
    });
  });
});
