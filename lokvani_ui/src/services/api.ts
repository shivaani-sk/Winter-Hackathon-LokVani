// Centralized API client for LokVani frontend (Person 1).
// Base URL comes from Vite env; never put API keys or secrets in VITE_* variables.
// Endpoint contracts follow the team workflow PDF and shared/api-contract-documents.md.

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export type LanguageCode = "en" | "ta" | "hi" | "bn";

export interface ApiErrorPayload {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export const DOCUMENT_ERROR_MESSAGES: Record<string, string> = {
  EMPTY_FILE: "This file is empty. Please choose another file.",
  DOCUMENT_NOT_FOUND: "A document expired or wasn’t found. Please upload it again.",
  SERVICE_NOT_FOUND: "This service isn’t supported yet.",
  FILE_TOO_LARGE: "File exceeds the 5 MB limit. Please upload a smaller file.",
  TOO_MANY_PAGES: "PDF has more than 5 pages. Please upload 5 pages or fewer.",
  IMAGE_TOO_LARGE: "This image has too many pixels. Please try a smaller photo.",
  UNSUPPORTED_FILE_TYPE: "Only PDF, JPG, and PNG files are supported.",
  INVALID_REQUEST: "Please check your inputs and try again.",
  FILE_DAMAGED: "This file appears damaged and couldn’t be opened.",
  PASSWORD_PROTECTED: "Remove the password from this PDF and upload it again.",
  NO_TEXT_FOUND: "No readable text was found. Try a clearer photo or scan.",
  EXTRACTION_FAILED: "Text couldn’t be extracted from this file.",
  OCR_UNAVAILABLE: "Image text reading (OCR) isn’t configured on the server yet.",
  STORAGE_FULL: "Server storage is temporarily full. Please try again shortly.",
};

export function getFriendlyErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return DOCUMENT_ERROR_MESSAGES[error.code] ?? error.message ?? fallback;
  }
  if (error instanceof TypeError) {
    return "Can’t reach the LokVani server. Make sure the backend is running on " + API_BASE_URL + ".";
  }
  return fallback;
}

// --- Services (Person 3: GET /api/v1/services) ---

export interface ServiceItem {
  id: string;
  name: string;
  department: string;
  state: string;
  service_code: string;
  verified: boolean;
}

export interface ServicesResponse {
  success: true;
  services: ServiceItem[];
}

// --- Chat & Voice (Person 2: POST /api/v1/assistant/chat, /voice) ---

export interface GuidanceSource {
  title: string;
  url: string;
}

export interface GuidanceBlock {
  documents: string[];
  steps: string[];
}

export interface ChatRequest {
  message: string;
  language: LanguageCode;
  session_id: string;
}

export interface ChatResponse {
  success: true;
  response: string;
  language: string;
  intent: string | null;
  guidance: GuidanceBlock | null;
  sources: GuidanceSource[];
  verified: boolean;
}

export interface VoiceResponse {
  success?: boolean;
  transcript?: string;
  response?: string;
  language?: string;
  intent?: string | null;
  guidance?: GuidanceBlock | null;
  sources?: GuidanceSource[];
  verified?: boolean;
  audio_url?: string;
  audio_base64?: string;
}

// --- Documents (Person 3: POST /api/v1/documents/upload, /analyze) ---

export type DocumentType =
  | "aadhaar"
  | "voter_id"
  | "family_card"
  | "salary_certificate"
  | "income_certificate"
  | "self_declaration"
  | "unknown";

export type NameRole = "holder" | "family_head" | null;
export type ChecklistStatus = "found" | "missing" | "check_manually";
export type NameCheckStatus =
  | "match"
  | "minor_difference"
  | "possible_mismatch"
  | "cannot_compare";

export interface UploadDocumentResponse {
  success: true;
  document_id: string;
  file_type: string;
  size_bytes: number;
  expires_in_seconds: number;
}

export interface AnalyzeDocumentsRequest {
  document_ids: string[];
  service_id: string;
  language: LanguageCode;
  applicant_name?: string;
}

export interface AnalyzedDocument {
  document_id: string;
  document_type: DocumentType;
  name: string | null;
  name_role: NameRole;
  text: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  required: boolean;
  status: ChecklistStatus;
}

export interface NameCheckItem {
  first: string;
  second: string;
  first_name: string;
  second_name: string;
  status: NameCheckStatus;
  reason: string;
}

export interface AnalyzeDocumentsResponse {
  success: true;
  service_id: string;
  documents: AnalyzedDocument[];
  checklist: ChecklistItem[];
  name_checks: NameCheckItem[];
}

// --- Internal helpers ---

async function parseError(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as Partial<ApiErrorPayload>;
    if (data?.error?.code || data?.error?.message) {
      return new ApiError(
        response.status,
        data.error.code || `HTTP_${response.status}`,
        data.error.message || `Request failed (${response.status}).`
      );
    }
  } catch {
    // Non-JSON error body
  }
  return new ApiError(
    response.status,
    `HTTP_${response.status}`,
    `Request failed with status ${response.status}.`
  );
}

export type ApiFetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

let customFetch: ApiFetchImpl | null = null;

/**
 * Allows the Chrome extension content script to proxy API calls through its
 * MV3 background service worker (avoiding mixed-content/CSP blocks on HTTPS
 * government portals) while keeping the web app on standard fetch.
 */
export function setApiFetch(impl: ApiFetchImpl | null): void {
  customFetch = impl;
}

async function doFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = `${API_BASE_URL}${path}`;
  return customFetch ? customFetch(url, init) : fetch(url, init);
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await doFetch(path, init);
  if (!response.ok) {
    throw await parseError(response);
  }
  return (await response.json()) as T;
}

// --- Public API functions ---

export async function checkHealth(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await doFetch("/api/v1/health", { signal });
    return response.ok;
  } catch {
    return false;
  }
}

export async function getServices(
  language: LanguageCode,
  signal?: AbortSignal
): Promise<ServiceItem[]> {
  const data = await requestJson<ServicesResponse>(
    `/api/v1/services?language=${encodeURIComponent(language)}`,
    { signal }
  );
  return Array.isArray(data.services) ? data.services : [];
}

export async function sendChatMessage(
  payload: ChatRequest
): Promise<ChatResponse> {
  return requestJson<ChatResponse>("/api/v1/assistant/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

function extractStreamDelta(rawLine: string): string {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed === "[DONE]") return "";
  try {
    const parsed = JSON.parse(trimmed) as {
      delta?: string;
      token?: string;
      text?: string;
      response?: string;
      reply?: string;
    };
    return (
      parsed.delta ??
      parsed.token ??
      parsed.text ??
      parsed.response ??
      parsed.reply ??
      ""
    );
  } catch {
    return trimmed;
  }
}

/**
 * Calls POST /api/v1/assistant/chat and emits progressive text chunks via
 * `onChunk`. Handles true SSE / chunked text streams from the backend when
 * available, and falls back smoothly to progressive reveal for standard JSON
 * responses so the assistant reply streams visibly in both modes.
 */
export async function streamChatMessage(
  payload: ChatRequest,
  options: {
    onChunk: (partialText: string) => void;
    signal?: AbortSignal;
  }
): Promise<ChatResponse> {
  const { onChunk, signal } = options;
  const response = await doFetch("/api/v1/assistant/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream, application/json",
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream") && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let accumulated = "";
    let finalMeta: Partial<ChatResponse> = {};

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payloadText = line.slice(5).trim();
        if (!payloadText || payloadText === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payloadText) as Partial<ChatResponse> & {
            delta?: string;
            token?: string;
            done?: boolean;
          };
          if (parsed.delta || parsed.token) {
            accumulated += parsed.delta ?? parsed.token ?? "";
            onChunk(accumulated);
          } else if (typeof parsed.response === "string" && !accumulated) {
            accumulated = parsed.response;
            onChunk(accumulated);
          }
          if (
            parsed.intent !== undefined ||
            parsed.guidance !== undefined ||
            parsed.sources !== undefined ||
            parsed.verified !== undefined
          ) {
            finalMeta = { ...finalMeta, ...parsed };
          }
        } catch {
          const piece = extractStreamDelta(payloadText);
          if (piece) {
            accumulated += piece;
            onChunk(accumulated);
          }
        }
      }
    }

    return {
      success: true,
      response: accumulated || (finalMeta.response ?? ""),
      language: finalMeta.language ?? payload.language,
      intent: finalMeta.intent ?? null,
      guidance: finalMeta.guidance ?? null,
      sources: Array.isArray(finalMeta.sources) ? finalMeta.sources : [],
      verified: Boolean(finalMeta.verified),
      provider: finalMeta.provider,
    };
  }

  // Standard JSON backend response: reveal progressively word-by-word
  const data = (await response.json()) as ChatResponse;
  const fullText = data.response ?? "";
  if (fullText.length > 0 && !signal?.aborted) {
    const tokens = fullText.match(/\S+\s*/g) ?? [fullText];
    const stepSize = tokens.length > 90 ? 4 : tokens.length > 45 ? 2 : 1;
    let built = "";
    for (let i = 0; i < tokens.length; i += stepSize) {
      if (signal?.aborted) break;
      built += tokens.slice(i, i + stepSize).join("");
      onChunk(built);
      await wait(stepSize > 2 ? 22 : 28, signal);
    }
    onChunk(fullText);
  }
  return data;
}

export async function sendVoiceMessage(
  audio: Blob,
  language: LanguageCode,
  sessionId: string
): Promise<VoiceResponse> {
  const formData = new FormData();
  const ext = audio.type.includes("wav")
    ? "wav"
    : audio.type.includes("ogg")
      ? "ogg"
      : audio.type.includes("mp4")
        ? "m4a"
        : "webm";
  formData.append("audio", audio, `voice-query.${ext}`);
  formData.append("language", language);
  formData.append("session_id", sessionId);

  return requestJson<VoiceResponse>("/api/v1/assistant/voice", {
    method: "POST",
    body: formData,
  });
}

export async function uploadDocument(
  file: File
): Promise<UploadDocumentResponse> {
  const formData = new FormData();
  formData.append("file", file);

  return requestJson<UploadDocumentResponse>("/api/v1/documents/upload", {
    method: "POST",
    body: formData,
  });
}

export async function analyzeDocuments(
  payload: AnalyzeDocumentsRequest
): Promise<AnalyzeDocumentsResponse> {
  return requestJson<AnalyzeDocumentsResponse>("/api/v1/documents/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
