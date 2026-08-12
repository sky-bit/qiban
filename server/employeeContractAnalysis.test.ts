import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invokeLLM: vi.fn(), listLLMModels: vi.fn() }));
vi.mock("./_core/llm", () => mocks);

import { analyzeEmployeeContract, normalizeEmployeeContractAnalysis } from "./employeeContractAnalysis";

describe("employee contract analysis", () => {
  beforeEach(() => {
    mocks.invokeLLM.mockReset();
    mocks.listLLMModels.mockReset();
    mocks.listLLMModels.mockResolvedValue({ data: [{ id: "gemini-3-flash-preview" }] });
  });

  it("normalizes contract compensation and term findings with an explicit non-realtime disclaimer", () => {
    const result = normalizeEmployeeContractAnalysis({
      confidence: 0.82,
      summary: "合同约定固定月薪，期限与试用期需要结合原文复核。",
      contractPay: "税前月薪 20,000 元",
      compensationNotes: "未见明确奖金计算口径。",
      indicativeMarketRange: "基于岗位、城市和年限的非实时参考，需结合近期招聘数据核验。",
      marketBasis: "岗位与城市信息有限，未使用实时市场数据。",
      contractPeriod: "2026-01-01 至 2028-12-31",
      probationPeriod: "6 个月",
      renewalOrTermination: "需核验续签和解除通知条款。",
      findings: [{ title: "奖金口径", priority: "medium", content: "建议明确绩效奖金条件和发放周期。" }],
    });

    expect(result.status).toBe("completed");
    expect(result.compensation.contractPay).toContain("20,000");
    expect(result.term.contractPeriod).toContain("2028");
    expect(result.disclaimer).toContain("非实时市场调研数据");
  });

  it("returns a safe failed result when the AI service is unavailable", async () => {
    mocks.invokeLLM.mockRejectedValue(new Error("model unavailable"));
    const result = await analyzeEmployeeContract({ content: Buffer.from("%PDF-1.4 minimal"), mediaType: "application/pdf", jobTitle: "产品经理", city: "上海", experienceYears: 5, employmentType: "full_time" });

    expect(result.status).toBe("failed");
    expect(result.confidence).toBe(0);
    expect(result.message).toContain("暂时不可用");
  });
});
