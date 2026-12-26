import { useEffect, useState, type FormEvent } from "react";
import { useData } from "./api";
import { ago, count } from "./format";
import { Icon } from "./icons";
import { Choice, Go, Problem, say, Sheet, Tabs, useWork } from "./parts";
import { send } from "./server";

type Kind = "bd" | "block" | "allow";

/** Those of both APIs: `kind` is only in one of them, `route` in the other. */
interface List {
  /** `null` for lists that only the configuration can change */
  id: string | null;
  kind?: "block" | "allow";
  name: string;
  source: string | null;
  format?: string;
  route?: string;
  enabled: boolean;
  configured?: boolean;
  rules?: number | null;
  names?: number | null;
  updated_at: string | null;
  error: string | null;
}
interface Name {
  name: string;
  kind?: "block" | "allow";
  route?: string;
  note: string;
  covered_by: string | null;
}
interface Checked {
  name: string;
  blocked: boolean;
  by: string | null;
  list: string | null;
  rule: string | null;
  bd: { by: string; list: string | null; rule: string; route: string } | null;
}

const KINDS = [["bd", "BD ডোমেইন"], ["block", "Blocklist"], ["allow", "Allowlist"]] as const;
const HINT: Record<Kind, string> = {
  bd: "সাবস্ক্রিপশন থাকলে এসব নাম চলে, মেয়াদ শেষ হলে চলে না। বাকি সব সাইট সবার চলে।",
  block: "এসব নাম সবার জন্য বন্ধ। তবে List কখনো BD ডোমেইন আটকায় না, শুধু একক নাম আটকায়।",
  allow: "এসব নাম Blocklist-এর List-এ থাকলেও খোলা থাকে।",
};
const FORMATS = [["adblock", "Adblock"], ["hosts", "Hosts"], ["domain", "Domain"]] as const;
const size = (list: List) => list.rules ?? list.names ?? null;

export function Lists({ search }: { search: string }) {
  const [chosen, setKind] = useState<Kind | null>(null);
  const bd = useData<{ routes: string[] }>("bd", 60);
  // Servers without Bangladeshi names start with the next one.
  const kind = chosen ?? (bd.isMissing ? "block" : "bd");
  const at = kind === "bd" ? "bd/" : "";
  const lists = useData<{ lists: List[] }>(`${at}lists`, 15);
  const names = useData<{ names: Name[] }>(`${at}names`, 15);
  const [open, setOpen] = useState<string | null>(null);
  const [openName, setOpenName] = useState<string | null>(null);
  const [isAdding, setAdding] = useState(false);
  /** Empty if it isn't known yet */
  const [checking, setChecking] = useState<string | null>(null);
  const asked = new URLSearchParams(search).get("check");
  useEffect(() => setChecking(asked), [asked]);
  const endCheck = () => {
    setChecking(null);
    if (asked) window.location.replace("#/lists");
  };
  const work = useWork();
  const reload = () => (lists.reload(), names.reload());
  const isReady = !lists.isStale && !names.isStale;
  const ofKind = <T extends { kind?: "block" | "allow" }>(all: T[] | undefined) =>
    (isReady && all?.filter((one) => kind === "bd" || one.kind === kind)) || [];
  const [shown, own] = [ofKind(lists.data?.lists), ofKind(names.data?.names)];
  const routes = bd.data?.routes ?? [];
  const toggle = async (list: List) => {
    const set = (enabled: boolean) => send("PATCH", `${at}lists/${list.id}`, { enabled });
    if (!(await work.run(() => set(!list.enabled)))) return;
    if (kind === "bd" && list.enabled) say("বন্ধ। মেয়াদ শেষ tenant-রাও এখন এসব নাম পাবে", () => set(true).then(reload));
    reload();
  };
  // Lists of the configuration have no ID, and nothing to change.
  const current = open ? shown.find((list) => list.id === open) : undefined;
  const currentName = own.find(({ name }) => name === openName);
  const tabs = <Tabs label="কোন তালিকা" value={kind} options={KINDS} onChange={setKind} />;
  if (lists.isMissing) {
    return (
      <>
        <div className="top"><h1>তালিকা</h1></div>
        {tabs}
        <p className="empty">{kind === "bd" ? "এই সার্ভারের কনফিগে bd-domain-list ধরনের group নেই।" : "এই সার্ভারের কোনো group-এ lists-file নেই, তাই এখান থেকে তালিকা বদলানো যায় না।"}</p>
      </>
    );
  }
  return (
    <>
      <div className="top">
        <h1>তালিকা</h1>
        <button className="btn" onClick={() => setChecking("")}><Icon name="search" />নাম যাচাই</button>
        <button className="btn go" onClick={() => setAdding(true)}><Icon name="plus" />নতুন</button>
      </div>
      {tabs}
      <p className="hint">{HINT[kind]}</p>
      <Problem error={lists.error ?? names.error ?? work.error} />
      <div className="halves">
        <section className="panel">
          <h2>List {isReady && <span className="soft">{count(shown.reduce((sum, list) => sum + (list.enabled ? (size(list) ?? 0) : 0), 0))}টা {kind === "bd" ? "নাম" : "নিয়ম"} চালু</span>}</h2>
          {shown.length > 0 ? (
            <ul className="list">
              {shown.map((list) => (
                <li key={list.id ?? list.name} className={list.enabled ? "with" : "with off"}>
                  <button className="row" disabled={!list.id} onClick={() => setOpen(list.id)}>
                    <span className="text">
                      <b>{list.name}</b>
                      <small className={list.error && list.enabled ? "bad" : ""}>{state(list)}{!list.id && ", কনফিগে লেখা"}</small>
                    </span>
                  </button>
                  {list.id && (
                    <button className="sw" role="switch" aria-checked={list.enabled} aria-label={`${list.name} চালু`} disabled={work.isBusy} onClick={() => void toggle(list)}><i /></button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            isReady && lists.data && <p className="empty">কোনো list নেই।</p>
          )}
        </section>
        <section className="panel">
          <h2>একক নাম {isReady && <span className="soft">{count(own.length)}টা</span>}</h2>
          {own.length > 0 ? (
            <ul className="list">
              {own.map((one) => (
                <li key={one.name}>
                  <Go
                    title={one.name}
                    note={one.covered_by ? `কাজে লাগছে না, উপরে ${one.covered_by} আছে` : (one.route ?? (one.kind === "block" ? "সবার জন্য বন্ধ" : "সবার জন্য খোলা"))}
                    onClick={() => setOpenName(one.name)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            isReady && names.data && <p className="empty">এখনো কোনো নাম যোগ হয়নি।</p>
          )}
        </section>
      </div>
      {checking !== null && <Check key={checking} asked={checking} onClose={endCheck} />}
      {current && <Details key={current.id} at={at} list={current} routes={routes} onClose={() => setOpen(null)} onChange={reload} />}
      {currentName && <NameDetails at={at} one={currentName} routes={routes} onClose={() => setOpenName(null)} onChange={reload} />}
      {isAdding && <Add kind={kind} routes={routes} onClose={() => setAdding(false)} onDone={() => (setAdding(false), reload())} />}
    </>
  );
}

function state(list: List): string {
  if (!list.enabled) return "বন্ধ";
  if (list.error) return "নতুন কপি আনা যায়নি";
  const number = size(list);
  if (number === null) return "এখনো আনা হয়নি";
  return list.route ? `${count(number)}টা নাম, ${list.route}` : `${count(number)}টা নিয়ম`;
}

interface Props {
  /** How the paths of the API begin */
  at: string;
  routes: string[];
  onClose: () => void;
  onChange: () => void;
}

const Routes = ({ routes, ...rest }: { routes: string[]; name: string; value: string; onChange?: (route: string) => void }) => (
  <div className="stack">
    <b>কোন route দিয়ে যাবে</b>
    <Choice label="কোন route" options={routes.map((route) => [route, route] as const)} {...rest} />
  </div>
);

function Details({ at, list, routes, onClose, onChange }: Props & { list: List }) {
  const { error, isBusy, run } = useWork();
  const path = `${at}lists/${list.id}`;
  const [isNaming, setNaming] = useState(false);
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    setNaming(false);
    if (name !== list.name) void change(() => send("PATCH", path, { name }), "নাম বদলেছে");
  };
  const change = async (work: () => Promise<unknown>, text: string, isLast = false) => {
    if (!(await run(work))) return;
    say(text);
    onChange();
    if (isLast) onClose();
  };
  return (
    <Sheet over="List" title={list.name} onClose={onClose}>
      {isNaming ? (
        <form className="ask naming" onSubmit={rename}>
          <input className="f" name="name" defaultValue={list.name} required maxLength={100} autoFocus aria-label="List-এর নতুন নাম" />
          <button className="btn go">রাখুন</button>
        </form>
      ) : (
        <button className="link" disabled={isBusy} onClick={() => setNaming(true)}>নাম বদলান</button>
      )}
      <code className="lu">{list.source}</code>
      <dl className="kv">
        <div><dt>{at ? "নাম" : "নিয়ম"}</dt><dd>{count(size(list) ?? 0)}</dd></div>
        {list.format && <div><dt>ধরন</dt><dd>{list.format}</dd></div>}
        <div><dt>শেষ আনা</dt><dd>{list.updated_at ? ago(list.updated_at) : "–"}</dd></div>
      </dl>
      {list.error && <p className="problem below">নতুন কপি আনা যায়নি: {list.error}</p>}
      {list.route && routes.length > 1 && (
        <div className="below">
          <Routes routes={routes} name="route" value={list.route} onChange={(route) => void change(() => send("PATCH", path, { route }), `এখন থেকে ${route} দিয়ে যাবে`)} />
        </div>
      )}
      <div className="acts">
        {!list.configured && <button className="btn kill" disabled={isBusy} onClick={() => void change(() => send("DELETE", path), "List মোছা হয়েছে", true)}>মুছুন</button>}
        <button className="btn" disabled={isBusy} onClick={() => void change(() => send("POST", `${path}/refresh`), "List আনা হয়েছে")}>{isBusy ? "হচ্ছে…" : "এখনই আনুন"}</button>
      </div>
      {list.configured && <p className="note">এটা কনফিগ ফাইলে লেখা, তাই এখান থেকে মোছা যায় না।</p>}
      <Problem error={error} />
    </Sheet>
  );
}

function NameDetails({ at, one, routes, onClose, onChange }: Props & { one: Name }) {
  const { error, isBusy, run } = useWork();
  const { name, kind, route, note } = one;
  const add = (route?: string) => send("POST", `${at}names`, { name, note, ...(kind && { kind }), ...(route && { route }) });
  const move = async (to: string) => {
    if (!(await run(() => add(to)))) return;
    say(`এখন থেকে ${to} দিয়ে যাবে`);
    onChange();
  };
  const remove = async () => {
    if (!(await run(() => send("DELETE", `${at}names/${encodeURIComponent(name)}`)))) return;
    say(`${name} মোছা হয়েছে`, () => add(route).then(onChange));
    onChange();
    onClose();
  };
  return (
    <Sheet over="একক নাম" title={name} onClose={onClose}>
      <p className="soft">এই নাম আর তার নিচের সবকিছু{kind && (kind === "block" ? " সবার জন্য বন্ধ" : " সবার জন্য খোলা")}।</p>
      {note && <p className="why">{note}</p>}
      {route && routes.length > 1 && <div className="below"><Routes routes={routes} name="route" value={route} onChange={(to) => void move(to)} /></div>}
      <Problem error={error} />
      <div className="acts"><button className="btn kill" disabled={isBusy} onClick={() => void remove()}>মুছুন</button></div>
    </Sheet>
  );
}

function Add({ kind, routes, onClose, onDone }: { kind: Kind; routes: string[]; onClose: () => void; onDone: () => void }) {
  const [what, setWhat] = useState<"name" | "list">("name");
  const { error, isBusy, submit } = useWork();
  const isBd = kind === "bd";
  const at = isBd ? "bd/" : "";
  const add = submit(async (field) => {
    const route = isBd && routes.length > 1 ? { route: field("route") } : {};
    const common = { ...(!isBd && { kind }), ...route };
    const name = field("name").trim();
    if (what === "name") {
      const added = await send<Name>("POST", `${at}names`, { ...common, name, note: field("note").trim() });
      say(`${added.name} যোগ হয়েছে`);
    } else {
      const list = { source: field("source").trim(), ...(name && { name }), ...(!isBd && { format: field("format") }) };
      await send("POST", `${at}lists`, { ...common, ...list });
      say("List যোগ হয়েছে");
    }
    onDone();
  });
  return (
    <Sheet title={`${KINDS.find(([value]) => value === kind)![1]}-এ যোগ`} onClose={onClose}>
      <form className="stack" onSubmit={add}>
        <Choice label="কী যোগ করবেন" name="what" options={[["name", "একক নাম"], ["list", "List-এর লিংক"]] as const} value={what} onChange={setWhat} />
        <Problem error={error} />
        {what === "name" ? (
          <>
            <label>
              নাম
              <input key="name" className="f" name="name" required placeholder="*.mybank.example" autoComplete="off" autoCapitalize="off" inputMode="url" spellCheck={false} />
              <small className="soft">এই নাম আর তার নিচের সবকিছু ধরা হবে।</small>
            </label>
            <label>
              কেন (ঐচ্ছিক)
              <input className="f" name="note" maxLength={200} />
            </label>
          </>
        ) : (
          <>
            <label>
              লিংক
              <input className="f" name="source" type="url" required placeholder="https://lists.example.com/ads.txt" autoComplete="off" />
            </label>
            <label>
              List-এর নাম (ঐচ্ছিক)
              <input key="title" className="f" name="name" maxLength={100} />
            </label>
            {!isBd && <Choice label="List-এর ধরন" name="format" options={FORMATS} value="adblock" />}
          </>
        )}
        {isBd && routes.length > 1 && <Routes routes={routes} name="route" value={routes[0]!} />}
        <button className="btn go" disabled={isBusy}>{isBusy ? "হচ্ছে…" : "যোগ করুন"}</button>
      </form>
    </Sheet>
  );
}

/** What happens to a name, for tenants with and without a subscription. */
function Check({ asked, onClose }: { asked: string; onClose: () => void }) {
  const [checked, setChecked] = useState<Checked | null>(null);
  const { error, isBusy, run } = useWork();
  const check = (name: string) => {
    setChecked(null);
    void run(async () => setChecked(await send<Checked>("GET", `check?name=${encodeURIComponent(name.trim())}`)));
  };
  useEffect(() => {
    if (asked) check(asked);
  }, [asked]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    check(String(new FormData(event.currentTarget).get("name")));
  };
  const verdict = (text: string, works: boolean) => (
    <div className={works ? "yes" : "no"}><small>{text}</small><b>{works ? "চলে" : "চলে না"}</b></div>
  );
  return (
    <Sheet title="নাম যাচাই" onClose={onClose}>
      <form className="ask" onSubmit={submit}>
        <input className="f" name="name" defaultValue={asked} required aria-label="যে নাম যাচাই করবেন" placeholder="app.mybank.example" autoComplete="off" autoCapitalize="off" inputMode="url" spellCheck={false} />
        <button className="btn go" disabled={isBusy}>দেখুন</button>
      </form>
      <div role="status">
        <Problem error={error} />
        {checked && (
          <>
            <div className="who">
              {verdict("সাবস্ক্রিপশন আছে", !checked.blocked)}
              {verdict("মেয়াদ শেষ", !checked.blocked && !checked.bd)}
            </div>
            <p className="why"><b>{checked.name}</b></p>
            <small className="soft">{why(checked)}</small>
          </>
        )}
      </div>
    </Sheet>
  );
}

function why({ by, list, rule, bd }: Checked): string {
  if (by === "bd" && bd) {
    const from = { names: "একক নাম", list: `List “${bd.list}”`, configuration: "কনফিগের নাম" }[bd.by] ?? "List না পেলে যেসব নাম ধরা হয়";
    return `BD ডোমেইন। ${from}, ${bd.rule}, route ${bd.route}`;
  }
  const from = { names: "হাতে লেখা নাম", allowlist: `Allowlist “${list}”`, blocklist: `Blocklist “${list}”` }[by ?? ""];
  return from ? `${from}${rule ? `, ${rule}` : ""}` : "কোনো list-এ নেই";
}
