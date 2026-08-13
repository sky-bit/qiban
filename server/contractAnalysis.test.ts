import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invokeLLM: vi.fn(), listLLMModels: vi.fn() }));

vi.mock("./_core/llm", () => mocks);

import { analyzeBusinessContract, normalizeContractAnalysis } from "./contractAnalysis";

describe("business contract analysis", () => {
  beforeEach(() => {
    mocks.invokeLLM.mockReset();
    mocks.listLLMModels.mockReset();
    mocks.listLLMModels.mockResolvedValue({ data: [{ id: "gemini-3-flash-preview" }] });
  });

  it("normalizes a usable structured risk result and retains the legal disclaimer", () => {
    const result = normalizeContractAnalysis({
      confidence: 0.84,
      summary: "付款节点和验收标准需要进一步核验。",
      riskLevel: "high",
      keyTerms: [{ label: "付款", value: "验收后 90 日付款" }],
      riskPoints: [{ title: "付款周期较长", riskLevel: "high", clause: "验收后 90 日", concern: "可能影响现金流。", recommendation: "建议约定分期或逾期责任。" }],
    });

    expect(result.status).toBe("completed");
    expect(result.riskLevel).toBe("high");
    expect(result.riskPoints).toHaveLength(1);
    expect(result.disclaimer).toContain("不构成法律意见");
  });

  it("falls back safely when the AI service is unavailable", async () => {
    mocks.invokeLLM.mockRejectedValue(new Error("model unavailable"));
    const result = await analyzeBusinessContract({ content: Buffer.from("%PDF-1.4 minimal"), mediaType: "application/pdf", contractTitle: "测试合同" });

    expect(result.status).toBe("failed");
    expect(result.confidence).toBe(0);
    expect(result.message).toContain("暂时不可用");
    expect(result.disclaimer).toContain("不构成法律意见");
  });

  it("uses the preferred document model and sends PDF content with a strict output schema", async () => {
    mocks.invokeLLM.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ confidence: 0.8, summary: "已提取付款条款。", riskLevel: "medium", keyTerms: [], riskPoints: [] }) } }] });
    const result = await analyzeBusinessContract({ content: Buffer.from("%PDF-1.4 minimal"), mediaType: "application/pdf", contractTitle: "测试合同" });

    expect(result.status).toBe("completed");
    expect(mocks.invokeLLM).toHaveBeenCalledWith(expect.objectContaining({
      model: "gemini-3-flash-preview",
      maxTokens: 1800,
      outputSchema: expect.objectContaining({ strict: true }),
      messages: expect.arrayContaining([expect.objectContaining({ content: expect.arrayContaining([expect.objectContaining({ type: "file_url" })]) })]),
    }));
  });
});
