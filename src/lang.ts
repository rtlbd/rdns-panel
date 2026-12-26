// The panel is in Bengali and English. Both texts are next to each other where they
// are used, so that neither can be forgotten.

const KEY = "lang";
type Lang = "bn" | "en";

function chosen(): Lang {
  try {
    return localStorage.getItem(KEY) === "en" ? "en" : "bn";
  } catch {
    return "bn";
  }
}

/** Doesn't change while the page is open, so texts can be constants, too. */
export const lang = chosen();

export const t = <T>(bengali: T, english: T): T => (lang === "en" ? english : bengali);

export function setLang(to: Lang) {
  localStorage.setItem(KEY, to);
  window.location.reload();
}
