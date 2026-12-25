import { useEffect, useRef, type ReactNode } from "react";
import type { Row, Status } from "./api";
import { count } from "./format";
import { Icon, type IconName } from "./icons";

export const STATUS: Record<Status, string> = {
  allowed: "চলেছে",
  blocked: "Block",
  rate_limited: "সীমা পার",
  error: "ব্যর্থ",
};

export const Pill = ({ status }: { status: Status }) => <span className={`pill ${status}`}>{STATUS[status]}</span>;

export function Problem({ error }: { error: string | null }) {
  return error && <p className="problem" role="alert">{error}</p>;
}

/** One of several choices that share a line. */
export function Tabs<T extends string>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="tabs" role="group" aria-label={props.label}>
      {props.options.map(([value, text]) => (
        <button key={value} aria-pressed={value === props.value} onClick={() => props.onChange(value)}>{text}</button>
      ))}
    </div>
  );
}

/** A line that leads to something. */
export function Go(props: {
  href?: string;
  onClick?: () => void;
  icon?: IconName;
  warn?: boolean;
  title: string;
  note: string;
  children?: ReactNode;
}) {
  const content = (
    <>
      {props.icon && <i className={props.warn ? "ico w" : "ico"}><Icon name={props.icon} /></i>}
      <span className="text">
        <b>{props.title}</b>
        <small>{props.note}</small>
      </span>
      {props.children}
      <Icon name="go" />
    </>
  );
  return props.href ? <a className="row" href={props.href}>{content}</a> : <button className="row" onClick={props.onClick}>{content}</button>;
}

/** How much each value has of `all`. */
export function Bars(props: { rows: Row[]; all: number; value?: (row: Row) => string; href?: (row: Row) => string }) {
  if (props.rows.length === 0) return <p className="empty">এই সময়ে কিছু নেই</p>;
  return (
    <ul className="bars">
      {props.rows.map((row) => (
        <li key={row.value}>
          <p>
            {props.href ? <a href={props.href(row)}>{row.value}</a> : <span>{row.value}</span>}
            <b>{props.value?.(row) ?? count(row.count)}</b>
          </p>
          <div className="bar"><i style={{ width: `${(100 * row.count) / Math.max(props.all, 1)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** Comes up from below on phones, and in the middle elsewhere. */
export function Sheet(props: { over: string; title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  const close = () => dialog.current!.close();
  return (
    <dialog
      ref={dialog}
      aria-label={props.title}
      onClose={props.onClose}
      onClick={(event) => event.target === dialog.current && close()}
    >
      <div className="sheet">
        <div className="dh">
          <div>
            <small className="soft">{props.over}</small>
            <h2>{props.title}</h2>
          </div>
          <button className="round" aria-label="বন্ধ করুন" onClick={close}><Icon name="close" /></button>
        </div>
        {props.children}
      </div>
    </dialog>
  );
}
