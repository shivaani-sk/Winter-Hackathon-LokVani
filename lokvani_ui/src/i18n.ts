// The website's fixed texts. To add a language, copy a file in locales/, then
// add it here, to LanguageCode in services/api.ts and to utils/tts.ts.
import { createContext, useContext } from "react";
import { bn } from "./locales/bn.ts";
import { en, type Texts } from "./locales/en.ts";
import { hi } from "./locales/hi.ts";
import { kn } from "./locales/kn.ts";
import { ml } from "./locales/ml.ts";
import { ta } from "./locales/ta.ts";
import { te } from "./locales/te.ts";
import type { LanguageCode } from "./services/api.ts";

export type TextKey = keyof Texts;

const TEXTS: Record<LanguageCode, Texts> = { en, ta, te, kn, ml, hi, bn };

export const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ta", label: "தமிழ்" },
  { code: "te", label: "తెలుగు" },
  { code: "kn", label: "ಕನ್ನಡ" },
  { code: "ml", label: "മലയാളം" },
  { code: "hi", label: "हिन्दी" },
  { code: "bn", label: "বাংলা" },
];

export function translate(language: LanguageCode, key: TextKey): string {
  return TEXTS[language][key];
}

export function isTextKey(key: string): key is TextKey {
  return Object.hasOwn(en, key);
}

export const LanguageContext = createContext<LanguageCode>("en");

/** Returns t(key), which gives the text in the current language. */
export function useText(): (key: TextKey) => string {
  const language = useContext(LanguageContext);
  return (key) => translate(language, key);
}
