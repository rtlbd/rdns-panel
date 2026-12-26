import { useEffect, useState, type FormEvent } from "react";
import { useEach, type Answer } from "./api";
import { Differences, everywhere, onAll, only, orGone, Unseen, Where, type Difference } from "./both";
import { ago, count, plural } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
import { Choice, Go, Problem, Sheet, Tabs, useWork } from "./parts";
import { allServers, ApiError, nameOf, send, type Server } from "./server";
import { replace, useKept } from "./way";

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
  /** Older servers don't say it. */
  site_route?: string | null;
}

/** The same on several servers, where only what it is about is equal. */
interface Shared<T> {
  key: string;
  main: T;
  on: { server: Server; one: T }[];
  lacks: Server[];
}

function shared<T, K extends string>(answers: Answer<Record<K, T[]>>[], field: K, isWanted: (one: T) => boolean, keyOf: (one: T) => string): Shared<T>[] {
  const found = new Map<string, Shared<T>>();
  const known = answers.filter(({ data }) => data);
  for (const { server, data } of known) {
    for (const one of data![field].filter(isWanted)) {
      const key = keyOf(one);
      if (!found.has(key)) found.set(key, { key, main: one, on: [], lacks: [] });
      found.get(key)!.on.push({ server, one });
    }
  }
  for (const one of found.values()) one.lacks = known.map(({ server }) => server).filter((server) => !one.on.some((other) => other.server === server));
  return [...found.values()];
}
const has = ({ on }: Shared<unknown>) => on.map(({ server }) => server);
const own = <T,>({ on }: Shared<T>, to: Server) => on.find(({ server }) => server.url === to.url)!.one;
const isOn = ({ on }: Shared<List>) => on.some(({ one }) => one.enabled);

const patch = (at: string, list: Shared<List>, body: object) => (to: Server) => send("PATCH", `${at}lists/${own(list, to).id}`, body, to);
/** The first route is taken if there are several. */
const addName = (at: string, { name, note, kind }: Name, route?: (to: Server) => string | undefined) => (to: Server) =>
  send("POST", `${at}names`, { name, note, ...(kind && { kind }), ...(route?.(to) && { route: route(to) }) }, to);
const removeName = (at: string, name: string) => (to: Server) => orGone(send("DELETE", `${at}names/${encodeURIComponent(name)}`, undefined, to));

function differencesOf(at: string, lists: Shared<List>[], names: Shared<Name>[]): Difference[] {
  const missing = lists.filter(({ lacks, main }) => lacks.length > 0 && main.source).map((list): Difference => {
    const { name, source, format, kind } = list.main;
    return {
      title: name,
      note: "List",
      has: has(list),
      lacks: list.lacks,
      add: (to) => send("POST", `${at}lists`, { name, source, ...(kind && { kind }), ...(at === "" && format && { format }) }, to),
      addText: onAll(t("রাখুন", "Keep")),
      remove: (to) => orGone(send("DELETE", `${at}lists/${own(list, to).id}`, undefined, to)),
      removeText: t("মুছুন", "Delete"),
    };
  });
  const switched = lists.filter((list) => isOn(list) && list.on.some(({ one }) => !one.enabled)).map((list): Difference => ({
    title: list.main.name,
    note: t("List চালু", "List on"),
    has: list.on.filter(({ one }) => one.enabled).map(({ server }) => server),
    lacks: list.on.filter(({ one }) => !one.enabled).map(({ server }) => server),
    add: patch(at, list, { enabled: true }),
    addText: onAll(t("চালু", "On")),
    remove: patch(at, list, { enabled: false }),
    removeText: t("বন্ধ", "Off"),
  }));
  const single = names.filter(({ lacks }) => lacks.length > 0).map((name): Difference => ({
    title: name.main.name,
    note: t("একক নাম", "Single name"),
    has: has(name),
    lacks: name.lacks,
    add: addName(at, name.main),
    addText: onAll(t("রাখুন", "Keep")),
    remove: removeName(at, name.main.name),
    removeText: t("মুছুন", "Delete"),
  }));
  return [...single, ...missing, ...switched];
}

const KINDS = [["bd", t("BD ডোমেইন", "BD domains")], ["block", "Blocklist"], ["allow", "Allowlist"]] as const;
const HINT: Record<Kind, string> = {
  bd: t("সাবস্ক্রিপশন থাকলে এসব নাম চলে, মেয়াদ শেষ হলে চলে না। বাকি সব সাইট সবার চলে।", "These names work with a subscription, and stop when it expires. All other sites work for everyone."),
  block: t("এসব নাম সবার জন্য বন্ধ। তবে List কখনো BD ডোমেইন আটকায় না, শুধু একক নাম আটকায়।", "These names are blocked for everyone. Lists never block BD domains, only single names do."),
  allow: t("এসব নাম Blocklist-এর List-এ থাকলেও খোলা থাকে।", "These names stay open, even if a list of the blocklist has them."),
};
const FORMATS = [["adblock", "Adblock"], ["hosts", "Hosts"], ["domain", "Domain"]] as const;
const size = (list: List) => list.rules ?? list.names ?? null;

export function Lists({ search }: { search: string }) {
  const [chosen, setKind] = useKept<Kind | null>("kind", null);
  const bd = useEach<{ routes: string[] }>("bd", 60);
  // Servers without Bangladeshi names start with the next one.
  const kind = chosen ?? (bd.isReady && bd.here.length === 0 ? "block" : "bd");
  const at = kind === "bd" ? "bd/" : "";
  const lists = useEach<{ lists: List[] }>(`${at}lists`, 15);
  const names = useEach<{ names: Name[] }>(`${at}names`, 15);
  const [open, setOpen] = useKept<string | null>("open", null);
  const [openName, setOpenName] = useKept<string | null>("name", null);
  const [isAdding, setAdding] = useState(false);
  /** Empty if it isn't known yet */
  const asked = new URLSearchParams(search).get("check");
  const [checking, setChecking] = useKept("checking", asked);
  const endCheck = () => {
    setChecking(null);
    if (asked) replace("#/lists");
  };
  const work = useWork();
  const reload = () => (lists.reload(), names.reload());
  const isReady = lists.here.some(({ data }) => data) && names.here.some(({ data }) => data);
  const isWanted = (one: { kind?: "block" | "allow" }) => kind === "bd" || one.kind === kind;
  const shown = shared(lists.here, "lists", isWanted, ({ source, name }) => source ?? name);
  const single = shared(names.here, "names", isWanted, ({ name }) => name);
  const servers = lists.here.map(({ server }) => server);
  const routes = bd.here.flatMap(({ server, data }) => ((data?.routes.length ?? 0) > 1 ? [{ server, routes: data!.routes }] : []));
  const differences = differencesOf(at, shown, single);
  const toggle = (list: Shared<List>) => {
    const isEnabled = isOn(list);
    const text = !isEnabled ? t(`${list.main.name} চালু`, `${list.main.name} is on`) : kind === "bd" ? t("বন্ধ। মেয়াদ শেষ tenant-রাও এখন এসব নাম পাবে", "Off. Tenants with an expired subscription get these names now, too") : t(`${list.main.name} বন্ধ`, `${list.main.name} is off`);
    void work.run(() => everywhere({ text, work: patch(at, list, { enabled: !isEnabled }), undo: patch(at, list, { enabled: isEnabled }), onChange: reload, at: has(list) }));
  };
  // Lists of the configuration have no ID, and nothing to change.
  const current = open ? shown.find(({ key }) => key === open) : undefined;
  const currentName = single.find(({ key }) => key === openName);
  const tabs = <Tabs label={t("কোন তালিকা", "Which list")} value={kind} options={KINDS} onChange={setKind} />;
  if (lists.isReady && lists.here.length === 0) {
    return (
      <>
        <div className="top"><h1>{t("তালিকা", "Lists")}</h1></div>
        {tabs}
        <p className="empty">{kind === "bd" ? t("সার্ভারের কনফিগে bd-domain-list ধরনের group নেই।", "The configuration of the server has no group of the type bd-domain-list.") : t("সার্ভারের কোনো group-এ lists-file নেই, তাই এখান থেকে তালিকা বদলানো যায় না।", "No group of the server has a lists-file, so the lists can't be changed from here.")}</p>
      </>
    );
  }
  return (
    <>
      <div className="top">
        <h1>{t("তালিকা", "Lists")}</h1>
        <button className="btn" onClick={() => setChecking("")}><Icon name="search" />{t("নাম যাচাই", "Check a name")}</button>
        <button className="btn go" onClick={() => setAdding(true)}><Icon name="plus" />{t("নতুন", "New")}</button>
      </div>
      {tabs}
      <p className="hint">{HINT[kind]}</p>
      <Unseen answers={lists.here} />
      <Problem error={work.error ?? (lists.all.length === 1 ? lists.all[0]!.error : null)} />
      <Differences title={t(`${count(differences.length)}টা জিনিস সব সার্ভারে এক নয়`, `${plural(differences.length, "thing isn't", "things aren't")} the same on all servers`)} all={differences} onChange={reload} />
      <div className="halves">
        <section className="panel">
          <h2>List {isReady && <span className="soft">{count(shown.reduce((sum, list) => sum + (isOn(list) ? (size(list.main) ?? 0) : 0), 0))}{t("টা", "")} {kind === "bd" ? t("নাম", "names") : t("নিয়ম", "rules")} {t("চালু", "on")}</span>}</h2>
          {shown.length > 0 ? (
            <ul className="list">
              {shown.map((list) => {
                const { key, main } = list;
                const broken = isOn(list) && list.on.find(({ one }) => one.error);
                return (
                  <li key={key} className={isOn(list) ? "with" : "with off"}>
                    <button className="row" disabled={!main.id || !lists.isReady} onClick={() => setOpen(key)}>
                      <span className="text">
                        <b>{main.name}{list.lacks.length > 0 && <small className="only-on">{only(has(list))}</small>}</b>
                        <small className={broken ? "bad" : ""}>{broken && list.on.length > 1 ? `${nameOf(broken.server.url)}: ` : ""}{state(broken ? broken.one : main)}{!main.id && t(", কনফিগে লেখা", ", from the configuration")}</small>
                      </span>
                    </button>
                    {main.id && (
                      <button className="sw" role="switch" aria-checked={isOn(list)} aria-label={t(`${main.name} চালু`, `${main.name} on`)} disabled={work.isBusy || !lists.isReady} onClick={() => toggle(list)}><i /></button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            isReady && <p className="empty">{t("কোনো list নেই।", "There are no lists.")}</p>
          )}
        </section>
        <section className="panel">
          <h2>{t(<>একক নাম {isReady && <span className="soft">{count(single.length)}টা</span>}</>, <>Single names {isReady && <span className="soft">{count(single.length)}</span>}</>)}</h2>
          {single.length > 0 ? (
            <ul className="list">
              {single.map((name) => (
                <li key={name.key}>
                  <Go title={name.main.name} note={about(name)} onClick={() => setOpenName(name.key)} />
                </li>
              ))}
            </ul>
          ) : (
            isReady && <p className="empty">{t("এখনো কোনো নাম যোগ হয়নি।", "No names have been added yet.")}</p>
          )}
        </section>
      </div>
      {checking !== null && <Check key={checking} asked={checking} isPlace={checking === asked} onClose={endCheck} />}
      {current && <Details key={current.key} at={at} list={current} routes={routes} onClose={() => setOpen(null)} onChange={reload} />}
      {currentName && <NameDetails at={at} one={currentName} servers={servers} routes={routes} onClose={() => setOpenName(null)} onChange={reload} />}
      {isAdding && <Add kind={kind} servers={servers} routes={routes} onClose={() => setAdding(false)} onChange={reload} />}
    </>
  );
}

function about(name: Shared<Name>): string {
  const { covered_by, kind, route } = name.main;
  if (name.lacks.length > 0) return only(has(name));
  if (covered_by) return t(`কাজে লাগছে না, উপরে ${covered_by} আছে`, `Has no effect, since ${covered_by} is above it`);
  if (!route) return kind === "block" ? t("সবার জন্য বন্ধ", "Blocked for everyone") : t("সবার জন্য খোলা", "Open for everyone");
  return [...new Set(name.on.map(({ one }) => one.route))].join(", ");
}

function state(list: List): string {
  if (!list.enabled) return t("বন্ধ", "Off");
  if (list.error) return t("নতুন কপি আনা যায়নি", "No new copy could be loaded");
  const number = size(list);
  if (number === null) return t("এখনো আনা হয়নি", "Not loaded yet");
  return list.route ? t(`${count(number)}টা নাম, ${list.route}`, `${plural(number, "name", "names")}, ${list.route}`) : t(`${count(number)}টা নিয়ম`, `${plural(number, "rule", "rules")}`);
}

/** Each server has its own. Those with only one aren't here. */
type RoutesOf = { server: Server; routes: string[] }[];

interface Props {
  /** How the paths of the API begin */
  at: string;
  routes: RoutesOf;
  onClose: () => void;
  onChange: () => void;
}

const Routes = ({ server, routes, ...rest }: { server: Server; routes: string[]; name: string; value: string; onChange?: (route: string) => void }) => (
  <div className="stack">
    <b>{t(<>{allServers().length > 1 && `${nameOf(server.url)}: `}কোন route দিয়ে যাবে</>, <>{allServers().length > 1 && `${nameOf(server.url)}: `}Which route it takes</>)}</b>
    <Choice label={t("কোন route", "Which route")} options={routes.map((route) => [route, route] as const)} {...rest} />
  </div>
);

function Details({ at, list, routes, onClose, onChange }: Props & { list: Shared<List> }) {
  const { error, isBusy, run } = useWork();
  const [isNaming, setNaming] = useState(false);
  const { main, on } = list;
  const change = (text: string, work: (to: Server) => Promise<unknown>, servers = has(list), isUnseen = true) => run(() => everywhere({ text, work, isUnseen, onChange, at: servers }));
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    setNaming(false);
    if (name !== main.name) void change(t("নাম বদলেছে", "The name is changed"), patch(at, list, { name }));
  };
  const remove = async () => {
    if (await change(t("List মোছা হয়েছে", "The list is deleted"), (to) => orGone(send("DELETE", `${at}lists/${own(list, to).id}`, undefined, to)), has(list), false)) onClose();
  };
  return (
    <Sheet over="List" title={main.name} onClose={onClose}>
      {isNaming ? (
        <form className="ask naming" onSubmit={rename}>
          <input className="f" name="name" defaultValue={main.name} required maxLength={100} autoFocus aria-label={t("List-এর নতুন নাম", "New name of the list")} />
          <button className="btn go">{t("রাখুন", "Save")}</button>
        </form>
      ) : (
        <button className="link" disabled={isBusy} onClick={() => setNaming(true)}>{t("নাম বদলান", "Rename")}</button>
      )}
      <code className="lu">{main.source}</code>
      {on.length === 1 && list.lacks.length === 0 ? (
        <dl className="kv">
          <div><dt>{at ? t("নাম", "Names") : t("নিয়ম", "Rules")}</dt><dd>{count(size(main) ?? 0)}</dd></div>
          {main.format && <div><dt>{t("ধরন", "Type")}</dt><dd>{main.format}</dd></div>}
          <div><dt>{t("শেষ আনা", "Loaded")}</dt><dd>{main.updated_at ? ago(main.updated_at) : "–"}</dd></div>
        </dl>
      ) : (
        <dl className="kv">
          {on.map(({ server, one }) => <div key={server.url}><dt>{nameOf(server.url)}</dt><dd>{one.enabled ? t(`${count(size(one) ?? 0)}টা ${at ? "নাম" : "নিয়ম"}`, `${count(size(one) ?? 0)} ${at ? "names" : "rules"}`) : t("বন্ধ", "Off")}<small className="when">{one.updated_at ? ago(one.updated_at) : t("আনা হয়নি", "Not loaded")}</small></dd></div>)}
          {list.lacks.map((server) => <div key={server.url}><dt>{nameOf(server.url)}</dt><dd>{t("নেই", "None")}</dd></div>)}
        </dl>
      )}
      {on.map(({ server, one }) => one.error && <p key={server.url} className="problem below">{t(<>{on.length > 1 && `${nameOf(server.url)}: `}নতুন কপি আনা যায়নি: {one.error}</>, <>{on.length > 1 && `${nameOf(server.url)}: `}No new copy could be loaded: {one.error}</>)}</p>)}
      {routes.map(({ server, routes }) => {
        const route = on.find((one) => one.server.url === server.url)?.one.route;
        return route && (
          <div key={server.url} className="below">
            <Routes server={server} routes={routes} name={server.url} value={route} onChange={(route) => void change(t(`এখন থেকে ${route} দিয়ে যাবে`, `Goes through ${route} from now on`), patch(at, list, { route }), [server])} />
          </div>
        );
      })}
      <div className="acts">
        {!main.configured && <button className="btn kill" disabled={isBusy} onClick={() => void remove()}>{t("মুছুন", "Delete")}</button>}
        <button className="btn" disabled={isBusy || !isOn(list)} onClick={() => void change(t("List আনা হয়েছে", "The list is loaded"), (to) => send("POST", `${at}lists/${own(list, to).id}/refresh`, undefined, to), on.filter(({ one }) => one.enabled).map(({ server }) => server))}>{isBusy ? t("হচ্ছে…", "Working…") : t("এখনই আনুন", "Load it now")}</button>
      </div>
      {main.configured && <p className="note">{t("এটা কনফিগ ফাইলে লেখা, তাই এখান থেকে মোছা যায় না।", "This one is in the configuration file, so it can't be deleted from here.")}</p>}
      <Problem error={error} />
    </Sheet>
  );
}

function NameDetails({ at, one, servers, routes, onClose, onChange }: Props & { one: Shared<Name>; servers: Server[] }) {
  const { error, isBusy, run } = useWork();
  const { name, kind, note } = one.main;
  const move = (server: Server, route: string) =>
    void run(() => everywhere({ text: t(`এখন থেকে ${route} দিয়ে যাবে`, `Goes through ${route} from now on`), work: addName(at, one.main, () => route), onChange, at: [server] }));
  const remove = async () => {
    const undo = addName(at, one.main, (to) => one.on.find(({ server }) => server.url === to.url)?.one.route);
    // Also where it isn't known yet whether it has the name
    if (await run(() => everywhere({ text: t(`${name} মোছা হয়েছে`, `${name} is deleted`), work: removeName(at, name), undo, onChange, at: servers }))) onClose();
  };
  return (
    <Sheet over={t("একক নাম", "Single name")} title={name} onClose={onClose}>
      <p className="soft">{t(<>এই নাম আর তার নিচের সবকিছু{kind && (kind === "block" ? " সবার জন্য বন্ধ" : " সবার জন্য খোলা")}।</>, <>This name and everything below it{kind && (kind === "block" ? " are blocked for everyone" : " are open for everyone")}.</>)}</p>
      {note && <p className="why">{note}</p>}
      {routes.map(({ server, routes }) => {
        const route = one.on.find((other) => other.server.url === server.url)?.one.route;
        return route && <div key={server.url} className="below"><Routes server={server} routes={routes} name={server.url} value={route} onChange={(to) => move(server, to)} /></div>;
      })}
      <Problem error={error} />
      <div className="acts"><button className="btn kill" disabled={isBusy} onClick={() => void remove()}>{t("মুছুন", "Delete")}</button></div>
    </Sheet>
  );
}

function Add({ kind, servers, routes, onClose, onChange }: { kind: Kind; servers: Server[]; routes: RoutesOf; onClose: () => void; onChange: () => void }) {
  const [what, setWhat] = useState<"name" | "list">("name");
  const { error, isBusy, submit } = useWork();
  const isBd = kind === "bd";
  const at = isBd ? "bd/" : "";
  const add = submit(async (field) => {
    const common = (to: Server) => ({ ...(!isBd && { kind }), ...(isBd && field(to.url) && { route: field(to.url) }) });
    const name = field("name").trim();
    if (what === "name") {
      await everywhere({ text: t(`${name} যোগ হয়েছে`, `${name} is added`), work: (to) => send("POST", `${at}names`, { ...common(to), name, note: field("note").trim() }, to), onChange, at: servers });
    } else {
      const list = { source: field("source").trim(), ...(name && { name }), ...(!isBd && { format: field("format") }) };
      await everywhere({ text: t("List যোগ হয়েছে", "The list is added"), work: (to) => send("POST", `${at}lists`, { ...common(to), ...list }, to), onChange, at: servers });
    }
    onClose();
  });
  return (
    <Sheet title={t(`${KINDS.find(([value]) => value === kind)![1]}-এ যোগ`, `Add to: ${KINDS.find(([value]) => value === kind)![1]}`)} onClose={onClose}>
      <form className="stack" onSubmit={add}>
        <Choice label={t("কী যোগ করবেন", "What to add")} name="what" options={[["name", t("একক নাম", "Single name")], ["list", t("List-এর লিংক", "Link to a list")]] as const} value={what} onChange={setWhat} />
        <Problem error={error} />
        {what === "name" ? (
          <>
            <label>
              {t("নাম", "Name")}
              <input key="name" className="f" name="name" required placeholder="*.mybank.example" autoComplete="off" autoCapitalize="off" inputMode="url" spellCheck={false} />
              <small className="soft">{t("এই নাম আর তার নিচের সবকিছু ধরা হবে।", "It also stands for everything below it.")}</small>
            </label>
            <label>
              {t("কেন (ঐচ্ছিক)", "Why (optional)")}
              <input className="f" name="note" maxLength={200} />
            </label>
          </>
        ) : (
          <>
            <label>
              {t("লিংক", "Link")}
              <input className="f" name="source" type="url" required placeholder="https://lists.example.com/ads.txt" autoComplete="off" />
            </label>
            <label>
              {t("List-এর নাম (ঐচ্ছিক)", "Name of the list (optional)")}
              <input key="title" className="f" name="name" maxLength={100} />
            </label>
            {!isBd && <Choice label={t("List-এর ধরন", "Format of the list")} name="format" options={FORMATS} value="adblock" />}
          </>
        )}
        {isBd && routes.map(({ server, routes }) => <Routes key={server.url} server={server} routes={routes} name={server.url} value={routes[0]!} />)}
        <Where at={servers} />
        <button className="btn go" disabled={isBusy}>{isBusy ? t("হচ্ছে…", "Working…") : t("যোগ করুন", "Add")}</button>
      </form>
    </Sheet>
  );
}

/** What happens to a name, for tenants with and without a subscription. */
function Check({ asked: first, isPlace, onClose }: { asked: string; isPlace: boolean; onClose: () => void }) {
  const [asked, setAsked] = useKept("asked", first);
  const [found, setFound] = useState<{ server: Server; checked: Checked }[]>([]);
  const { error, isBusy, run } = useWork();
  const check = (name: string) => {
    setFound([]);
    void run(async () => {
      const path = `check?name=${encodeURIComponent(name.trim())}`;
      const all = await Promise.allSettled(allServers().map(async (server) => ({ server, checked: await send<Checked>("GET", path, undefined, server) })));
      const answers = all.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
      // Those without lists have nothing to say.
      const failed = all.find((one) => one.status === "rejected" && !(one.reason instanceof ApiError && one.reason.status === 404)) ?? all[0];
      if (answers.length === 0 && failed?.status === "rejected") throw failed.reason;
      setFound(answers);
    });
  };
  useEffect(() => {
    if (asked) check(asked);
  }, [asked]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name"));
    if (name === asked) check(name);
    else setAsked(name);
  };
  const verdict = (text: string, works: boolean) => (
    <div className={works ? "yes" : "no"}><small>{text}</small><b>{works ? t("চলে", "Works") : t("চলে না", "Doesn't work")}</b></div>
  );
  const isBlocked = found.some(({ checked }) => checked.blocked);
  const isBd = found.some(({ checked }) => checked.bd);
  const siteRoute = found.find(({ checked }) => checked.site_route)?.checked.site_route;
  return (
    <Sheet title={t("নাম যাচাই", "Check a name")} isPlace={isPlace} onClose={() => (setAsked(first), onClose())}>
      <form className="ask" onSubmit={submit}>
        <input className="f" name="name" defaultValue={asked} required aria-label={t("যে নাম যাচাই করবেন", "The name to check")} placeholder="app.mybank.example" autoComplete="off" autoCapitalize="off" inputMode="url" spellCheck={false} />
        <button className="btn go" disabled={isBusy}>{t("দেখুন", "Check")}</button>
      </form>
      <div role="status">
        <Problem error={error} />
        {found[0] && (
          <>
            <div className="who">
              {verdict(t("সাবস্ক্রিপশন আছে", "With a subscription"), !isBlocked)}
              {verdict(t("মেয়াদ শেষ", "Expired"), !isBlocked && !isBd)}
            </div>
            <p className="why"><b>{found[0].checked.name}</b></p>
            {found.length === 1 ? <small className="soft">{why(found[0].checked)}</small> : (
              <dl className="kv">{found.map(({ server, checked }) => <div key={server.url}><dt>{nameOf(server.url)}</dt><dd>{why(checked)}</dd></div>)}</dl>
            )}
            {siteRoute && <ul className="rows below"><li><Go icon="fork" title={t(`${siteRoute}-এর নিজের পথ আছে`, `${siteRoute} has its own route`)} note={t("কোন সার্ভার দিয়ে যাচ্ছে দেখুন", "See which server it goes through")} href={`#/routes?name=${encodeURIComponent(siteRoute)}`} /></li></ul>}
          </>
        )}
      </div>
    </Sheet>
  );
}

function why({ by, list, rule, bd }: Checked): string {
  if (by === "bd" && bd) {
    const from = { names: t("একক নাম", "Single name"), list: `List “${bd.list}”`, configuration: t("কনফিগের নাম", "Name from the configuration") }[bd.by] ?? t("List না পেলে যেসব নাম ধরা হয়", "Names that count without a list");
    return t(`BD ডোমেইন। ${from}, ${bd.rule}, route ${bd.route}`, `BD domain. ${from}, ${bd.rule}, route ${bd.route}`);
  }
  const from = { names: t("হাতে লেখা নাম", "Name added by hand"), allowlist: `Allowlist “${list}”`, blocklist: `Blocklist “${list}”` }[by ?? ""];
  return from ? `${from}${rule ? `, ${rule}` : ""}` : t("কোনো list-এ নেই", "On no list");
}
