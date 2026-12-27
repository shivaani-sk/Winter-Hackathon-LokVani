import { useRef, type ChangeEvent, type FormEvent } from "react";
import { motion } from "framer-motion";
import { Plus, Send } from "lucide-react";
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

  const sendDisabled = !value.trim() || disabled;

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
        <motion.button
          type="button"
          className="btn-attach"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          whileHover={disabled ? undefined : { scale: 1.07 }}
          whileTap={disabled ? undefined : { scale: 0.93 }}
          aria-label={t("attach")}
          title={t("attach")}
        >
          <Plus size={18} strokeWidth={2.1} aria-hidden="true" />
        </motion.button>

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

        <motion.button
          type="submit"
          className="btn-send"
          disabled={sendDisabled}
          whileHover={sendDisabled ? undefined : { scale: 1.03 }}
          whileTap={sendDisabled ? undefined : { scale: 0.96 }}
          aria-label={t("send")}
        >
          {!compact && <span>{t("send")}</span>}
          <Send size={14} strokeWidth={2.1} aria-hidden="true" />
        </motion.button>
      </div>
      {!compact && <p className="ask-hint">{t("composer_hint")}</p>}
    </form>
  );
}
