import { t } from "./lang";

/** Bengali names of months, but the digits that the rest has */
const LOCALE = t("bn-BD-u-nu-latn", "en-GB");
const whole = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export const count = (value: number) => whole.format(value);
/** Such as "1 day" and "2 days". Bengali needs no plural, so this is for English. */
export const plural = (value: number, one: string, more: string) => `${count(value)} ${value === 1 ? one : more}`;
export const short = (value: number) => (value < 100_000 ? whole.format(value) : compact.format(value));

export function share(part: number, all: number): string {
  if (all === 0) return "–";
  if (part === 0) return "0%";
  const percent = (100 * part) / all;
  if (percent < 0.1) return "<0.1%";
  return `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

export function ms(value: number | null): string {
  if (value === null) return "–";
  if (value < 0.1) return "<0.1 ms";
  return `${value < 10 ? value.toFixed(1) : count(Math.round(value))}\u00a0ms`;
}

export const clock = (time: string | number, seconds = false) =>
  new Date(time).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds && { second: "2-digit" }),
  });

/** With the day, for longer times. */
export const day = (time: string | number, isWithTime = false) =>
  new Date(time).toLocaleString(LOCALE, {
    day: "numeric",
    month: "short",
    ...(isWithTime && { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  });

/** For what can be years away */
export const date = (time: string) =>
  new Date(time).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" });

export function duration(seconds: number): string {
  const [days, hours, minutes] = [seconds / 86400, (seconds / 3600) % 24, (seconds / 60) % 60].map(Math.floor);
  if (days) return t(`${days} দিন`, `${plural(days, "day", "days")}`);
  if (hours) return t(`${hours} ঘণ্টা`, `${plural(hours, "hour", "hours")}`);
  return minutes ? t(`${minutes} মিনিট`, `${plural(minutes, "minute", "minutes")}`) : t("এইমাত্র", "just now");
}

export function ago(time: string): string {
  const seconds = (Date.now() - Date.parse(time)) / 1000;
  return seconds < 60 ? t("এইমাত্র", "just now") : t(`${duration(seconds)} আগে`, `${duration(seconds)} ago`);
}

/** Whether the server can look for this as the address of a client. */
export function isAddress(text: string): boolean {
  if (text.includes(":")) return /^[0-9a-f:.]+$/i.test(text) && text.split(":").length > 2;
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(text) && text.split(".").every((part) => Number(part) < 256);
}

/** Of memory and disks. */
export function bytes(value: number): string {
  const power = value < 1024 ? 0 : Math.min(Math.floor(Math.log2(value) / 10), 4);
  const size = value / 1024 ** power;
  return `${size.toFixed(size < 10 && power > 0 ? 1 : 0)}\u00a0${["B", "KB", "MB", "GB", "TB"][power]}`;
}
