import { invokeLLM, listLLMModels } from "./_core/llm";

export type ContractRiskLevel = "high" | "medium" | "low" | "unknown";

export type ContractAnalysisResult = {
  status: "completed" | "manual_required" | "failed";
  confidence: number;
  summary: string;
  riskLevel: ContractRiskLevel;
  keyTerms: Array<{ label: string; value: string }>;
  riskPoints: Array<{ title: string; riskLevel: Exclude<ContractRiskLevel, "unknown">; clause: string; concern: string; recommendation: string }>;
  disclaimer: string;
  message: string;
};

const MAX_ANALYSIS_BYTES = 5 * 1024 * 1024;
const DISCLAIMER = "AI 初步分析，仅供参考，不构成法律意见。请由具备资质的法律专业人士结合完整事实与适用法律进行复核。";

const CONTRACT_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    confidence: { type: "number", minimum: 0, maximum: 1 },
    summary: { type: "string" },
    riskLevel: { type: "string", enum: ["high", "medium", "low", "unknown"] },
    keyTerms: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        properties: { label: { type: "string" }, value: { type: "string" } },
        required: ["label", "value"],
        additionalProperties: false,
      },
    },
    riskPoints: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          riskLevel: { type: "string", enum: ["high", "medium", "low"] },
          clause: { type: "string" },
          concern: { type: "string" },
          recommendation: { type: "string" },
        },
        required: ["title", "riskLevel", "clause", "concern", "recommendation"],
        additionalProperties: false,
      },
    },
  },
  required: ["confidence", "summary", "riskLevel", "keyTerms", "riskPoints"],
  additionalProperties: false,
} as const;

function asString(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maximum) : "";
}

function blankResult(status: "manual_required" | "failed", message: string): ContractAnalysisResult {
  return { status, confidence: 0, summary: "", riskLevel: "unknown", keyTerms: [], riskPoints: [], disclaimer: DISCLAIMER, message };
}

export function normalizeContractAnalysis(value: unknown): ContractAnalysisResult {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const confidence = typeof raw.confidence === "number" && Number.isFinite(raw.confidence) ? Math.max(0, Math.min(1, raw.confidence)) : 0;
  const riskLevel: ContractRiskLevel = raw.riskLevel === "high" || raw.riskLevel === "medium" || raw.riskLevel === "low" ? raw.riskLevel : "unknown";
  const keyTerms = Array.isArray(raw.keyTerms)
    ? raw.keyTerms.slice(0, 8).flatMap(item => {
        const term = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        const label = asString(term.label, 80);
        const termValue = asString(term.value, 800);
        return label && termValue ? [{ label, value: termValue }] : [];
      })
    : [];
  const riskPoints = Array.isArray(raw.riskPoints)
    ? raw.riskPoints.slice(0, 8).flatMap(item => {
        const point = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        const title = asString(point.title, 160);
        const clause = asString(point.clause, 1200);
        const concern = asString(point.concern, 1600);
        const recommendation = asString(point.recommendation, 1600);
        const pointRiskLevel: "high" | "medium" | "low" = point.riskLevel === "high" || point.riskLevel === "low" ? point.riskLevel : "medium";
        return title && concern ? [{ title, riskLevel: pointRiskLevel, clause, concern, recommendation }] : [];
      })
    : [];
  const summary = asString(raw.summary, 3000);
  const completed = confidence >= 0.7 && Boolean(summary || riskPoints.length || keyTerms.length);
  return {
    status: completed ? "completed" : "manual_required",
    confidence,
    summary,
    riskLevel: completed ? riskLevel : "unknown",
    keyTerms,
    riskPoints,
    disclaimer: DISCLAIMER,
    message: completed ? "AI 已生成合同风险初步分析，请结合完整合同文本和业务事实复核。" : "AI 无法可靠识别足够的合同条款，请人工核验原文件。",
  };
}

async function selectDocumentModel() {
  try {
    const models = await listLLMModels();
    const preferredModelIds = ["gemini-3-flash-preview", "gemini-3.1-pro-preview"];
    return preferredModelIds.find(modelId => models.data.some(model => model.id === modelId))
      ?? models.data.find(model => /gemini.*flash|gemini.*pro/i.test(model.id))?.id;
  } catch {
    return undefined;
  }
}

export async function analyzeBusinessContract(input: { content: Buffer; mediaType: string; contractTitle: string; contractType?: string | null }): Promise<ContractAnalysisResult> {
  if (!input.content.length) return blankResult("manual_required", "合同文件为空，请重新上传或人工核验。");
  if (input.content.length > MAX_ANALYSIS_BYTES) return blankResult("manual_required", "合同文件超过自动分析上限，请人工核验。");
  if (!['image/jpeg', 'image/png', 'application/pdf'].includes(input.mediaType)) return blankResult("manual_required", "当前合同格式不支持自动分析，请人工核验。");
  try {
    const fileData = `data:${input.mediaType};base64,${input.content.toString("base64")}`;
    const documentPart = input.mediaType === "application/pdf"
      ? { type: "file_url" as const, file_url: { url: fileData, mime_type: "application/pdf" as const } }
      : { type: "image_url" as const, image_url: { url: fileData, detail: "high" as const } };
    const response = await invokeLLM({
      model: await selectDocumentModel(),
      maxTokens: 1800,
      messages: [
        { role: "system", content: "你是业务合同条款风险识别助手。仅依据文件中清晰可见的条款，准确概述并标记需要复核的风险点；不得编造缺失条款、断言合同无效、提供确定法律结论或替代律师意见。风险点需指出条款依据或明确写明未见约定。" },
        { role: "user", content: [
          { type: "text", text: `请对这份客户自主上传的业务合同做初步风险识别。合同名称：${input.contractTitle}；合同类型：${input.contractType || "未填写"}。请提取不超过 8 条关键条款，识别不超过 8 个与付款、交付、验收、违约、责任限制、知识产权、保密、争议解决、期限/解除等相关的风险点。没有明确条款时返回空字符串或空数组。` },
          documentPart,
        ] },
      ],
      outputSchema: { name: "business_contract_risk_analysis", strict: true, schema: CONTRACT_ANALYSIS_SCHEMA },
    });
    const content = response.choices[0]?.message.content;
    if (typeof content !== "string") return blankResult("manual_required", "未获得可用的 AI 分析结果，请人工核验原文件。");
    return normalizeContractAnalysis(JSON.parse(content));
  } catch (error) {
    console.warn("[ContractAnalysis] AI analysis unavailable; manual review required", error);
    return blankResult("failed", "AI 分析暂时不可用，合同已保存，您可稍后重试或请专业人士人工核验。");
  }
}
