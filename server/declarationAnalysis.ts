import { invokeLLM, listLLMModels } from "./_core/llm";

export type DeclarationAnalysisResult = {
  status: "completed" | "manual_required" | "failed";
  confidence: number;
  summary: string;
  extracted: {
    period: string;
    taxType: string;
    revenue: number | null;
    cost: number | null;
    taxPayable: number | null;
  };
  suggestions: Array<{ title: string; content: string; priority: "high" | "medium" | "low" }>;
  message: string;
};

const MAX_ANALYSIS_BYTES = 5 * 1024 * 1024;

const DECLARATION_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    confidence: { type: "number", minimum: 0, maximum: 1 },
    summary: { type: "string" },
    period: { type: "string" },
    taxType: { type: "string" },
    revenue: { type: ["number", "null"] },
    cost: { type: ["number", "null"] },
    taxPayable: { type: ["number", "null"] },
    suggestions: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          content: { type: "string" },
          priority: { type: "string", enum: ["high", "medium", "low"] },
        },
        required: ["title", "content", "priority"],
        additionalProperties: false,
      },
    },
  },
  required: ["confidence", "summary", "period", "taxType", "revenue", "cost", "taxPayable", "suggestions"],
  additionalProperties: false,
} as const;

function blankResult(status: "manual_required" | "failed", message: string): DeclarationAnalysisResult {
  return {
    status,
    confidence: 0,
    summary: "",
    extracted: { period: "", taxType: "", revenue: null, cost: null, taxPayable: null },
    suggestions: [],
    message,
  };
}

function asString(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maximum) : "";
}

function asAmount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function normalizeDeclarationAnalysis(value: unknown): DeclarationAnalysisResult {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const confidence = typeof raw.confidence === "number" && Number.isFinite(raw.confidence) ? Math.min(1, Math.max(0, raw.confidence)) : 0;
  const period = asString(raw.period, 7);
  const taxType = asString(raw.taxType, 50);
  const suggestions = Array.isArray(raw.suggestions)
    ? raw.suggestions.slice(0, 5).flatMap(item => {
        const suggestion = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        const title = asString(suggestion.title, 200);
        const content = asString(suggestion.content, 2000);
        const priority: "high" | "medium" | "low" = suggestion.priority === "high" || suggestion.priority === "low" ? suggestion.priority : "medium";
        return title && content ? [{ title, content, priority }] : [];
      })
    : [];
  const result: DeclarationAnalysisResult = {
    status: confidence >= 0.8 && (period || taxType) ? "completed" : "manual_required",
    confidence,
    summary: asString(raw.summary, 4000),
    extracted: { period, taxType, revenue: asAmount(raw.revenue), cost: asAmount(raw.cost), taxPayable: asAmount(raw.taxPayable) },
    suggestions,
    message: confidence >= 0.8 && (period || taxType) ? "AI 已完成初步分析。请由代理记账人员核对并决定是否发布建议。" : "AI 无法可靠提取关键申报信息，请人工核验或手工录入财税建议。",
  };
  return result;
}

async function selectDocumentModel() {
  try {
    const models = await listLLMModels();
    return models.data.find(model => /gemini.*flash|gemini.*pro/i.test(model.id))?.id;
  } catch {
    return undefined;
  }
}

export async function analyzeDeclarationDocument(input: { content: Buffer; mediaType: string; expectedPeriod: string; documentType: string }): Promise<DeclarationAnalysisResult> {
  if (!input.content.length) return blankResult("manual_required", "申报文件为空，请重新上传或手工录入。");
  if (input.content.length > MAX_ANALYSIS_BYTES) return blankResult("manual_required", "申报文件超过自动分析上限，请由代理记账人员人工处理。");
  if (!["image/jpeg", "image/png", "application/pdf"].includes(input.mediaType)) return blankResult("manual_required", "当前文件格式不支持自动分析，请人工处理。");

  try {
    const fileData = `data:${input.mediaType};base64,${input.content.toString("base64")}`;
    const documentPart = input.mediaType === "application/pdf"
      ? { type: "file_url" as const, file_url: { url: fileData, mime_type: "application/pdf" as const } }
      : { type: "image_url" as const, image_url: { url: fileData, detail: "high" as const } };
    const response = await invokeLLM({
      model: await selectDocumentModel(),
      maxTokens: 1600,
      messages: [
        { role: "system", content: "你是代理记账机构的申报文件分析助手。只提取文件中明确可见的数值和文字；绝不编造、补全或替代专业判断。所有建议仅为待人工审核的草稿，不得声称已申报或已合规。" },
        { role: "user", content: [
          { type: "text", text: `请分析这份企业申报文件。预期申报期间：${input.expectedPeriod}；文件类型：${input.documentType}。请输出已识别期间、税种、营收、成本、应纳税额、简明摘要，以及不超过 5 条待人工审核的财税建议。无明确数据时返回空字符串或 null。` },
          documentPart,
        ] },
      ],
      outputSchema: { name: "declaration_analysis", strict: true, schema: DECLARATION_ANALYSIS_SCHEMA },
    });
    const content = response.choices[0]?.message.content;
    if (typeof content !== "string") return blankResult("manual_required", "未获得可用的 AI 分析结果，请人工处理。");
    return normalizeDeclarationAnalysis(JSON.parse(content));
  } catch (error) {
    console.warn("[DeclarationAnalysis] AI analysis unavailable; manual review required", error);
    return blankResult("failed", "AI 分析暂时不可用，申报文件已保存，请人工核验并录入财税建议。");
  }
}
