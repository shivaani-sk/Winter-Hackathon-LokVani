import { LANGUAGES, useText } from "../i18n.ts";
import type { LanguageCode } from "../services/api.ts";

interface LanguagePickerProps {
  language: LanguageCode;
  onChange: (language: LanguageCode) => void;
}

export default function LanguagePicker({ language, onChange }: LanguagePickerProps) {
  const t = useText();
  return (
    <label className="lang-picker">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <path d="M2 12h20" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
      <select
        aria-label={t("language")}
        value={language}
        onChange={(e) => onChange(e.target.value as LanguageCode)}
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
