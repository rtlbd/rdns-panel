import type { ReactNode } from "react";
import type { Status } from "./api";

export const STATUS: Record<Status, string> = {
  allowed: "Allowed",
  blocked: "Blocked",
  rate_limited: "Rate limited",
  error: "Error",
};

export function StatusLabel({ status }: { status: Status }) {
  return (
    <span className="status">
      <i className={`swatch ${status}`} />
      {STATUS[status]}
    </span>
  );
}

export function Card(props: { title: string; note?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`card ${props.className ?? ""}`}>
      <header>
        <h2>{props.title}</h2>
        {props.note}
      </header>
      {props.children}
    </section>
  );
}

/** One of several choices, which are all visible. */
export function Choice<T extends string>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="choice" role="group" aria-label={props.label}>
      {props.options.map(([value, text]) => (
        <button key={value} aria-pressed={value === props.value} onClick={() => props.onChange(value)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Problem({ error }: { error: string | null }) {
  return error && <p className="problem" role="alert">{error}</p>;
}

export function Logo() {
  return (
    <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" className="allowed" />
      <path d="M8 22V10h7a4 4 0 0 1 0 8H8m7 0 5 4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="22" r="2" fill="#fff" />
    </svg>
  );
}
