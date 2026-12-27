import { useEffect, useState } from "react";
import { MotionConfig } from "framer-motion";
import { LANGUAGES, LanguageContext, translate } from "./i18n.ts";
import Login from "./pages/Login.tsx";
import Chat from "./pages/Chat.tsx";
import type { LanguageCode } from "./services/api.ts";
import { applyTheme, getSavedTheme, saveTheme, type ThemeMode } from "./theme.ts";
import "./App.css";

const STORAGE_KEY = "lokvani-language";

function savedLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.find((l) => l.code === saved)?.code ?? "en";
  } catch {
    return "en";
  }
}

export default function App() {
  const [user, setUser] = useState("");
  const [language, setLanguage] = useState<LanguageCode>(savedLanguage);
  const [theme, setTheme] = useState<ThemeMode>(getSavedTheme);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = translate(language, "page_title");
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Private browsing: the choice just isn't remembered
    }
  }, [language]);

  useEffect(() => {
    applyTheme(theme);
    saveTheme(theme);
    if (theme !== "system" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyTheme("system");
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [theme]);

  return (
    <MotionConfig reducedMotion="user">
      <LanguageContext value={language}>
        {user ? (
          <Chat
            user={user}
            language={language}
            onLanguageChange={setLanguage}
            theme={theme}
            onThemeChange={setTheme}
            onLogout={() => setUser("")}
          />
        ) : (
          <Login
            language={language}
            onLanguageChange={setLanguage}
            theme={theme}
            onThemeChange={setTheme}
            onLogin={setUser}
          />
        )}
      </LanguageContext>
    </MotionConfig>
  );
}
