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
