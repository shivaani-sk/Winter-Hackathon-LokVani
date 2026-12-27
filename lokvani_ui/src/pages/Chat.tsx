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

const STARTER_PROMPTS: TextKey[] = [
  "prompt_need",
  "prompt_documents",
  "prompt_apply",
  "prompt_status",
];

const emptyContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.04 },
  },
};

const emptyItem = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] as const },
  },
};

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
          ? `data:${data.audio_mime_type ?? "audio/wav"};base64,${data.audio_base64}`
          : undefined);
      const replyText = [data.transcript && `“${data.transcript}”`, data.response]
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
            <MessageSquareText size={18} strokeWidth={1.9} />
          </span>
          <strong>LokVani</strong>
        </div>

        <motion.button
          type="button"
          className="btn-primary btn-new-chat"
          onClick={newChat}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
        >
          <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
          <span>{t("new_chat")}</span>
        </motion.button>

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
                <MessageSquare size={15} strokeWidth={1.8} aria-hidden="true" />
                <span className="talk-title">{title}</span>
              </button>
            );
          })}
        </div>

        <div className="sidebar-footer">
          <SettingsMenu
            theme={theme}
            onThemeChange={onThemeChange}
            language={language}
            onLanguageChange={changeLanguage}
          />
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
            <LogOut size={15} strokeWidth={1.9} aria-hidden="true" />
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
                className={backendOnline === true ? "health-pill online" : "health-pill offline"}
              >
                <span className="health-dot" aria-hidden="true" />
                {t(backendOnline === true ? "api_ready" : "api_offline")}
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
              }}
              aria-pressed={widgetOpen}
              aria-label={t(widgetOpen ? "close_widget" : "open_widget")}
              title={t(widgetOpen ? "close_widget" : "open_widget")}
            >
              <PanelBottomOpen size={15} strokeWidth={1.95} aria-hidden="true" />
              <span>{t("widget")}</span>
            </button>

            <LanguagePicker language={language} onChange={changeLanguage} />
          </div>
        </header>

        <div className="messages" aria-live="polite">
          {!messages.length ? (
            <motion.div
              className="empty-state"
              variants={emptyContainer}
              initial="hidden"
              animate="visible"
            >
              <motion.span className="empty-emblem" aria-hidden="true" variants={emptyItem}>
                <MessageSquareText size={26} strokeWidth={1.7} />
              </motion.span>
              <motion.h2 variants={emptyItem}>{t("empty_heading")}</motion.h2>
              <motion.p variants={emptyItem}>{t("empty_text")}</motion.p>
              <motion.div className="prompt-grid" variants={emptyContainer}>
                {STARTER_PROMPTS.map((prompt) => (
                  <motion.button
                    key={prompt}
                    type="button"
                    className="prompt-chip"
                    variants={emptyItem}
                    whileHover={busy ? undefined : { y: -3, scale: 1.01 }}
                    whileTap={busy ? undefined : { scale: 0.985 }}
                    onClick={() => void askQuestion(t(prompt))}
                    disabled={busy}
                  >
                    <span>{t(prompt)}</span>
                    <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                  </motion.button>
                ))}
              </motion.div>
            </motion.div>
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
                <motion.div
                  className="msg-row msg-row-bot"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <span className="msg-avatar" aria-hidden="true">
                    L
                  </span>
                  {busyLabel === "reading_document" ? (
                    <div className="msg-bubble lokvani chat-scanner-bubble" aria-label={t(busyLabel)}>
                      <div className="doc-scanner-header">
                        <ScanLine size={15} strokeWidth={2} className="scan-icon" aria-hidden="true" />
                        <span>{t("scanning_document")}</span>
                      </div>
                      <div className="doc-scanner-stage" aria-hidden="true">
                        <div className="scan-beam" />
                        <span className="scan-line w-70" />
                        <span className="scan-line w-92" />
                        <span className="scan-line w-55" />
                      </div>
                    </div>
                  ) : (
                    <div className="msg-bubble lokvani typing-bubble" aria-label={t(busyLabel)}>
                      <span className="typing-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span className="typing-text">{t(busyLabel)}</span>
                    </div>
                  )}
                </motion.div>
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
