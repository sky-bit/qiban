import { invokeLLM, listLLMModels } from "./_core/llm";

export type LicenseOcrResult = {
  status: "recognized" | "manual_required";
  companyName: string;
  creditCode: string;
  legalPerson: string;
  confidence: "high" | "low";
  message: string;
};

type RawOcrFields = {
  companyName: string;
  creditCode: string;
  legalPerson: string;
  confidence: number;
};

const LICENSE_OCR_SCHEMA = {
  type: "object",
  properties: {
    companyName: { type: "string" },
    creditCode: { type: "string" },
    legalPerson: { type: "string" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
  required: ["companyName", "creditCode", "legalPerson", "confidence"],
  additionalProperties: false,
} as const;

function normalizeText(value: unknown, maximumLength: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maximumLength) : "";
}

function normalizeCreditCode(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 18) : "";
}

/** Applies deterministic field rules after a model response; the UI must still let a user confirm or correct every value. */
export function normalizeLicenseOcrOutput(value: unknown): LicenseOcrResult {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<RawOcrFields>;
  const companyName = normalizeText(raw.companyName, 200);
  const creditCode = normalizeCreditCode(raw.creditCode);
  const legalPerson = normalizeText(raw.legalPerson, 50);
  const modelConfidence = typeof raw.confidence === "number" && Number.isFinite(raw.confidence) ? raw.confidence : 0;
  const hasRequiredFields = companyName.length >= 2 && /^[0-9A-Z]{18}$/.test(creditCode);
  const confidence = hasRequiredFields && modelConfidence >= 0.85 ? "high" : "low";

  if (!hasRequiredFields) {
    return {
      status: "manual_required",
      companyName,
      creditCode,
      legalPerson,
      confidence: "low",
      message: "未能可靠提取企业名称和统一社会信用代码，请手工核对并填写。",
    };
  }

  return {
    status: "recognized",
    companyName,
    creditCode,
    legalPerson,
    confidence,
    message: confidence === "high" ? "已识别营业执照信息，请核对后提交。" : "已提取部分营业执照信息，建议逐项核对后提交。",
  };
}

function manualFallback(message: string): LicenseOcrResult {
  return { status: "manual_required", companyName: "", creditCode: "", legalPerson: "", confidence: "low", message };
}

async function selectVisionModel(): Promise<string | undefined> {
  try {
    const catalog = await listLLMModels();
    return catalog.data.find(model => /gemini.*flash|vision/i.test(model.id))?.id;
  } catch {
    // The helper can still use its configured default model; recognition failure is handled by a manual fallback.
    return undefined;
  }
}

export async function recognizeLicenseDocument(input: { content: Buffer; mediaType: string }): Promise<LicenseOcrResult> {
  if (input.mediaType === "application/pdf") {
    return manualFallback("当前自动识别仅支持营业执照图片；PDF 文件已安全保存，请手工填写企业信息。");
  }
  if (input.mediaType !== "image/jpeg" && input.mediaType !== "image/png") {
    return manualFallback("不支持识别此文件类型，请手工填写企业信息。");
  }
  if (!input.content.length) return manualFallback("营业执照文件为空，请重新上传或手工填写企业信息。");

  try {
    const response = await invokeLLM({
      model: await selectVisionModel(),
      maxTokens: 500,
      messages: [
        {
          role: "system",
          content: "你是中国营业执照字段提取服务。仅转录图像上明确可见的文字；绝不猜测、补全或编造。无法辨认时使用空字符串，并给出 0 到 1 的识别置信度。",
        },
        {
          role: "user",
          content: [
            { type: "text", text: "请从该营业执照中提取企业名称、统一社会信用代码和法定代表人。只返回符合指定 JSON Schema 的结构化结果。" },
            { type: "image_url", image_url: { url: `data:${input.mediaType};base64,${input.content.toString("base64")}`, detail: "high" } },
          ],
        },
      ],
      outputSchema: { name: "business_license_fields", strict: true, schema: LICENSE_OCR_SCHEMA },
    });
    const content = response.choices[0]?.message.content;
    if (typeof content !== "string") return manualFallback("未获得可用的识别结果，请手工填写企业信息。");
    return normalizeLicenseOcrOutput(JSON.parse(content));
  } catch (error) {
    console.warn("[LicenseOCR] Recognition unavailable; user must enter fields manually", error);
    return manualFallback("营业执照识别暂时不可用，您仍可手工填写并提交企业信息。");
  }
}
