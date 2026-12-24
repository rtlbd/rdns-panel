const whole = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export const count = (value: number) => whole.format(value);
export const short = (value: number) => (value < 10_000 ? whole.format(value) : compact.format(value));

export function share(part: number, all: number): string {
  if (all === 0) return "–";
  if (part === 0) return "0%";
  const percent = (100 * part) / all;
  if (percent > 0 && percent < 0.1) return "<0.1%";
  return `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

export function ms(value: number | null): string {
  if (value === null) return "–";
  if (value < 0.1) return "<0.1 ms";
  return `${value < 10 ? value.toFixed(1) : count(Math.round(value))} ms`;
}

export const clock = (time: string | number, seconds = false) =>
  new Date(time).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds && { second: "2-digit" }),
  });

export const day = (time: string) => new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function duration(seconds: number): string {
  const [days, hours, minutes] = [seconds / 86400, (seconds / 3600) % 24, (seconds / 60) % 60].map(Math.floor);
  if (days) return `${days} d ${hours} h`;
  if (hours) return `${hours} h ${minutes} min`;
  return minutes ? `${minutes} min` : "under a minute";
}
