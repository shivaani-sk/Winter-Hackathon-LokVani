import type { ChatMessage } from "../components/MessageBubble.tsx";
import { translate, type TextKey } from "../i18n.ts";
import {
  analyzeDocuments,
  errorText,
  sendChatMessage,
  uploadDocument,
  type AnalyzeDocumentsResponse,
  type LanguageCode,
} from "../services/api.ts";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

const LANGUAGE_NAMES: Record<LanguageCode, string> = {
  en: "English",
  ta: "Tamil",
  te: "Telugu",
  kn: "Kannada",
  ml: "Malayalam",
  hi: "Hindi",
  bn: "Bengali",
};

export type ChatFileResult = Omit<ChatMessage, "from">;

export function validateUploadFile(file: File): TextKey | null {
  if (file.size === 0) return "err_EMPTY_FILE";
  if (file.size > MAX_BYTES) return "err_FILE_TOO_LARGE";
  const extOk = /\.(pdf|jpe?g|png)$/i.test(file.name);
  if (!ALLOWED_MIME_TYPES.has(file.type) && !extOk) return "err_UNSUPPORTED_FILE_TYPE";
  return null;
}

function formatFallbackSummary(
  analysis: AnalyzeDocumentsResponse,
  language: LanguageCode
): ChatFileResult {
  const t = (key: TextKey) => translate(language, key);
  const doc = analysis.documents[0];
  const type = doc?.document_type ?? "unknown";
  const lines: string[] = [`${t("extracted_from")}: ${t(`doc_${type}`)}`];

  if (doc?.name) {
    const label = t(doc.name_role === "family_head" ? "name_family_head" : "name_detected");
    lines.push(`${label}: ${doc.name}`);
  }
  if (doc?.text) lines.push("", doc.text.trim());
  lines.push("", t("no_rewrite"));

  const checklist = analysis.checklist.map(
    (item) => `${item.label} — ${t(`status_${item.status}`)}`
  );

  return {
    text: lines.join("\n"),
    intent: analysis.service_id,
    guidance: checklist.length ? { documents: checklist, steps: [] } : null,
    sources: [],
    verified: false,
    extractedText: doc?.text,
    documentType: type,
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
    const docType = doc?.document_type ?? "unknown";

    // Ask the chat/AI endpoint to read and rewrite the masked text in the user's language.
    try {
      const targetLangName = LANGUAGE_NAMES[language];
      const prompt = [
        `Please read this extracted ${translate("en", `doc_${docType}`)} text and rewrite/explain it clearly in ${targetLangName}:`,
        "",
        extracted.slice(0, 3500),
      ].join("\n");

      const chatRes = await sendChatMessage({
        message: prompt,
        language,
        session_id: sessionId,
        task: "explain_document",
      });

      return {
        text: chatRes.response || extracted,
        intent: chatRes.intent ?? analysis.service_id,
        guidance: chatRes.guidance,
        sources: Array.isArray(chatRes.sources) ? chatRes.sources : [],
        verified: chatRes.verified,
        extractedText: extracted,
        documentType: docType,
        fromDataset: true,
        introOnly: chatRes.provider === "guidance",
      };
    } catch {
      return formatFallbackSummary(analysis, language);
    }
  } catch (err) {
    return {
      text: "",
      textKey: errorText(err, "err_read"),
      intent: null,
      guidance: null,
      sources: [],
      isError: true,
    };
  }
}
