import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { ArrowRight, MessageSquareText, Moon, Sun } from "lucide-react";
import LanguagePicker from "../components/LanguagePicker.tsx";
import { useText, type TextKey } from "../i18n.ts";
import type { LanguageCode } from "../services/api.ts";
import { resolveTheme, type ThemeMode } from "../theme.ts";

const GREETINGS = [
  { lang: "hi", label: "हिन्दी", text: "आपकी भाषा में मदद" },
  { lang: "ta", label: "தமிழ்", text: "உங்கள் மொழியில் உதவி" },
  { lang: "te", label: "తెలుగు", text: "మీ భాషలో సహాయం" },
  { lang: "kn", label: "ಕನ್ನಡ", text: "ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಸಹಾಯ" },
  { lang: "ml", label: "മലയാളം", text: "നിങ്ങളുടെ ഭാഷയിൽ സഹായം" },
  { lang: "bn", label: "বাংলা", text: "আপনার ভাষায় সাহায্য" },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.06,
    },
  },
};

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
  },
};

interface LoginProps {
  language: LanguageCode;
  onLanguageChange: (language: LanguageCode) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onLogin: (name: string) => void;
}

export default function Login({
  language,
  onLanguageChange,
  theme,
  onThemeChange,
  onLogin,
}: LoginProps) {
  const t = useText();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<TextKey | "">("");

  const isDark = resolveTheme(theme) === "dark";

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
        {/* Slowly drifting monochromatic ombre blotches */}
        <div className="ombre-stage" aria-hidden="true">
          <span className="ombre-blob blob-a" />
          <span className="ombre-blob blob-b" />
          <span className="ombre-blob blob-c" />
        </div>
        <div className="brand-glow" aria-hidden="true" />

        <motion.div
          className="brand-content"
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
        >
          <motion.div className="brand-mark-row" variants={fadeUp}>
            <span className="brand-icon" aria-hidden="true">
              <MessageSquareText size={22} strokeWidth={1.85} />
            </span>
            <span className="brand-pill">{t("pill")}</span>
          </motion.div>

          <motion.h1 className="brand-title" variants={fadeUp}>
            LokVani
          </motion.h1>

          <motion.p className="brand-subtitle" variants={fadeUp}>
            {t("subtitle")}
          </motion.p>

          <motion.ul
            className="greeting-list"
            aria-label={t("supported_languages")}
            variants={staggerContainer}
          >
            {GREETINGS.map((g) => (
              <motion.li
                key={g.lang}
                className="greeting-card"
                lang={g.lang}
                variants={fadeUp}
                whileHover={{ x: 4, backgroundColor: "rgba(255, 255, 255, 0.13)" }}
                transition={{ duration: 0.2 }}
              >
                <span className="greeting-label">{g.label}</span>
                <span className="greeting-text">{g.text}</span>
              </motion.li>
            ))}
          </motion.ul>
        </motion.div>
      </section>

      <section className="auth-panel">
        <div className="auth-toolbar">
          <button
            type="button"
            className="btn-theme-mini"
            onClick={() => onThemeChange(isDark ? "light" : "dark")}
            aria-label={t("change_theme")}
            title={t(isDark ? "theme_light" : "theme_dark")}
          >
            {isDark ? <Sun size={15} strokeWidth={2} /> : <Moon size={15} strokeWidth={2} />}
          </button>
          <LanguagePicker language={language} onChange={onLanguageChange} />
        </div>

        <motion.form
          className="auth-card"
          onSubmit={submit}
          noValidate
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.42, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
        >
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
            <motion.p
              className="error-banner"
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
            >
              {t(error)}
            </motion.p>
          )}

          <motion.button
            type="submit"
            className="btn-primary btn-full"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.985 }}
          >
            <span>{t("sign_in")}</span>
            <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
          </motion.button>

          <p className="demo-note">
            <span className="dot" aria-hidden="true" />
            {t("demo_note")}
          </p>
        </motion.form>
      </section>
    </div>
  );
}
