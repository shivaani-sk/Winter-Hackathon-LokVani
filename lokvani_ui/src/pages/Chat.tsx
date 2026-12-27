import { useEffect, useRef, useState } from "react";
import ChatComposer from "../components/ChatComposer.tsx";
import DocumentsPanel from "../components/DocumentsPanel.tsx";
import LanguagePicker from "../components/LanguagePicker.tsx";
import MessageBubble, { type ChatMessage } from "../components/MessageBubble.tsx";
import FloatingWidget from "../extension/FloatingWidget.tsx";
import "../extension/widget.css";
import { useText, type TextKey } from "../i18n.ts";
import {
  checkHealth,
  errorText,
  getServices,
  sendChatMessage,
  sendVoiceMessage,
  type LanguageCode,
  type ServiceItem,
} from "../services/api.ts";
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

const STARTER_PROMPTS: TextKey[] = [
  "prompt_need",
  "prompt_documents",
  "prompt_apply",
  "prompt_status",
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
  onLogout,
}: {
  user: string;
  language: LanguageCode;
  onLanguageChange: (language: LanguageCode) => void;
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

  const activeTalk = talks.find((talk) => talk.id === active) ?? talks[0];
  const show = (m: ChatMessage) => displayMessage(m, language, services);
  const messages = activeTalk.messages.map(show);
  const userInitial = (user.trim()[0] ?? "U").toUpperCase();

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, busy]);

  // Cancel speech when switching chats, languages, or unmounting
  useEffect(() => {
    stopSpeaking();
    return () => stopSpeaking();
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

  function resetSpeechState() {
    stopSpeaking();
    setSpeakingIndex(null);
    setSpeechError(null);
  }

  function selectTalk(id: string) {
    setActive(id);
    resetSpeechState();
  }

  function changeLanguage(next: LanguageCode) {
    onLanguageChange(next);
    resetSpeechState();
  }

  function newChat() {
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

    const content = buildSpeechContent(language, msg.text, msg.guidance);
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
    try {
      const data = await sendChatMessage({
        message,
        language,
        session_id: id,
      });
      setBackendOnline(true);
      add(id, {
        from: "lokvani",
        text: data.response,
        textKey: data.response ? undefined : "found_guidance",
        fromDataset: true,
        introOnly: data.provider === "guidance",
        intent: data.intent,
        guidance: data.guidance,
        sources: Array.isArray(data.sources) ? data.sources : [],
        verified: data.verified,
      });
    } catch (err) {
      add(id, {
        from: "lokvani",
        text: "",
          textKey: errorText(err, "err_chat"),
        isError: true,
      });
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

    const id = activeTalk.id;
    setVoiceError("");
    add(id, {
      from: "you",
      text: "",
        textKey: "you_uploaded",
      fileName: file.name,
    });
    setBusyLabel("reading_document");
    setBusy(true);

    try {
      const result = await extractAndRewriteDocument(file, {
        language,
        sessionId: id,
        applicantName: user,
      });
      add(id, {
        from: "lokvani",
        ...result,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleVoiceRecorded(audio: Blob) {
    if (busy) return;
    const id = activeTalk.id;
    setVoiceError("");
    add(id, { from: "you", text: "", textKey: "you_voice", isVoice: true });
    setBusyLabel("listening");
    setBusy(true);
    try {
      const data = await sendVoiceMessage(audio, language, id);
      setBackendOnline(true);
      const audioSrc =
        data.audio_url ??
        (data.audio_base64
          ? `data:audio/wav;base64,${data.audio_base64}`
          : undefined);
      const replyText = [data.transcript && `🎤 “${data.transcript}”`, data.response]
        .filter(Boolean)
        .join("\n\n");
      add(id, {
        from: "lokvani",
        text: replyText,
        textKey: replyText ? undefined : "voice_received",
        fromDataset: true,
        intent: data.intent,
        guidance: data.guidance,
        sources: Array.isArray(data.sources) ? data.sources : [],
        verified: data.verified,
        audioSrc,
      });
    } catch (err) {
      add(id, {
        from: "lokvani",
        text: "",
          textKey: errorText(err, "err_voice"),
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <nav className="sidebar" aria-label={t("conversations")}>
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
          <span>{t("new_chat")}</span>
        </button>

        <div className="talk-section-label">{t("conversations")}</div>
        <div className="talk-list">
          {talks.map((talk) => {
            const first = talk.messages[0];
            const title = first ? (first.fileName ?? show(first).text) : t("empty_chat");
            const isActive = talk.id === activeTalk.id;
            return (
              <button
                key={talk.id}
                type="button"
                className={isActive ? "talk on" : "talk"}
                onClick={() => selectTalk(talk.id)}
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
            aria-label={`${t("sign_out")}, ${user}`}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>{t("sign_out")}</span>
          </button>
        </div>
      </nav>

      <main className="chat-main">
        <header className="chat-header">
          <div className="chat-header-title">
            <div className="chat-header-row">
              <h1>{t("chat_title")}</h1>
              <span
                className={
                  backendOnline === true
                    ? "health-pill online"
                    : backendOnline === false
                      ? "health-pill offline"
                      : "health-pill checking"
                }
                title={
                  backendOnline === true
                    ? t("api_ready_hint")
                    : backendOnline === false
                      ? t("api_offline_hint")
                      : t("connecting_hint")
                }
              >
                <span className="health-dot" aria-hidden="true" />
                {backendOnline === true
                  ? t("api_ready")
                  : backendOnline === false
                    ? t("api_offline")
                    : t("connecting")}
              </span>
            </div>
            <p>{t("chat_subtitle")}</p>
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
              aria-label={t(widgetOpen ? "close_widget" : "open_widget")}
              title={t(widgetOpen ? "close_widget" : "open_widget")}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2.5" />
                <rect x="11" y="11" width="7" height="6" rx="1" fill="currentColor" fillOpacity="0.18" />
              </svg>
              <span>{t("widget")}</span>
            </button>

            <LanguagePicker language={language} onChange={changeLanguage} />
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
              <h2>{t("empty_heading")}</h2>
              <p>{t("empty_text")}</p>
              <div className="prompt-grid">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="prompt-chip"
                    onClick={() => void askQuestion(t(prompt))}
                    disabled={busy}
                  >
                    <span>{t(prompt)}</span>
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
                  <div className="msg-bubble lokvani typing-bubble" aria-label={t(busyLabel)}>
                    <span className="typing-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span className="typing-text">{t(busyLabel)}</span>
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
        defaultApplicantName={user}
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
