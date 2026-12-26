// Day or night, and the language.

import { useState, useSyncExternalStore } from "react";
import { Icon } from "./icons";
import { lang, setLang, t } from "./lang";
import { Choice } from "./parts";

const THEMES = [["auto", t("ডিভাইসের মতো", "Like the device")], ["light", t("দিন", "Day")], ["dark", t("রাত", "Night")]] as const;
type Theme = (typeof THEMES)[number][0];

function setTheme(theme: Theme) {
  localStorage.setItem("theme", theme);
  // look.js draws it.
  window.dispatchEvent(new Event("look"));
}

function subscribe(changed: () => void) {
  const watcher = new MutationObserver(changed);
  watcher.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => watcher.disconnect();
}
const useDark = () => useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === "dark");

/** One tap for each */
export function QuickLook() {
  const isDark = useDark();
  return (
    <div className="look">
      <button className="tool" aria-label={isDark ? t("দিনের থিম", "Day theme") : t("রাতের থিম", "Night theme")} onClick={() => setTheme(isDark ? "light" : "dark")}><Icon name={isDark ? "sun" : "moon"} /></button>
      <button className="tool" lang={lang === "en" ? "bn" : "en"} onClick={() => setLang(lang === "en" ? "bn" : "en")} aria-label={lang === "en" ? "বাংলা" : "English"}>{lang === "en" ? "বাং" : "EN"}</button>
    </div>
  );
}

export function Look() {
  const [theme, choose] = useState<Theme>(() => {
    const saved = localStorage.getItem("theme");
    return saved === "light" || saved === "dark" ? saved : "auto";
  });
  return (
    <section>
      <h2>{t("প্যানেলের চেহারা", "Look of the panel")}</h2>
      <div className="stack looks">
        <Choice label={t("থিম", "Theme")} name="theme" options={THEMES} value={theme} onChange={(theme) => (choose(theme), setTheme(theme))} />
        <Choice label={t("ভাষা", "Language")} name="lang" options={[["bn", "বাংলা"], ["en", "English"]] as const} value={lang} onChange={setLang} />
      </div>
    </section>
  );
}
