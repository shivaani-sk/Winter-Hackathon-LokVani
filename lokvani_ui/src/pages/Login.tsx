import { useState, type FormEvent } from "react";
import LanguagePicker from "../components/LanguagePicker.tsx";
import { useText, type TextKey } from "../i18n.ts";
import type { LanguageCode } from "../services/api.ts";

const GREETINGS = [
  { lang: "hi", label: "हिन्दी", text: "आपकी भाषा में मदद" },
  { lang: "ta", label: "தமிழ்", text: "உங்கள் மொழியில் உதவி" },
  { lang: "te", label: "తెలుగు", text: "మీ భాషలో సహాయం" },
  { lang: "kn", label: "ಕನ್ನಡ", text: "ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಸಹಾಯ" },
  { lang: "ml", label: "മലയാളം", text: "നിങ്ങളുടെ ഭാഷയിൽ സഹായം" },
  { lang: "bn", label: "বাংলা", text: "আপনার ভাষায় সাহায্য" },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

interface LoginProps {
  language: LanguageCode;
  onLanguageChange: (language: LanguageCode) => void;
  onLogin: (name: string) => void;
}

export default function Login({ language, onLanguageChange, onLogin }: LoginProps) {
  const t = useText();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<TextKey | "">("");

  function submit(e: FormEvent) {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      return setError("err_email");
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      return setError("err_email_format");
    }
    if (password.length < 6) {
      return setError("err_password");
    }
    setError("");
    onLogin(trimmedEmail.split("@")[0]); // demo only: nothing is checked or stored
  }

  return (
    <div className="login-page">
      <section className="brand-panel" aria-label="About LokVani">
        <div className="brand-glow" aria-hidden="true" />
        <div className="brand-content">
          <div className="brand-mark-row">
            <span className="brand-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a9 9 0 0 1 9 9c0 4.2-2.9 7.8-6.9 8.7L9 21l.9-3.6A9 9 0 0 1 12 3Z" />
                <path d="M8.5 11.5h7" />
                <path d="M8.5 14.5h4.5" />
              </svg>
            </span>
            <span className="brand-pill">{t("pill")}</span>
          </div>

          <h1 className="brand-title">LokVani</h1>
          <p className="brand-subtitle">
            {t("subtitle")}
          </p>

          <ul className="greeting-list" aria-label={t("supported_languages")}>
            {GREETINGS.map((g) => (
              <li key={g.lang} className="greeting-card" lang={g.lang}>
                <span className="greeting-label">{g.label}</span>
                <span className="greeting-text">{g.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-language">
          <LanguagePicker language={language} onChange={onLanguageChange} />
        </div>
        <form className="auth-card" onSubmit={submit} noValidate>
          <div className="auth-header">
            <h2>{t("sign_in")}</h2>
            <p>{t("sign_in_intro")}</p>
          </div>

          <div className="field">
            <label htmlFor="login-email">{t("email")}</label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
              }}
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">{t("password")}</label>
            <div className="password-wrap">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                placeholder={t("password_hint")}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError("");
                }}
              />
              <button
                type="button"
                className="ghost-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={t(showPassword ? "hide_password" : "show_password")}
              >
                {t(showPassword ? "hide" : "show")}
              </button>
            </div>
          </div>

          {error && (
            <p className="error-banner" role="alert">
              {t(error)}
            </p>
          )}

          <button type="submit" className="btn-primary btn-full">
            <span>{t("sign_in")}</span>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </button>

          <p className="demo-note">
            <span className="dot" aria-hidden="true" />
            {t("demo_note")}
          </p>
        </form>
      </section>
    </div>
  );
}
