import { useEffect, useRef, useState, type FormEvent } from "react";

const SERVER = "http://localhost:8000";
type Message = { from: "you" | "lokvani"; text: string };
type Talk = { id: number; messages: Message[] };

export default function Chat({ user, onLogout }: { user: string; onLogout: () => void }) {
  const [talks, setTalks] = useState<Talk[]>([{ id: 1, messages: [] }]);
  const [active, setActive] = useState(1);
  const [text, setText] = useState("");
  const [language, setLanguage] = useState("en-IN");
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const messages = talks.find(t => t.id === active)!.messages;

  useEffect(() => { end.current?.scrollIntoView(); }, [messages.length]);

  const add = (id: number, m: Message) =>
    setTalks(all => all.map(t => t.id === id ? { ...t, messages: [...t.messages, m] } : t));

  function newChat() {
    const id = Date.now();
    setTalks(all => [{ id, messages: [] }, ...all]);
    setActive(id);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    const id = active;
    add(id, { from: "you", text: question });
    setText("");
    setBusy(true);
    try {
      const r = await fetch(SERVER + "/ask", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, language }) });
      if (!r.ok) throw new Error();
      const data = await r.json();
      add(id, { from: "lokvani", text: [data.answer, ...data.steps].join("\n") });
    } catch {
      add(id, { from: "lokvani", text: "I can’t reach the server. Check that the backend is running." });
    }
    setBusy(false);
  }

  return (
    <div className="shell">
      <nav>
        <strong>LokVani</strong>
        <button onClick={newChat}>New chat</button>
        {talks.map(t => (
          <button key={t.id} className={t.id === active ? "talk on" : "talk"} onClick={() => setActive(t.id)}>
            {t.messages[0]?.text ?? "Empty chat"}
          </button>
        ))}
        <button className="talk out" onClick={onLogout}>Sign out, {user}</button>
      </nav>

      <main>
        <header>
          <span>Ask about a public service</span>
          <select aria-label="Language" value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="en-IN">English</option><option value="hi-IN">हिन्दी</option>
            <option value="bn-IN">বাংলা</option><option value="ta-IN">தமிழ்</option>
          </select>
        </header>
        <div className="messages" aria-live="polite">
          {!messages.length && <p className="empty">Try “I need an income certificate”.</p>}
          {messages.map((m, i) => <p key={i} className={m.from}>{m.text}</p>)}
          {busy && <p className="lokvani">Checking…</p>}
          <div ref={end} />
        </div>
        <form className="ask" onSubmit={send}>
          <input aria-label="Your question" value={text} onChange={e => setText(e.target.value)}
            placeholder="Type your question" />
          <button disabled={!text.trim() || busy}>Send</button>
        </form>
      </main>

      <aside>
        <h3>My documents</h3>
        <label className="upload">Add a photo or PDF
          <input type="file" accept="image/*,.pdf" hidden onChange={e => {
            const f = e.target.files?.[0];
            if (f) setFiles(all => [...all, f.name]);
          }} />
        </label>
        <ul>{files.map((f, i) => <li key={i}>{f}</li>)}</ul>
        <small>Preview only: files are not uploaded yet.</small>
      </aside>
    </div>
  );
}
