import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import ChatComposer from "../components/ChatComposer.tsx";
import MessageBubble, { type ChatMessage } from "../components/MessageBubble.tsx";
import {
  checkHealth,
  getFriendlyErrorMessage,
  sendChatMessage,
  sendVoiceMessage,
  type LanguageCode,
} from "../services/api.ts";
import {
  extractAndRewriteDocument,
  validateUploadFile,
} from "../utils/chatUpload.ts";
import {
  buildSpeechContent,
  speakText,
  stopSpeaking,
} from "../utils/tts.ts";

interface FloatingWidgetProps {
  onClose: () => void;
  initialLanguage?: LanguageCode;
}

const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "ta", label: "தமிழ்" },
  { code: "hi", label: "हिन्दी" },
  { code: "bn", label: "বাংলা" },
];

const QUICK_PROMPTS = [
  "I need an income certificate",
  "Documents for this service",
  "Explain this page simply",
];

const DEFAULT_WIDTH = 380;
const DEFAULT_HEIGHT = 540;
const MIN_WIDTH = 300;
const MIN_HEIGHT = 340;
const MARGIN = 16;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(val, max));
}
type Geom = { x: number; y: number; width: number; height: number };
const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

type Entry<T> = { value: T; by: string };
const TAB = Math.random().toString(36).slice(2);
const area = () => (typeof chrome !== "undefined" ? chrome.storage?.local : undefined);
let cache: Record<string, unknown> = {};

export async function loadStore() {
  cache = (await area()?.get(null)) ?? {};
}

function useStored<T>(key: string, initial: T, trim: (v: T) => T = (v) => v) {
  const [value, setValue] = useState<T>(
    () => (cache[key] as Entry<T> | undefined)?.value ?? initial
  );
  const fromOtherTab = useRef(false);

  useEffect(() => {
    if (fromOtherTab.current) {
      fromOtherTab.current = false;
      return;
    }
    void area()?.set({ [key]: { value: trim(value), by: TAB } });
  }, [key, value]);

  useEffect(() => {
    if (!area()) return;
    function onChange(changes: Record<string, { newValue?: unknown }>, name: string) {
      const next = changes[key]?.newValue as Entry<T> | undefined;
      if (name !== "local" || !next || next.by === TAB) return;
      fromOtherTab.current = true;
      setValue(next.value);
    }
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, [key]);

  return [value, setValue] as const;
}

function fit(g: Geom, minimized: boolean): Geom {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = clamp(g.width, MIN_WIDTH, vw - MARGIN * 2);
  const height = clamp(g.height, MIN_HEIGHT, vh - MARGIN * 2);
  return {
    width,
    height,
    x: clamp(g.x, MARGIN, vw - (minimized ? 220 : width) - MARGIN),
    y: clamp(g.y, MARGIN, vh - (minimized ? 50 : height) - MARGIN),
  };
}

function createSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ext-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function initialGeometry() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = clamp(DEFAULT_WIDTH, MIN_WIDTH, Math.max(MIN_WIDTH, vw - MARGIN * 2));
  const height = clamp(DEFAULT_HEIGHT, MIN_HEIGHT, Math.max(MIN_HEIGHT, vh - MARGIN * 2));
  return {
    x: Math.max(MARGIN, vw - width - MARGIN),
    y: Math.max(MARGIN, vh - height - MARGIN),
    width,
    height,
  };
}

export default function FloatingWidget({
  onClose,
  initialLanguage = "en",
}: FloatingWidgetProps) {
  const [savedGeom, setSavedGeom] = useStored<Geom>("lvGeom", initialGeometry());
  const [liveGeom, setLiveGeom] = useState<Geom | null>(null);
  const [, setViewport] = useState("");
  const [minimized, setMinimized] = useStored("lvMinimized", false);
  const [language, setLanguage] = useStored<LanguageCode>("lvLanguage", initialLanguage);
  const [sessionId] = useStored("lvSession", createSessionId());
  const [messages, setMessages] = useStored<ChatMessage[]>("lvMessages", [], (all) =>
    all.slice(-30).map((m) => ({ ...m, audioSrc: undefined, extractedText: undefined }))
  );
  const geom = liveGeom ?? fit(savedGeom, minimized);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Checking…");
  const [voiceError, setVoiceError] = useState("");
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [speechError, setSpeechError] = useState<{ index: number; message: string } | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<{
    mode: "drag" | "resize";
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, busy, minimized]);

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth(controller.signal).then((online) => {
      if (!controller.signal.aborted) setBackendOnline(online);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    stopSpeaking();
    return () => stopSpeaking();
  }, [language]);

  function changeLanguage(next: LanguageCode) {
    setLanguage(next);
    stopSpeaking();
    setSpeakingIndex(null);
    setSpeechError(null);
  }

  // Keep widget cleanly inside viewport when the browser window resizes
  useEffect(() => {
    function handleResize() {
      setGeom((prev) => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const maxW = Math.max(MIN_WIDTH, vw - MARGIN * 2);
        const maxH = Math.max(MIN_HEIGHT, vh - MARGIN * 2);
        const width = clamp(prev.width, MIN_WIDTH, maxW);
        const height = clamp(prev.height, MIN_HEIGHT, maxH);
        return {
          width,
          height,
          x: clamp(prev.x, MARGIN, Math.max(MARGIN, vw - width - MARGIN)),
          y: clamp(prev.y, MARGIN, Math.max(MARGIN, vh - height - MARGIN)),
        };
      });
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  function startDrag(e: ReactPointerEvent<HTMLElement>) {
    const target = e.target as HTMLElement;
    if (target.closest("button, select, input, a")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    interactionRef.current = {
      mode: "drag",
      startX: e.clientX,
      startY: e.clientY,
      origX: geom.x,
      origY: geom.y,
      origW: geom.width,
      origH: geom.height,
    };
  }

  function startResize(e: ReactPointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    interactionRef.current = {
      mode: "resize",
      startX: e.clientX,
      startY: e.clientY,
      origX: geom.x,
      origY: geom.y,
      origW: geom.width,
      origH: geom.height,
    };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLElement>) {
    const state = interactionRef.current;
    if (!state) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (state.mode === "drag") {
      const boxW = minimized ? 220 : state.origW;
      const boxH = minimized ? 50 : state.origH;
      setGeom((prev) => ({
        ...prev,
        x: clamp(state.origX + dx, MARGIN, Math.max(MARGIN, vw - boxW - MARGIN)),
        y: clamp(state.origY + dy, MARGIN, Math.max(MARGIN, vh - boxH - MARGIN)),
      }));
    } else {
      const maxW = Math.max(MIN_WIDTH, vw - state.origX - MARGIN);
      const maxH = Math.max(MIN_HEIGHT, vh - state.origY - MARGIN);
      setGeom((prev) => ({
        ...prev,
        width: clamp(state.origW + dx, MIN_WIDTH, maxW),
        height: clamp(state.origH + dy, MIN_HEIGHT, maxH),
      }));
    }
  }

  function stopInteraction() {
    interactionRef.current = null;
  }

  function handleClose() {
    stopSpeaking();
    onClose();
  }

  function handleToggleSpeak(index: number, msg: ChatMessage) {
    if (speakingIndex === index) {
      stopSpeaking();
      setSpeakingIndex(null);
      setSpeechError(null);
      return;
    }
    const content = buildSpeechContent(msg.text, msg.guidance);
    setSpeechError(null);
    const started = speakText(content, language, {
      onStart: () => setSpeakingIndex(index),
      onEnd: () => setSpeakingIndex(null),
      onError: (reason) => {
        setSpeakingIndex(null);
        setSpeechError({ index, message: reason });
      },
    });
    if (started) setSpeakingIndex(index);
  }

  async function askQuestion(rawQuestion: string) {
    const message = rawQuestion.trim();
    if (!message || busy) return;
    setVoiceError("");
    setMessages((all) => [...all, { from: "you", text: message }]);
    setText("");
    setBusyLabel("Checking…");
    setBusy(true);
    try {
      const data = await sendChatMessage({
        message,
        language,
        session_id: sessionId,
      });
      setBackendOnline(true);
      setMessages((all) => [
        ...all,
        {
          from: "lokvani",
          text: data.response || "Here is the guidance I found.",
          intent: data.intent,
          guidance: data.guidance,
          sources: Array.isArray(data.sources) ? data.sources : [],
          verified: data.verified,
        },
      ]);
    } catch (err) {
      setMessages((all) => [
        ...all,
        {
          from: "lokvani",
          text: getFriendlyErrorMessage(
            err,
            "I couldn’t reach the LokVani backend. Check that it’s running."
          ),
          isError: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleFileInChat(file: File) {
    if (busy) return;
    const validationError = validateUploadFile(file);
    if (validationError) {
      setVoiceError(validationError);
      return;
    }

    setVoiceError("");
    setMessages((all) => [
      ...all,
      {
        from: "you",
        text: "Uploaded a document to read and rewrite in my selected language.",
        fileName: file.name,
      },
    ]);
    setBusyLabel("Reading document…");
    setBusy(true);

    try {
      const result = await extractAndRewriteDocument(file, {
        language,
        sessionId,
      });
      setMessages((all) => [
        ...all,
        {
          from: "lokvani",
          text: result.text,
          intent: result.intent,
          guidance: result.guidance,
          sources: result.sources,
          verified: result.verified,
          extractedText: result.extractedText,
          documentType: result.documentType,
          isError: result.isError,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleVoiceRecorded(audio: Blob) {
    if (busy) return;
    setVoiceError("");
    setMessages((all) => [
      ...all,
      { from: "you", text: "Sent a voice question", isVoice: true },
    ]);
    setBusyLabel("Listening & replying…");
    setBusy(true);
    try {
      const data = await sendVoiceMessage(audio, language, sessionId);
      setBackendOnline(true);
      const audioSrc =
        data.audio_url ??
        (data.audio_base64
          ? `data:audio/wav;base64,${data.audio_base64}`
          : undefined);
      const replyText = data.transcript
        ? `Heard: “${data.transcript}”\n\n${data.response ?? ""}`.trim()
        : data.response || "Voice response received.";
      setMessages((all) => [
        ...all,
        {
          from: "lokvani",
          text: replyText,
          intent: data.intent,
          guidance: data.guidance,
          sources: Array.isArray(data.sources) ? data.sources : [],
          verified: data.verified,
          audioSrc,
        },
      ]);
    } catch (err) {
      setMessages((all) => [
        ...all,
        {
          from: "lokvani",
          text: getFriendlyErrorMessage(
            err,
            "Voice endpoint isn’t available yet. Try typing instead."
          ),
          isError: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  if (minimized) {
    return (
      <div
        className="lv-widget lv-minimized"
        style={{
          left: `${geom.x}px`,
          top: `${geom.y}px`,
        }}
        onPointerDown={startDrag}
        onPointerMove={handlePointerMove}
        onPointerUp={stopInteraction}
        onPointerCancel={stopInteraction}
        role="region"
        aria-label="LokVani minimized widget"
      >
        <span className="brand-icon brand-icon-sm lv-pill-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3a9 9 0 0 1 9 9c0 4.2-2.9 7.8-6.9 8.7L9 21l.9-3.6A9 9 0 0 1 12 3Z" />
            <path d="M8.5 11.5h7" />
          </svg>
        </span>
        <span className="lv-pill-title">LokVani</span>
        <span
          className={
            backendOnline === true
              ? "lv-status-dot online"
              : backendOnline === false
                ? "lv-status-dot offline"
                : "lv-status-dot"
          }
          aria-hidden="true"
        />
        <button
          type="button"
          className="lv-icon-btn"
          onClick={() => setMinimized(false)}
          aria-label="Expand LokVani"
          title="Restore"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="4" width="16" height="16" rx="2" />
          </svg>
        </button>
        <button
          type="button"
          className="lv-icon-btn lv-close-btn"
          onClick={handleClose}
          aria-label="Close LokVani"
          title="Close"
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    );
  }

  return (
    <section
      className="lv-widget lv-expanded"
      style={{
        left: `${geom.x}px`,
        top: `${geom.y}px`,
        width: `${geom.width}px`,
        height: `${geom.height}px`,
      }}
      role="dialog"
      aria-label="LokVani floating assistant"
    >
      <header
        className="lv-header"
        onPointerDown={startDrag}
        onPointerMove={handlePointerMove}
        onPointerUp={stopInteraction}
        onPointerCancel={stopInteraction}
      >
        <div className="lv-header-brand">
          <span className="brand-icon brand-icon-sm" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3a9 9 0 0 1 9 9c0 4.2-2.9 7.8-6.9 8.7L9 21l.9-3.6A9 9 0 0 1 12 3Z" />
              <path d="M8.5 11.5h7" />
              <path d="M8.5 14.5h4.5" />
            </svg>
          </span>
          <div className="lv-title-group">
            <strong>LokVani</strong>
            <span className="lv-subtitle">
              {backendOnline === true
                ? "API ready"
                : backendOnline === false
                  ? "Backend offline"
                  : "Assistant"}
            </span>
          </div>
        </div>

        <div className="lv-header-actions">
          <select
            className="lv-lang-select"
            aria-label="Language"
            value={language}
            onChange={(e) => changeLanguage(e.target.value as LanguageCode)}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="lv-icon-btn"
            onClick={() => setMinimized(true)}
            aria-label="Minimize LokVani"
            title="Minimize"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 12h14" />
            </svg>
          </button>

          <button
            type="button"
            className="lv-icon-btn lv-close-btn"
            onClick={handleClose}
            aria-label="Close LokVani"
            title="Close"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>

      <div className="lv-messages" aria-live="polite">
        {!messages.length ? (
          <div className="lv-empty">
            <h3>Ask without leaving this page</h3>
            <p>Type, speak, or tap + to upload a PDF/photo and rewrite it in your language.</p>
            <div className="lv-quick-prompts">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="prompt-chip lv-prompt-chip"
                  onClick={() => void askQuestion(prompt)}
                  disabled={busy}
                >
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="lv-stream">
            {messages.map((m, i) => (
              <MessageBubble
                key={i}
                message={m}
                isSpeaking={speakingIndex === i}
                onToggleSpeak={
                  m.from === "lokvani" && !m.isError
                    ? () => handleToggleSpeak(i, m)
                    : undefined
                }
                speechError={
                  speechError?.index === i ? speechError.message : undefined
                }
              />
            ))}

            {busy && (
              <div className="msg-row msg-row-bot">
                <span className="msg-avatar" aria-hidden="true">
                  L
                </span>
                <div className="msg-bubble lokvani typing-bubble" aria-label={busyLabel}>
                  <span className="typing-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="typing-text">{busyLabel}</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <ChatComposer
        value={text}
        onChange={setText}
        onSubmit={() => void askQuestion(text)}
        onFileSelected={(file) => void handleFileInChat(file)}
        onVoiceRecorded={(blob) => void handleVoiceRecorded(blob)}
        onVoiceError={setVoiceError}
        disabled={busy}
        voiceError={voiceError}
        placeholder="Ask a question…"
        compact
      />

      <div
        className="lv-resize-handle"
        onPointerDown={startResize}
        onPointerMove={handlePointerMove}
        onPointerUp={stopInteraction}
        onPointerCancel={stopInteraction}
        aria-label="Resize widget"
        title="Drag to resize"
      />
    </section>
  );
}
