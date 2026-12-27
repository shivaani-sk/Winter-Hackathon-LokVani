import {
  analyzeDocuments,
  getFriendlyErrorMessage,
  sendChatMessage,
  uploadDocument,
  type AnalyzedDocument,
  type AnalyzeDocumentsResponse,
  type GuidanceBlock,
  type GuidanceSource,
  type LanguageCode,
} from "../services/api.ts";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export const LANGUAGE_NAMES: Record<LanguageCode, string> = {
  en: "English",
  ta: "Tamil",
  hi: "Hindi",
  bn: "Bengali",
};

const DOC_TYPE_FRIENDLY: Record<AnalyzedDocument["document_type"], string> = {
  aadhaar: "Aadhaar card",
  voter_id: "Voter ID",
  family_card: "Family / Ration card",
  salary_certificate: "Salary certificate",
  income_certificate: "Income certificate",
  self_declaration: "Self-declaration",
  unknown: "Document",
};

export interface ChatFileResult {
  text: string;
  intent: string | null;
  guidance: GuidanceBlock | null;
  sources: GuidanceSource[];
  verified?: boolean;
  isError?: boolean;
  extractedText?: string;
  documentType?: string;
}

export function validateUploadFile(file: File): string | null {
  if (file.size === 0) return "This file is empty. Please choose another file.";
  if (file.size > MAX_BYTES) return "File exceeds the 5 MB limit. Please upload a smaller file.";
  const extOk = /\.(pdf|jpe?g|png)$/i.test(file.name);
  if (!ALLOWED_MIME_TYPES.has(file.type) && !extOk) {
    return "Only PDF, JPG, and PNG files are supported.";
  }
  return null;
}

function formatFallbackSummary(
  analysis: AnalyzeDocumentsResponse,
  language: LanguageCode,
  note: string
): ChatFileResult {
  const doc = analysis.documents[0];
  const docLabel = doc ? DOC_TYPE_FRIENDLY[doc.document_type] ?? doc.document_type : "Document";
  const lines: string[] = [`Extracted from ${docLabel}:`];

  if (doc?.name) {
    lines.push(
      doc.name_role === "family_head"
        ? `Name on card (family head): ${doc.name}`
        : `Name detected: ${doc.name}`
    );
  }
  if (doc?.text) {
    lines.push("", doc.text.trim());
  }
  lines.push("", note);

  const missingOrFound = analysis.checklist.map(
    (item) => `${item.label} — ${item.status.replaceAll("_", " ")}`
  );

  return {
    text: lines.join("\n"),
    intent: analysis.service_id,
    guidance: missingOrFound.length
      ? { documents: missingOrFound, steps: [] }
      : null,
    sources: [],
    verified: false,
    extractedText: doc?.text,
    documentType: docLabel,
    ...(language !== "en" ? {} : {}),
  };
}

/**
 * Uploads a file via Person 3's /upload + /analyze endpoints, then requests a
 * plain-language rewrite in the user's selected language via /assistant/chat.
 * Falls back cleanly to the masked extracted text if the chat API is offline.
 */
export async function extractAndRewriteDocument(
  file: File,
  options: {
    language: LanguageCode;
    serviceId?: string;
    sessionId: string;
    applicantName?: string;
  }
): Promise<ChatFileResult> {
  const { language, serviceId = "income_certificate", sessionId, applicantName } = options;

  try {
    const uploaded = await uploadDocument(file);
    const analysis = await analyzeDocuments({
      document_ids: [uploaded.document_id],
      service_id: serviceId,
      language,
      applicant_name: applicantName?.trim() || undefined,
    });

    const doc = analysis.documents[0];
    const extracted = doc?.text?.trim() ?? "";
    const docLabel = doc ? DOC_TYPE_FRIENDLY[doc.document_type] ?? doc.document_type : "Document";

    // Ask the chat/AI endpoint to read and rewrite the masked text in the user's language.
    try {
      const targetLangName = LANGUAGE_NAMES[language];
      const prompt = [
        `Please read this extracted ${docLabel} text and rewrite/explain it clearly in ${targetLangName}:`,
        "",
        extracted.slice(0, 3500),
      ].join("\n");

      const chatRes = await sendChatMessage({
        message: prompt,
        language,
        session_id: sessionId,
      });

      return {
        text: chatRes.response || extracted,
        intent: chatRes.intent ?? analysis.service_id,
        guidance: chatRes.guidance,
        sources: Array.isArray(chatRes.sources) ? chatRes.sources : [],
        verified: chatRes.verified,
        extractedText: extracted,
        documentType: docLabel,
      };
    } catch {
      return formatFallbackSummary(
        analysis,
        language,
        `Showing the extracted masked text above. Connect the chat AI API to automatically rewrite it in ${LANGUAGE_NAMES[language]}.`
      );
    }
  } catch (err) {
    return {
      text: getFriendlyErrorMessage(
        err,
        "Couldn’t upload or read this document right now."
      ),
      intent: null,
      guidance: null,
      sources: [],
      isError: true,
    };
  }
}
