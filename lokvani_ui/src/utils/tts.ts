import { translate, type TextKey } from "../i18n.ts";
import type { LanguageCode } from "../services/api.ts";

export const SPEECH_LANG_MAP: Record<LanguageCode, string> = {
  en: "en-IN",
  ta: "ta-IN",
  te: "te-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  hi: "hi-IN",
  bn: "bn-IN",
};

export function isTtsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  window.speechSynthesis.cancel();
}

export function pickVoiceForLanguage(langTag: string): SpeechSynthesisVoice | null {
  if (!isTtsSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const normalized = langTag.toLowerCase();
  const base = normalized.split("-")[0];

  return (
    voices.find((v) => v.lang.toLowerCase() === normalized) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(base)) ??
    null
  );
}

export function speakText(
  text: string,
  language: LanguageCode,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (reason: TextKey) => void;
  }
): boolean {
  if (!isTtsSupported()) {
    callbacks?.onError?.("err_tts_unsupported");
    return false;
  }

  const trimmed = text.trim();
  if (!trimmed) return false;

  window.speechSynthesis.cancel();

  const langTag = SPEECH_LANG_MAP[language] ?? "en-IN";
  const utterance = new SpeechSynthesisUtterance(trimmed);
  utterance.lang = langTag;
  utterance.rate = 0.96;

  const matchedVoice = pickVoiceForLanguage(langTag);
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }

  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onend = () => callbacks?.onEnd?.();
  utterance.onerror = () => {
    callbacks?.onError?.("err_tts_failed");
  };

  window.speechSynthesis.speak(utterance);
  return true;
}

export function buildSpeechContent(
  language: LanguageCode,
  text: string,
  guidance?: { documents: string[]; steps: string[] } | null
): string {
  const parts: string[] = [];
  if (text.trim()) parts.push(text.trim());
  if (guidance?.documents?.length) {
    parts.push(`${translate(language, "required_documents")}: ${guidance.documents.join(". ")}.`);
  }
  if (guidance?.steps?.length) {
    parts.push(`${translate(language, "steps")}: ${guidance.steps.join(". ")}.`);
  }
  return parts.join(" ");
}
