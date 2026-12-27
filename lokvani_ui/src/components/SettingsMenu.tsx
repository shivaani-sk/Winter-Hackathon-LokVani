import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronUp,
  Globe,
  Monitor,
  Moon,
  Settings,
  Sun,
} from "lucide-react";
import { LANGUAGES, useText, type TextKey } from "../i18n.ts";
import type { LanguageCode } from "../services/api.ts";
import type { ThemeMode } from "../theme.ts";

interface SettingsMenuProps {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  language: LanguageCode;
  onLanguageChange: (language: LanguageCode) => void;
}

const THEME_OPTIONS: { value: ThemeMode; labelKey: TextKey; Icon: typeof Sun }[] = [
  { value: "light", labelKey: "theme_light", Icon: Sun },
  { value: "dark", labelKey: "theme_dark", Icon: Moon },
  { value: "system", labelKey: "theme_system", Icon: Monitor },
];

export default function SettingsMenu({
  theme,
  onThemeChange,
  language,
  onLanguageChange,
}: SettingsMenuProps) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className="settings-menu-wrap" ref={containerRef}>
      <AnimatePresence>
        {open && (
          <motion.div
            className="settings-popover"
            role="dialog"
            aria-label={t("settings")}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="settings-section">
              <span className="settings-label">{t("change_theme")}</span>
              <div className="theme-segmented" role="radiogroup" aria-label={t("theme")}>
                {THEME_OPTIONS.map(({ value, labelKey, Icon }) => {
                  const active = theme === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={active ? "theme-option active" : "theme-option"}
                      onClick={() => onThemeChange(value)}
                    >
                      <Icon size={14} strokeWidth={2} aria-hidden="true" />
                      <span>{t(labelKey)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="settings-divider" />

            <div className="settings-section">
              <label className="settings-label" htmlFor="settings-language">
                <Globe size={13} strokeWidth={2} aria-hidden="true" />
                <span>{t("preferred_language")}</span>
              </label>
              <div className="settings-lang-list" id="settings-language" role="radiogroup" aria-label={t("preferred_language")}>
                {LANGUAGES.map((l) => {
                  const active = language === l.code;
                  return (
                    <button
                      key={l.code}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={active ? "settings-lang-item active" : "settings-lang-item"}
                      onClick={() => onLanguageChange(l.code)}
                    >
                      <span>{l.label}</span>
                      {active && <Check size={14} strokeWidth={2.4} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        className={open ? "btn-settings active" : "btn-settings"}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Settings size={16} strokeWidth={1.9} className={open ? "settings-gear open" : "settings-gear"} aria-hidden="true" />
        <span>{t("settings")}</span>
        <ChevronUp
          size={15}
          strokeWidth={2}
          className={open ? "settings-chevron open" : "settings-chevron"}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}
