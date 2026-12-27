import { useRef, type ChangeEvent, type FormEvent } from "react";
import { useText, type TextKey } from "../i18n.ts";
import MicButton from "./MicButton.tsx";

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onFileSelected: (file: File) => void;
  onVoiceRecorded: (audio: Blob) => void;
  onVoiceError: (message: TextKey) => void;
  disabled?: boolean;
  voiceError?: TextKey | "";
  compact?: boolean;
}

export default function ChatComposer({
  value,
  onChange,
  onSubmit,
  onFileSelected,
  onVoiceRecorded,
  onVoiceError,
  disabled = false,
  voiceError = "",
  compact = false,
}: ChatComposerProps) {
  const t = useText();
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit();
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onFileSelected(file);
  }

  return (
    <form className={compact ? "ask-wrap ask-wrap-compact" : "ask-wrap"} onSubmit={handleSubmit}>
      {voiceError && (
        <p className="voice-error" role="alert">
          {t(voiceError)}
        </p>
      )}
      <div className="ask">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,image/jpeg,image/png"
          hidden
          onChange={handleFileChange}
        />
        <button
          type="button"
          className="btn-attach"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t("attach")}
          title={t("attach")}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>

        <MicButton
          disabled={disabled}
          onRecorded={onVoiceRecorded}
          onError={onVoiceError}
        />

        <input
          aria-label={t("your_question")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t(compact ? "composer_placeholder_short" : "composer_placeholder")}
        />

        <button
          type="submit"
          className="btn-send"
          disabled={!value.trim() || disabled}
          aria-label={t("send")}
        >
          {!compact && <span>{t("send")}</span>}
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m22 2-7 20-4-9-9-4Z" />
            <path d="M22 2 11 13" />
          </svg>
        </button>
      </div>
      {!compact && (
        <p className="ask-hint">
          {t("composer_hint")}
        </p>
      )}
    </form>
  );
}
