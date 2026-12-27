import type { GuidanceBlock, GuidanceSource } from "../services/api.ts";

export interface ChatMessage {
  from: "you" | "lokvani";
  text: string;
  isVoice?: boolean;
  isError?: boolean;
  fileName?: string;
  extractedText?: string;
  documentType?: string;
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
  speechError?: string;
}

export default function MessageBubble({
  message,
  isSpeaking = false,
  onToggleSpeak,
  speechError,
}: MessageBubbleProps) {
  const isUser = message.from === "you";

  return (
    <div className={isUser ? "msg-row msg-row-you" : "msg-row msg-row-bot"}>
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
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10a7 7 0 0 0 14 0" />
            </svg>
            Voice message
          </span>
        )}

        {message.fileName && (
          <span className="msg-meta-tag">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            {message.fileName}
          </span>
        )}

        <p>{message.text}</p>

        {!isUser && !message.isError && message.verified !== undefined && (
          <div className="msg-verification-row">
            <span
              className={
                message.verified ? "verify-pill verified" : "verify-pill unverified"
              }
            >
              {message.verified
                ? "Verified official info"
                : "Draft info · Verify on official portal"}
            </span>
            {message.intent && (
              <span className="intent-tag">
                {message.intent.replaceAll("_", " ")}
              </span>
            )}
          </div>
        )}

        {message.guidance && (
          <div className="guidance-card">
            {message.guidance.documents.length > 0 && (
              <div className="guidance-section">
                <h4>Required documents</h4>
                <ul className="msg-docs">
                  {message.guidance.documents.map((doc, idx) => (
                    <li key={idx}>{doc}</li>
                  ))}
                </ul>
              </div>
            )}

            {message.guidance.steps.length > 0 && (
              <div className="guidance-section">
                <h4>Steps</h4>
                <ol className="msg-steps">
                  {message.guidance.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}

        {message.extractedText && (
          <details className="masked-preview msg-extracted">
            <summary>
              Original masked text
              {message.documentType ? ` (${message.documentType})` : ""}
            </summary>
            <pre>{message.extractedText}</pre>
          </details>
        )}

        {message.sources && message.sources.length > 0 && (
          <div className="msg-sources">
            <h4>Sources</h4>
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
            aria-label="Spoken response"
          />
        )}

        {!isUser && !message.isError && onToggleSpeak && (
          <div className="msg-actions">
            <button
              type="button"
              className={isSpeaking ? "btn-tts speaking" : "btn-tts"}
              onClick={onToggleSpeak}
              aria-pressed={isSpeaking}
              aria-label={isSpeaking ? "Stop reading aloud" : "Read response aloud"}
            >
              {isSpeaking ? (
                <>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                  </svg>
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                  <span>Read aloud</span>
                </>
              )}
            </button>
            {speechError && <span className="tts-error">{speechError}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
