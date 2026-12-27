import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  LogOut,
  MessageSquare,
  MessageSquareText,
  PanelBottomOpen,
  Plus,
  ScanLine,
} from "lucide-react";
import ChatComposer from "../components/ChatComposer.tsx";
import DocumentsPanel from "../components/DocumentsPanel.tsx";
import LanguagePicker from "../components/LanguagePicker.tsx";
import MessageBubble, { type ChatMessage } from "../components/MessageBubble.tsx";
import SettingsMenu from "../components/SettingsMenu.tsx";
import FloatingWidget from "../extension/FloatingWidget.tsx";
import "../extension/widget.css";
import { useText, type TextKey } from "../i18n.ts";
import {
  checkHealth,
  errorText,
  getServices,
  sendVoiceMessage,
  streamChatMessage,
  type LanguageCode,
  type ServiceItem,
} from "../services/api.ts";
import type { ThemeMode } from "../theme.ts";
import {
  extractAndRewriteDocument,
  validateUploadFile,
} from "../utils/chatUpload.ts";
import { displayMessage } from "../utils/displayMessage.ts";
import {
  buildSpeechContent,
  speakText,
  stopSpeaking,
} from "../utils/tts.ts";

interface Talk {
  id: string;
  messages: ChatMessage[];
}

const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ta", label: "தமிழ்" },
  { code: "hi", label: "हिन्दी" },
  { code: "bn", label: "বাংলা" },
];

const STARTER_PROMPTS = [
  "I need an income certificate",
  "What documents do I need for an income certificate?",
  "How do I apply at an e-Sevai centre?",
  "How can I check my application status?",
];

function createSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function Chat({
  user,
  language,
  onLanguageChange,
  theme,
  onThemeChange,
  onLogout,
}: {
  user: string;
  language: LanguageCode;
  onLanguageChange: (language: LanguageCode) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onLogout: () => void;
}) {
  const t = useText();
  const [talks, setTalks] = useState<Talk[]>(() => [
    { id: createSessionId(), messages: [] },
  ]);
  const [active, setActive] = useState(() => talks[0].id);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<TextKey>("checking");
  const [voiceError, setVoiceError] = useState<TextKey | "">("");
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [speechError, setSpeechError] = useState<{ index: number; message: TextKey } | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [servicesLoaded, setServicesLoaded] = useState(false);
  const [widgetOpen, setWidgetOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const activeTalk = talks.find((talk) => talk.id === active) ?? talks[0];
  const show = (m: ChatMessage) => displayMessage(m, language, services);
  const messages = activeTalk.messages.map(show);
  const userInitial = (user.trim()[0] ?? "U").toUpperCase();
  const isStreamingAny = activeTalk.messages.some((m) => m.isStreaming);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, busy, isStreamingAny]);

  useEffect(() => {
    stopSpeaking();
    return () => {
      stopSpeaking();
      streamAbortRef.current?.abort();
    };
  }, [activeTalk.id, language]);

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth(controller.signal).then((online) => {
      if (!controller.signal.aborted) setBackendOnline(online);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void getServices(language, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setServices(list);
          setServicesLoaded(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServicesLoaded(false);
        }
      });
    return () => controller.abort();
  }, [language]);

  const add = (id: string, m: ChatMessage) =>
    setTalks((all) =>
      all.map((talk) =>
        talk.id === id ? { ...talk, messages: [...talk.messages, m] } : talk
      )
    );

  const updateLast = (id: string, updater: (prev: ChatMessage) => ChatMessage) =>
    setTalks((all) =>
      all.map((talk) => {
        if (talk.id !== id || !talk.messages.length) return talk;
        const copy = [...talk.messages];
        copy[copy.length - 1] = updater(copy[copy.length - 1]);
        return { ...talk, messages: copy };
      })
    );

  function resetSpeechState() {
    stopSpeaking();
    setSpeakingIndex(null);
    setSpeechError(null);
  }

  function selectTalk(id: string) {
    streamAbortRef.current?.abort();
    setActive(id);
    resetSpeechState();
  }

  function changeLanguage(next: LanguageCode) {
    onLanguageChange(next);
    resetSpeechState();
  }

  function newChat() {
    streamAbortRef.current?.abort();
    const id = createSessionId();
    setTalks((all) => [{ id, messages: [] }, ...all]);
    setActive(id);
    setVoiceError("");
    resetSpeechState();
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
    const id = activeTalk.id;
    setVoiceError("");
    add(id, { from: "you", text: message });
    setText("");
    setBusyLabel("checking");
    setBusy(true);

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    let streamStarted = false;

    try {
      const data = await streamChatMessage(
        { message, language, session_id: id },
        {
          signal: controller.signal,
          onChunk: (partialText) => {
            if (!streamStarted) {
              streamStarted = true;
              setBusy(false);
              add(id, { from: "lokvani", text: partialText, isStreaming: true });
            } else {
              updateLast(id, (prev) => ({
                ...prev,
                text: partialText,
                isStreaming: true,
              }));
            }
          },
        }
      );

      setBackendOnline(true);
      const finalMsg: ChatMessage = {
        from: "lokvani",
        text: data.response,
        textKey: data.response ? undefined : "found_guidance",
        fromDataset: true,
        introOnly: data.provider === "guidance",
        intent: data.intent,
        guidance: data.guidance,
        sources: Array.isArray(data.sources) ? data.sources : [],
        verified: data.verified,
        isStreaming: false,
      };

      if (streamStarted) {
        updateLast(id, () => finalMsg);
      } else {
        add(id, finalMsg);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const errMsg: ChatMessage = {
        from: "lokvani",
        text: "",
        textKey: errorText(err, "err_chat"),
        isError: true,
        isStreaming: false,
      };
      if (streamStarted) {
        updateLast(id, () => errMsg);
      } else {
        add(id, errMsg);
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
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

    const id = activeTalk.id;
    setVoiceError("");
    add(id, {
      from: "you",
      text: "Uploaded a document to read and rewrite in my selected language.",
      fileName: file.name,
    });
    setBusyLabel("Reading document…");
    setBusy(true);

    try {
      const result = await extractAndRewriteDocument(file, {
        language,
        sessionId: id,
      });
      add(id, {
        from: "lokvani",
        text: result.text,
        intent: result.intent,
        guidance: result.guidance,
        sources: result.sources,
        verified: result.verified,
        extractedText: result.extractedText,
        documentType: result.documentType,
        isError: result.isError,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleVoiceRecorded(audio: Blob) {
    if (busy) return;
    const id = activeTalk.id;
    setVoiceError("");
    add(id, { from: "you", text: "Sent a voice question", isVoice: true });
    setBusyLabel("Listening & replying…");
    setBusy(true);
    try {
      const data = await sendVoiceMessage(audio, language, id);
      setBackendOnline(true);
      const audioSrc =
        data.audio_url ??
        (data.audio_base64
          ? `data:audio/wav;base64,${data.audio_base64}`
          : undefined);
      const replyText = data.transcript
        ? `Heard: “${data.transcript}”\n\n${data.response ?? ""}`.trim()
        : data.response || "Voice response received.";
      add(id, {
        from: "lokvani",
        text: replyText,
        intent: data.intent,
        guidance: data.guidance,
        sources: Array.isArray(data.sources) ? data.sources : [],
        verified: data.verified,
        audioSrc,
      });
    } catch (err) {
      add(id, {
        from: "lokvani",
        text: getFriendlyErrorMessage(
          err,
          "Voice endpoint isn’t available yet. Try typing your question instead."
        ),
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Conversations">
        <div className="sidebar-brand">
          <span className="brand-icon brand-icon-sm" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3a9 9 0 0 1 9 9c0 4.2-2.9 7.8-6.9 8.7L9 21l.9-3.6A9 9 0 0 1 12 3Z" />
              <path d="M8.5 11.5h7" />
              <path d="M8.5 14.5h4.5" />
            </svg>
          </span>
          <strong>LokVani</strong>
        </div>

        <button type="button" className="btn-primary btn-new-chat" onClick={newChat}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>New chat</span>
        </button>

        <div className="talk-section-label">Conversations</div>
        <div className="talk-list">
          {talks.map((t) => {
            const title = t.messages[0]?.fileName ?? t.messages[0]?.text ?? "Empty chat";
            const isActive = t.id === activeTalk.id;
            return (
              <button
                key={t.id}
                type="button"
                className={isActive ? "talk on" : "talk"}
                onClick={() => selectTalk(t.id)}
                title={title}
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <span className="talk-title">{title}</span>
              </button>
            );
          })}
        </div>

        <div className="sidebar-footer">
          <div className="user-chip" title={user}>
            <span className="user-avatar" aria-hidden="true">
              {userInitial}
            </span>
            <span className="user-name">{user}</span>
          </div>
          <button
            type="button"
            className="btn-signout"
            onClick={onLogout}
            aria-label={`Sign out, ${user}`}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Sign out</span>
          </button>
        </div>
      </nav>

      <main className="chat-main">
        <header className="chat-header">
          <div className="chat-header-title">
            <div className="chat-header-row">
              <h1>Ask about a public service</h1>
              <span
                className={
                  backendOnline === true
                    ? "health-pill online"
                    : "health-pill offline"
                }
                title={
                  backendOnline === true
                    ? "Server connected"
                    : "Server disconnected"
                }
              >
                <span className="health-dot" aria-hidden="true" />
                {backendOnline === true
                  ? "Server connected"
                  : "Server disconnected"}
              </span>
            </div>
            <p>Ask by text, voice, or upload a file (+) to read &amp; rewrite it.</p>
          </div>
          <div className="chat-header-actions">
            <button
              type="button"
              className={widgetOpen ? "btn-widget-toggle active" : "btn-widget-toggle"}
          onClick={() => {
            if (document.documentElement.dataset.lokvaniExtension) {
            setWidgetOpen(false);
            window.postMessage({ type: "LOKVANI_SITE_TOGGLE" }, window.location.origin);
            } else {
            setWidgetOpen((open) => !open);
            }
}}              aria-pressed={widgetOpen}
              aria-label={widgetOpen ? "Close floating widget" : "Open floating mini widget"}
              title={widgetOpen ? "Close mini widget" : "Pop out mini chat widget"}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2.5" />
                <rect x="11" y="11" width="7" height="6" rx="1" fill="currentColor" fillOpacity="0.18" />
              </svg>
              <span>Widget</span>
            </button>

            <label className="lang-picker">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <path d="M2 12h20" />
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
              <select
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
            </label>
          </div>
        </header>

        <div className="messages" aria-live="polite">
          {!messages.length ? (
            <div className="empty-state">
              <span className="empty-emblem" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3a9 9 0 0 1 9 9c0 4.2-2.9 7.8-6.9 8.7L9 21l.9-3.6A9 9 0 0 1 12 3Z" />
                  <path d="M8.5 11.5h7" />
                  <path d="M8.5 14.5h4.5" />
                </svg>
              </span>
              <h2>How can LokVani help today?</h2>
              <p>Try “I need an income certificate”, use the mic, or tap + to upload a file.</p>
              <div className="prompt-grid">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="prompt-chip"
                    onClick={() => void askQuestion(prompt)}
                    disabled={busy}
                  >
                    <span>{prompt}</span>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12h14" />
                      <path d="m13 6 6 6-6 6" />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="message-stream">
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
              <div ref={end} />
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
        />
      </main>

      <DocumentsPanel
        language={language}
        services={services}
        servicesLoaded={servicesLoaded}
      />

      {widgetOpen && (
        <FloatingWidget
          initialLanguage={language}
          onClose={() => setWidgetOpen(false)}
        />
      )}
    </div>
  );
}
