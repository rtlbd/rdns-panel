import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import type { Status, TenantStatus } from "./api";
import { count } from "./format";
import { Icon, type IconName } from "./icons";
import { t } from "./lang";
import { message } from "./server";
import { useSheet } from "./way";

export const STATUS: Record<Status, string> = {
  allowed: t("চলেছে", "Allowed"),
  blocked: t("Block", "Blocked"),
  rate_limited: t("সীমা পার", "Limited"),
  error: t("ব্যর্থ", "Failed"),
};

export const TENANT: Record<TenantStatus, string> = {
  active: t("সক্রিয়", "Active"),
  inactive: t("মেয়াদ শেষ", "Expired"),
  suspended: "Suspended",
};

export const Pill = ({ status }: { status: Status }) => <span className={`pill ${status}`}>{STATUS[status]}</span>;

export function Problem({ error }: { error: string | null }) {
  return error && <p className="problem" role="alert">{error}</p>;
}

/** Long names break after a dot, rather than anywhere. */
export const Name = ({ children }: { children: string }) =>
  children.split(".").map((part, index) => <Fragment key={index}>{index > 0 && <>.<wbr /></>}{part}</Fragment>);

/** One of several choices that are all in view, some with how many there are. */
export function Tabs<T extends string>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  counts?: Record<T, number>;
}) {
  return (
    <div className="tabs" role="group" aria-label={props.label}>
      {props.options.map(([value, text]) => (
        <button key={value} aria-pressed={value === props.value} onClick={() => props.onChange(value)}>
          {text}{props.counts && <small>{count(props.counts[value])}</small>}
        </button>
      ))}
    </div>
  );
}

/** The main numbers. The chosen one is in the chart below. */
export const Figures = <T extends string>(props: { value: T; options: [value: T, name: string, figure: string, note?: string][]; onChange: (value: T) => void }) => (
  <div className="figs" role="group" aria-label={t("গ্রাফে কী দেখাবে", "What the chart shows")}>
    {props.options.map(([value, name, figure, note]) => (
      <button key={value} aria-pressed={value === props.value} onClick={() => props.onChange(value)}>
        <span>{name}</span><b>{figure}</b>{note && <small>{note}</small>}
      </button>
    ))}
  </div>
);

export const Text = ({ icon, title, note }: { icon?: IconName | undefined; title: string; note: string }) => (
  <>
    {icon && <Icon name={icon} />}
    <span className="text">
      <b><Name>{title}</Name></b>
      <small>{note}</small>
    </span>
  </>
);

/** A line that leads to something. */
export function Go(props: {
  href?: string;
  onClick?: () => void;
  icon?: IconName;
  title: string;
  note: string;
  children?: ReactNode;
}) {
  const content = (
    <>
      <Text icon={props.icon} title={props.title} note={props.note} />
      {props.children}
      <Icon name="go" />
    </>
  );
  return props.href ? <a className="row" href={props.href}>{content}</a> : <button className="row" onClick={props.onClick}>{content}</button>;
}

/** Comes up from below on phones, and from the side elsewhere. */
export function Sheet(props: { over?: string; title: string; isPlace?: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useSheet(dialog, props.isPlace);
  const close = () => dialog.current!.close();
  return (
    <dialog
      ref={dialog}
      aria-label={props.title}
      // Not that of a sheet above it
      onClose={(event) => event.target === dialog.current && props.onClose()}
      onClick={(event) => event.target === dialog.current && close()}
    >
      <div className="sheet">
        <div className="dh">
          <div>
            {props.over && <small className="soft">{props.over}</small>}
            <h2><Name>{props.title}</Name></h2>
          </div>
          <button className="tool" aria-label={t("বন্ধ করুন", "Close")} onClick={close}><Icon name="close" /></button>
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
      {now && <p><span>{now.text}</span>{now.undo && <button onClick={undo}>{t("ফেরান", "Undo")}</button>}</p>}
    </div>
  );
}
