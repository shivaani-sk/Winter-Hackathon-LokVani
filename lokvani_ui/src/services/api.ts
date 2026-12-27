// Centralized API client for LokVani frontend (Person 1).
// Base URL comes from Vite env; never put API keys or secrets in VITE_* variables.
// Endpoint contracts follow the team workflow PDF and shared/api-contract-documents.md.

import { isTextKey, type TextKey } from "../i18n.ts";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export type LanguageCode = "en" | "ta" | "te" | "kn" | "ml" | "hi" | "bn";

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

/** Returns the key of the text to show for an error. */
export function errorText(error: unknown, fallback: TextKey): TextKey {
  if (error instanceof TypeError) return "err_network";
  const key = error instanceof ApiError ? `err_${error.code}` : "";
  return isTextKey(key) ? key : fallback;
}

// --- Services (Person 3: GET /api/v1/services) ---

export interface ServiceItem {
  id: string;
  name: string;
  department: string;
  state: string;
  service_code: string;
  verified: boolean;
  // Missing until the backend with these fields is deployed
  intro?: string;
  guidance?: GuidanceBlock;
  document_labels?: Record<string, string>;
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
  task?: "question" | "explain_document";
}

export interface ChatResponse {
  success: true;
  response: string;
  language: string;
  intent: string | null;
  guidance: GuidanceBlock | null;
  sources: GuidanceSource[];
  verified: boolean;
  provider?: string;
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
  provider?: string;
  audio_url?: string;
  audio_base64?: string | null;
  audio_mime_type?: string | null;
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
