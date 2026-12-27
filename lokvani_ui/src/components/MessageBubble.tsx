import { motion } from "framer-motion";
import { FileText, Mic, Square, Volume2 } from "lucide-react";
import { useText, type TextKey } from "../i18n.ts";
import type { DocumentType, GuidanceBlock, GuidanceSource } from "../services/api.ts";
import AudioWaveform from "./AudioWaveform.tsx";

export interface ChatMessage {
  from: "you" | "lokvani";
  text: string;
  /** Set for fixed texts, so they follow the language. */
  textKey?: TextKey;
  /** The guidance is Person 3's dataset text for `intent`. */
  fromDataset?: boolean;
  /** `text` is only the dataset's intro, not an AI reply. */
  introOnly?: boolean;
  intentLabel?: string;
  isVoice?: boolean;
  isError?: boolean;
  isStreaming?: boolean;
  fileName?: string;
  extractedText?: string;
  documentType?: DocumentType;
  intent?: string | null;
  guidance?: GuidanceBlock | null;
  sources?: GuidanceSource[];
  verified?: boolean;
  audioSrc?: string;
}

interface MessageBubbleProps {
  message: ChatMessage;
  isSpeaking?: boolean;
  onToggleSpeak?: () => void;
  speechError?: TextKey;
}

export default function MessageBubble({
  message,
  isSpeaking = false,
  onToggleSpeak,
  speechError,
}: MessageBubbleProps) {
  const t = useText();
  const isUser = message.from === "you";

  return (
    <motion.div
      className={isUser ? "msg-row msg-row-you" : "msg-row msg-row-bot"}
      initial={{ opacity: 0, x: isUser ? 14 : -14, y: 8 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      {!isUser && (
        <span className="msg-avatar" aria-hidden="true">
          L
        </span>
      )}
      <div
        className={`msg-bubble ${message.from}${message.isError ? " is-error" : ""}`}
      >
        {message.isVoice && (
          <span className="msg-meta-tag">
            <Mic size={12} strokeWidth={2.1} aria-hidden="true" />
            {t("voice_message")}
          </span>
        )}

        {message.fileName && (
          <span className="msg-meta-tag">
            <FileText size={12} strokeWidth={2.1} aria-hidden="true" />
            {message.fileName}
          </span>
        )}

        <p>
          {message.text}
          {message.isStreaming && <span className="stream-cursor" aria-hidden="true" />}
        </p>

        {!isUser && !message.isError && !message.isStreaming && message.verified !== undefined && (
          <div className="msg-verification-row">
            <span
              className={
                message.verified ? "verify-pill verified" : "verify-pill unverified"
              }
            >
              {message.verified ? t("verified") : t("draft")}
            </span>
            {message.intent && (
              <span className="intent-tag">
                {message.intentLabel ?? message.intent.replaceAll("_", " ")}
              </span>
            )}
          </div>
        )}

        {!message.isStreaming && message.guidance && (
          <motion.div
            className="guidance-card"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            {message.guidance.documents.length > 0 && (
              <div className="guidance-section">
                <h4>{t("required_documents")}</h4>
                <ul className="msg-docs">
                  {message.guidance.documents.map((doc, idx) => (
                    <li key={idx}>{doc}</li>
                  ))}
                </ul>
              </div>
            )}

            {message.guidance.steps.length > 0 && (
              <div className="guidance-section">
                <h4>{t("steps")}</h4>
                <ol className="msg-steps">
                  {message.guidance.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
          </motion.div>
        )}

        {!message.isStreaming && message.extractedText && (
          <details className="masked-preview msg-extracted">
            <summary>
              {t("original_text")}
              {message.documentType ? ` (${t(`doc_${message.documentType}`)})` : ""}
            </summary>
            <pre>{message.extractedText}</pre>
          </details>
        )}

        {!message.isStreaming && message.sources && message.sources.length > 0 && (
          <div className="msg-sources">
            <h4>{t("sources")}</h4>
            <ul>
              {message.sources.map((src, idx) => (
                <li key={idx}>
                  <a href={src.url} target="_blank" rel="noopener noreferrer">
                    {src.title || src.url}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {message.audioSrc && (
          <audio
            className="msg-audio"
            controls
            preload="none"
            src={message.audioSrc}
            aria-label={t("spoken_response")}
          />
        )}

        {!isUser && !message.isError && !message.isStreaming && onToggleSpeak && (
          <div className="msg-actions">
            <button
              type="button"
              className={isSpeaking ? "btn-tts speaking" : "btn-tts"}
              onClick={onToggleSpeak}
              aria-pressed={isSpeaking}
              aria-label={t(isSpeaking ? "stop" : "read_aloud")}
            >
              {isSpeaking ? (
                <>
                  <AudioWaveform active tone="light" bars={4} />
                  <Square size={10} fill="currentColor" aria-hidden="true" />
                  <span>{t("stop")}</span>
                </>
              ) : (
                <>
                  <Volume2 size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t("read_aloud")}</span>
                </>
              )}
            </button>
            {speechError && <span className="tts-error">{t(speechError)}</span>}
          </div>
        )}
      </div>
    </motion.div>
  );
}
