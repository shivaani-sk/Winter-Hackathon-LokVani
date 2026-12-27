import { useEffect, useState } from "react";
import { LANGUAGES, LanguageContext, translate } from "./i18n.ts";
import Login from "./pages/Login.tsx";
import Chat from "./pages/Chat.tsx";
import type { LanguageCode } from "./services/api.ts";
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

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = translate(language, "page_title");
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Private browsing: the choice just isn't remembered
    }
  }, [language]);

  return (
    <LanguageContext value={language}>
      {user ? (
        <Chat
          user={user}
          language={language}
          onLanguageChange={setLanguage}
          onLogout={() => setUser("")}
        />
      ) : (
        <Login language={language} onLanguageChange={setLanguage} onLogin={setUser} />
      )}
    </LanguageContext>
  );
}
