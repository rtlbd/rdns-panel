import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import type { Row, Status, TenantStatus } from "./api";
import { count } from "./format";
import { Icon, type IconName } from "./icons";
import { message } from "./server";

export const STATUS: Record<Status, string> = {
  allowed: "চলেছে",
  blocked: "Block",
  rate_limited: "সীমা পার",
  error: "ব্যর্থ",
};

export const TENANT: Record<TenantStatus, string> = {
  active: "সক্রিয়",
  inactive: "মেয়াদ শেষ",
  suspended: "Suspended",
};

export const Pill = ({ status }: { status: Status }) => <span className={`pill ${status}`}>{STATUS[status]}</span>;

export function Problem({ error }: { error: string | null }) {
  return error && <p className="problem" role="alert">{error}</p>;
}

/** Long names break after a dot, rather than anywhere. */
export const Name = ({ children }: { children: string }) =>
  children.split(".").map((part, index) => <Fragment key={index}>{index > 0 && <>.<wbr /></>}{part}</Fragment>);

/** One of several choices that are all in view. `counts` are above them. */
export function Tabs<T extends string>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  counts?: Record<T, number>;
}) {
  return (
    <div className={props.counts ? "tabs tall" : "tabs"} role="group" aria-label={props.label}>
      {props.options.map(([value, text]) => (
        <button key={value} aria-pressed={value === props.value} onClick={() => props.onChange(value)}>
          {props.counts && <b>{count(props.counts[value])}</b>}
          {text}
        </button>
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
        <b><Name>{props.title}</Name></b>
        <small>{props.note}</small>
      </span>
      {props.children}
      <Icon name="go" />
    </>
  );
  return props.href ? <a className="row" href={props.href}>{content}</a> : <button className="row" onClick={props.onClick}>{content}</button>;
}

/** How much each value has of `all`. */
export function Bars(props: { rows: Row[]; all: number; value?: (row: Row) => string; href?: ((row: Row) => string) | undefined }) {
  if (props.rows.length === 0) return <p className="empty">এই সময়ে কিছু নেই</p>;
  return (
    <ul className="bars">
      {props.rows.map((row) => {
        const content = (
          <>
            <span className="name">{row.value}</span>
            <b>{props.value?.(row) ?? count(row.count)}</b>
            <span className="bar"><i style={{ width: `${(100 * row.count) / Math.max(props.all, 1)}%` }} /></span>
          </>
        );
        return <li key={row.value}>{props.href ? <a href={props.href(row)}>{content}</a> : <div>{content}</div>}</li>;
      })}
    </ul>
  );
}

/** Comes up from below on phones, and in the middle elsewhere. */
export function Sheet(props: { over?: string; title: string; onClose: () => void; children: ReactNode }) {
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
            {props.over && <small className="soft">{props.over}</small>}
            <h2><Name>{props.title}</Name></h2>
          </div>
          <button className="round" aria-label="বন্ধ করুন" onClick={close}><Icon name="close" /></button>
        </div>
        {props.children}
      </div>
    </dialog>
  );
}

/** Several choices of a form, of which one is taken. */
export function Choice<T extends string>(props: {
  label: string;
  name: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange?: (value: T) => void;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={props.label}>
      {props.options.map(([value, text]) => (
        <label key={value}>
          <input
            type="radio"
            name={props.name}
            value={value}
            {...(props.onChange
              ? { checked: value === props.value, onChange: () => props.onChange!(value) }
              : { defaultChecked: value === props.value })}
          />
          <span>{text}</span>
        </label>
      ))}
    </div>
  );
}

/** A change that takes a while and can fail. Resolves to whether it worked. */
export function useWork() {
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (problem) {
      setError(message(problem));
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** With the fields of the form that is sent. */
  const submit = (work: (field: (name: string) => string) => Promise<unknown>) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => work((name) => String(form.get(name) ?? "")));
  };
  return { error, isBusy, run, submit };
}

interface Said {
  text: string;
  undo: (() => Promise<unknown>) | undefined;
}
let said: Said | null = null;
let timer: number | undefined;
const watching = new Set<() => void>();

function tell(what: Said | null) {
  said = what;
  watching.forEach((changed) => changed());
}

/** Shows for a while what has happened, and how to undo it. */
export function say(text: string, undo?: () => Promise<unknown>) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => tell(null), 6000);
  tell({ text, undo });
}

export function Toast() {
  const subscribe = (changed: () => void) => {
    watching.add(changed);
    return () => void watching.delete(changed);
  };
  const now = useSyncExternalStore(subscribe, () => said);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Only what is opened last is above an open sheet.
    if (!now) return;
    const element = ref.current;
    element?.showPopover?.();
    return () => element?.hidePopover?.();
  }, [now]);
  const undo = () => {
    tell(null);
    now!.undo!().catch((problem: unknown) => say(message(problem)));
  };
  return (
    <div className="toast" role="status" popover="manual" ref={ref}>
      {now && <p><span>{now.text}</span>{now.undo && <button onClick={undo}>ফেরান</button>}</p>}
    </div>
  );
}
