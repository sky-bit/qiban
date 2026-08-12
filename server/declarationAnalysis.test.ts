import { describe, expect, it, vi } from "vitest";

const llmMocks = vi.hoisted(() => ({ invokeLLM: vi.fn(), listLLMModels: vi.fn() }));
vi.mock("./_core/llm", () => llmMocks);

import { analyzeDeclarationDocument, normalizeDeclarationAnalysis } from "./declarationAnalysis";

describe("declaration analysis confidence and fallback", () => {
  it("returns a reviewable analysis only when confidence and a key declaration field are present", () => {
    const result = normalizeDeclarationAnalysis({
      confidence: 0.91,
      summary: "申报数据完整。",
      period: "2026-07",
      taxType: "增值税",
      revenue: 100000,
      cost: 60000,
      taxPayable: 3000,
      suggestions: [{ title: "核对进项票", content: "核对已取得的进项发票。", priority: "medium" }],
    });
    expect(result.status).toBe("completed");
    expect(result.suggestions).toHaveLength(1);
  });

  it("requires manual review when fields are visible but confidence is low", () => {
    const result = normalizeDeclarationAnalysis({ confidence: 0.4, summary: "模糊", period: "2026-07", taxType: "", revenue: null, cost: null, taxPayable: null, suggestions: [] });
    expect(result.status).toBe("manual_required");
  });

  it("falls back to manual processing after an AI-service failure", async () => {
    llmMocks.listLLMModels.mockResolvedValueOnce({ data: [] });
    llmMocks.invokeLLM.mockRejectedValueOnce(new Error("model unavailable"));
    await expect(analyzeDeclarationDocument({ content: Buffer.from([0xff, 0xd8, 0xff]), mediaType: "image/jpeg", expectedPeriod: "2026-07", documentType: "vat_return" })).resolves.toMatchObject({ status: "failed", confidence: 0 });
  });
});
