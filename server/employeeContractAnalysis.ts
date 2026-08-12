import { invokeLLM, listLLMModels } from "./_core/llm";

export type EmployeeContractAnalysisResult = {
  status: "completed" | "manual_required" | "failed";
  confidence: number;
  summary: string;
  compensation: { contractPay: string; compensationNotes: string; indicativeMarketRange: string; marketBasis: string };
  term: { contractPeriod: string; probationPeriod: string; renewalOrTermination: string };
  findings: Array<{ title: string; priority: "high" | "medium" | "low"; content: string }>;
  disclaimer: string;
  message: string;
};

const MAX_ANALYSIS_BYTES = 5 * 1024 * 1024;
const DISCLAIMER = "AI 初步分析，仅供参考，不构成法律、劳动用工、人力资源或薪酬专业意见；薪资参考并非实时市场调研数据。";

const EMPLOYEE_CONTRACT_SCHEMA = {
  type: "object",
  properties: {
    confidence: { type: "number", minimum: 0, maximum: 1 },
    summary: { type: "string" },
    contractPay: { type: "string" },
    compensationNotes: { type: "string" },
    indicativeMarketRange: { type: "string" },
    marketBasis: { type: "string" },
    contractPeriod: { type: "string" },
    probationPeriod: { type: "string" },
    renewalOrTermination: { type: "string" },
    findings: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        properties: { title: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low"] }, content: { type: "string" } },
        required: ["title", "priority", "content"],
        additionalProperties: false,
      },
    },
  },
  required: ["confidence", "summary", "contractPay", "compensationNotes", "indicativeMarketRange", "marketBasis", "contractPeriod", "probationPeriod", "renewalOrTermination", "findings"],
  additionalProperties: false,
} as const;

function asString(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maximum) : "";
}

function blankResult(status: "manual_required" | "failed", message: string): EmployeeContractAnalysisResult {
  return { status, confidence: 0, summary: "", compensation: { contractPay: "", compensationNotes: "", indicativeMarketRange: "", marketBasis: "" }, term: { contractPeriod: "", probationPeriod: "", renewalOrTermination: "" }, findings: [], disclaimer: DISCLAIMER, message };
}

export function normalizeEmployeeContractAnalysis(value: unknown): EmployeeContractAnalysisResult {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const confidence = typeof raw.confidence === "number" && Number.isFinite(raw.confidence) ? Math.max(0, Math.min(1, raw.confidence)) : 0;
  const findings = Array.isArray(raw.findings)
    ? raw.findings.slice(0, 6).flatMap(item => {
        const finding = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        const title = asString(finding.title, 160);
        const content = asString(finding.content, 1600);
        const priority: "high" | "medium" | "low" = finding.priority === "high" || finding.priority === "low" ? finding.priority : "medium";
        return title && content ? [{ title, content, priority }] : [];
      })
    : [];
  const summary = asString(raw.summary, 3000);
  const contractPay = asString(raw.contractPay, 500);
  const contractPeriod = asString(raw.contractPeriod, 500);
  const completed = confidence >= 0.7 && Boolean(summary || contractPay || contractPeriod || findings.length);
  return {
    status: completed ? "completed" : "manual_required",
    confidence,
    summary,
    compensation: {
      contractPay,
      compensationNotes: asString(raw.compensationNotes, 1600),
      indicativeMarketRange: asString(raw.indicativeMarketRange, 800),
      marketBasis: asString(raw.marketBasis, 1000),
    },
    term: { contractPeriod, probationPeriod: asString(raw.probationPeriod, 500), renewalOrTermination: asString(raw.renewalOrTermination, 1200) },
    findings,
    disclaimer: DISCLAIMER,
    message: completed ? "AI 已生成员工合同初步分析，请结合劳动合同全文、当地规则及实际岗位情况复核。" : "AI 无法可靠识别足够的员工合同信息，请人工核验原文件。",
  };
}

async function selectDocumentModel() {
  try {
    const models = await listLLMModels();
    return models.data.find(model => /gemini.*flash|gemini.*pro/i.test(model.id))?.id;
  } catch {
    return undefined;
  }
}

export async function analyzeEmployeeContract(input: { content: Buffer; mediaType: string; jobTitle: string; city?: string | null; experienceYears?: number | null; employmentType: string }): Promise<EmployeeContractAnalysisResult> {
  if (!input.content.length) return blankResult("manual_required", "员工合同文件为空，请重新上传或人工核验。");
  if (input.content.length > MAX_ANALYSIS_BYTES) return blankResult("manual_required", "员工合同文件超过自动分析上限，请人工核验。");
  if (!['image/jpeg', 'image/png', 'application/pdf'].includes(input.mediaType)) return blankResult("manual_required", "当前员工合同格式不支持自动分析，请人工核验。");
  try {
    const fileData = `data:${input.mediaType};base64,${input.content.toString("base64")}`;
    const documentPart = input.mediaType === "application/pdf"
      ? { type: "file_url" as const, file_url: { url: fileData, mime_type: "application/pdf" as const } }
      : { type: "image_url" as const, image_url: { url: fileData, detail: "high" as const } };
    const response = await invokeLLM({
      model: await selectDocumentModel(),
      maxTokens: 1800,
      messages: [
        { role: "system", content: "你是员工劳动合同信息整理与用工风险提示助手。只依据文件中清晰可见的条款提取薪资、福利、期限、试用期、续签与解除约定；不得编造条款、断言劳动关系合法性或提供确定法律结论。薪资市场部分必须明确为非实时、非权威的参考；资料不足时写明无法估算，不得虚构市场数字。" },
        { role: "user", content: [
          { type: "text", text: `请分析这份客户自主上传的员工合同。岗位：${input.jobTitle}；城市：${input.city || "未填写"}；工作年限：${input.experienceYears ?? "未填写"} 年；用工类型：${input.employmentType}。请提取合同薪资待遇、补充待遇、合同周期、试用期、续签或解除约定；并给出非实时、仅供参考的岗位薪资市场判断依据和范围描述。若无法可靠判断市场薪资，明确写“信息不足，无法估算”。输出不超过 6 条需要人工复核的提示。` },
          documentPart,
        ] },
      ],
      outputSchema: { name: "employee_contract_analysis", strict: true, schema: EMPLOYEE_CONTRACT_SCHEMA },
    });
    const content = response.choices[0]?.message.content;
    if (typeof content !== "string") return blankResult("manual_required", "未获得可用的 AI 分析结果，请人工核验原文件。");
    return normalizeEmployeeContractAnalysis(JSON.parse(content));
  } catch (error) {
    console.warn("[EmployeeContractAnalysis] AI analysis unavailable; manual review required", error);
    return blankResult("failed", "AI 分析暂时不可用，员工合同已保存，您可稍后重试或请专业人士人工核验。");
  }
}
