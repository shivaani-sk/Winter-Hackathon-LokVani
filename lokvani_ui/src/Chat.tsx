import { useEffect, useRef, useState, type FormEvent } from "react";

const SERVER = "http://localhost:8000";

type Message = {
  from: "you" | "lokvani";
  text: string;
  steps?: string[];
  isError?: boolean;
};

type Talk = {
  id: number;
  messages: Message[];
};

const LANGUAGES = [
  { code: "en-IN", label: "English" },
  { code: "hi-IN", label: "हिन्दी" },
  { code: "bn-IN", label: "বাংলা" },
  { code: "ta-IN", label: "தமிழ்" },
];

const STARTER_PROMPTS = [
  "I need an income certificate",
  "How do I apply for a ration card?",
  "Steps to update my Aadhaar address",
  "Documents needed for a birth certificate",
];

function isPdf(filename: string) {
  return filename.toLowerCase().endsWith(".pdf");
}

export default function Chat({
  user,
  onLogout,
}: {
  user: string;
  onLogout: () => void;
}) {
  const [talks, setTalks] = useState<Talk[]>([{ id: 1, messages: [] }]);
  const [active, setActive] = useState(1);
  const [text, setText] = useState("");
  const [language, setLanguage] = useState("en-IN");
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const activeTalk = talks.find((t) => t.id === active) ?? talks[0];
  const messages = activeTalk.messages;
  const userInitial = (user.trim()[0] ?? "U").toUpperCase();

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, busy]);

  const add = (id: number, m: Message) =>
    setTalks((all) =>
      all.map((t) => (t.id === id ? { ...t, messages: [...t.messages, m] } : t))
    );

  function newChat() {
    const id = Date.now();
    setTalks((all) => [{ id, messages: [] }, ...all]);
    setActive(id);
  }

  async function askQuestion(rawQuestion: string) {
    const question = rawQuestion.trim();
    if (!question || busy) return;
    const id = activeTalk.id;
    add(id, { from: "you", text: question });
    setText("");
    setBusy(true);
    try {
      const r = await fetch(SERVER + "/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, language }),
      });
      if (!r.ok) throw new Error();
      const data = await r.json();
      const answer = typeof data.answer === "string" ? data.answer : "";
      const steps = Array.isArray(data.steps)
        ? data.steps.filter((s: unknown): s is string => typeof s === "string")
        : [];
      add(id, {
        from: "lokvani",
        text: answer || steps.join("\n"),
        steps: answer && steps.length > 0 ? steps : undefined,
      });
    } catch {
      add(id, {
        from: "lokvani",
        text: "I can’t reach the server. Check that the backend is running.",
        isError: true,
      });
    }
    setBusy(false);
  }

  function send(e: FormEvent) {
    e.preventDefault();
    void askQuestion(text);
  }

  function removeFile(index: number) {
    setFiles((all) => all.filter((_, i) => i !== index));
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
            const title = t.messages[0]?.text ?? "Empty chat";
            const isActive = t.id === activeTalk.id;
            return (
              <button
                key={t.id}
                type="button"
                className={isActive ? "talk on" : "talk"}
                onClick={() => setActive(t.id)}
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
            <h1>Ask about a public service</h1>
            <p>Get clear steps and checklists in your preferred language.</p>
          </div>
          <label className="lang-picker">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M2 12h20" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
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
              <p>Try “I need an income certificate” or pick a topic below.</p>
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
                <div
                  key={i}
                  className={
                    m.from === "you" ? "msg-row msg-row-you" : "msg-row msg-row-bot"
                  }
                >
                  {m.from === "lokvani" && (
                    <span className="msg-avatar" aria-hidden="true">
                      L
                    </span>
                  )}
                  <div
                    className={`msg-bubble ${m.from}${m.isError ? " is-error" : ""}`}
                  >
                    <p>{m.text}</p>
                    {m.steps && m.steps.length > 0 && (
                      <ol className="msg-steps">
                        {m.steps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>
              ))}

              {busy && (
                <div className="msg-row msg-row-bot">
                  <span className="msg-avatar" aria-hidden="true">
                    L
                  </span>
                  <div className="msg-bubble lokvani typing-bubble" aria-label="Checking…">
                    <span className="typing-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span className="typing-text">Checking…</span>
                  </div>
                </div>
              )}
              <div ref={end} />
            </div>
          )}
        </div>

        <form className="ask-wrap" onSubmit={send}>
          <div className="ask">
            <input
              aria-label="Your question"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your question"
            />
            <button
              type="submit"
              className="btn-send"
              disabled={!text.trim() || busy}
              aria-label="Send"
            >
              <span>Send</span>
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m22 2-7 20-4-9-9-4Z" />
                <path d="M22 2 11 13" />
              </svg>
            </button>
          </div>
          <p className="ask-hint">
            Press Enter to send · Always verify requirements on your official portal.
          </p>
        </form>
      </main>

      <aside className="docs-panel" aria-label="My documents">
        <div className="docs-header">
          <h3>My documents</h3>
          <span className="count-badge">{files.length}</span>
        </div>

        <label className="upload">
          <span className="upload-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </span>
          <span className="upload-title">Add a photo or PDF</span>
          <span className="upload-sub">PNG, JPG, or PDF</span>
          <input
            type="file"
            accept="image/*,.pdf"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFiles((all) => [...all, f.name]);
              e.target.value = "";
            }}
          />
        </label>

        {files.length > 0 ? (
          <ul className="file-list">
            {files.map((f, i) => (
              <li key={`${f}-${i}`} className="file-item">
                <span className={isPdf(f) ? "file-badge pdf" : "file-badge img"}>
                  {isPdf(f) ? "PDF" : "IMG"}
                </span>
                <span className="file-name" title={f}>
                  {f}
                </span>
                <button
                  type="button"
                  className="file-remove"
                  aria-label={`Remove ${f}`}
                  onClick={() => removeFile(i)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="docs-empty">No files added yet.</p>
        )}

        <p className="docs-note">Preview only: files are not uploaded yet.</p>
      </aside>
    </div>
  );
}
