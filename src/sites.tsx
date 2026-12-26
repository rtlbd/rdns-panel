// Through which server each name goes, and which one takes over when that doesn't work.

import { useState, type ReactNode } from "react";
import { useEach } from "./api";
import { everywhere, orGone, Unseen } from "./both";
import { ago, count, ms, plural } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
import { Choice, Name, Problem, say, Sheet, Tabs, useWork } from "./parts";
import { canUndo, currentOf, deadOf, DIRECT, isWrong, KIND, MOST_SERVERS, partsOf, STATE, stateOf, whyDown, writeServer, type Kind, type Route, type RouteServer } from "./routes";
import { nameOf, send, useServer, type Server } from "./server";
import { replace, useKept } from "./way";

const PILL = { ok: "ok", backup: "inactive", down: "error", waiting: "", unused: "inactive" };
const KINDS = [["plain", "SNI proxy"], ["socks", "SOCKS5"], ["http", "HTTP"], ["site", t("সরাসরি", "Direct")]] as const;

const put = (name: string, servers: string[], note: string, to: Server) => send<Route>("POST", "site-routes", { name, servers, note }, to);
const texts = (route: Route) => route.servers.map(({ server }) => server);

export function Sites({ search }: { search: string }) {
  const { url } = useServer();
  const { here, isReady, reload } = useEach<{ routes: Route[] }>("site-routes", 10);
  const [chosen, setChosen] = useKept<string | null>("at", null);
  const [tab, setTab] = useKept<"all" | "wrong">("tab", "all");
  const [text, setText] = useKept("text", "");
  const asked = new URLSearchParams(search).get("name");
  const [open, setOpen] = useKept("open", asked);
  const [editing, setEditing] = useState<Route | "new" | null>(null);
  const work = useWork();
  // Only an SNI proxy has them, whichever server is shown elsewhere.
  const known = here.filter(({ data }) => data);
  const at = known.find(({ server }) => server.url === chosen) ?? known.find(({ server }) => server.url === url) ?? known[0];
  if (!at) {
    return (
      <>
        <div className="top"><h1>{t("ডোমেইনের পথ", "Domain routes")}</h1></div>
        {isReady && here.length === 0 && <p className="empty">{t("কোনো সার্ভারে এটা চালু নেই। Proxy সার্ভারে routedns-rs v0.6.0 বা তার পরের version আর কনফিগে [site-routes] লাগবে।", "No server has this. The proxy server needs routedns-rs v0.6.0 or later, and [site-routes] in its configuration.")}</p>}
        {here.length === 1 ? <Problem error={here[0]!.error} /> : <Unseen answers={here} />}
      </>
    );
  }
  const { server } = at;
  const routes = at.data!.routes;
  const wanted = text.trim().toLowerCase();
  const found = routes.filter((route) => [route.name, route.note, ...texts(route)].join(" ").toLowerCase().includes(wanted));
  const shown = tab === "all" ? found : found.filter(isWrong);
  const current = routes.find(({ name }) => name === open);
  const checkAll = async () => {
    if (await work.run(() => send("POST", "site-routes/check", undefined, server))) say(t("সব সার্ভার এখনই দেখা হয়েছে", "All servers are checked now"));
    reload();
  };
  const close = () => {
    setOpen(null);
    if (asked) replace("#/routes");
  };
  return (
    <>
      <div className="top">
        <h1>{t("ডোমেইনের পথ", "Domain routes")}{known.length === 1 && server.url !== url && <small className="soft">{nameOf(server.url)}</small>}</h1>
        {routes.length > 0 && <button className="btn short" aria-label={t("সব সার্ভার এখনই দেখুন", "Check all servers now")} disabled={work.isBusy} onClick={() => void checkAll()}><Icon name="refresh" />{work.isBusy ? t("দেখা হচ্ছে…", "Checking…") : t("এখনই দেখুন", "Check now")}</button>}
        <button className="btn go" onClick={() => setEditing("new")}><Icon name="plus" />{t("নতুন", "New")}</button>
      </div>
      {known.length > 1 && <Tabs label={t("কোন সার্ভার", "Which server")} value={server.url} options={known.map(({ server: { url } }) => [url, nameOf(url)] as const)} onChange={setChosen} />}
      <p className="hint">{t("কোন ডোমেইন কোন সার্ভার দিয়ে যাবে। প্রথমটা না চললে নিজে থেকে পরেরটায় যায়, ঠিক হলে আবার প্রথমটায় ফেরে।", "Which domain goes through which server. If the first one fails, the next one takes over, and it goes back once the first one works again.")}</p>
      <Problem error={work.error} />
      {routes.length === 0 ? (
        <p className="empty">{t("এখনো কোনো ডোমেইনের আলাদা পথ নেই, তাই সব কনফিগের route দিয়ে যাচ্ছে।", "No domain has its own route yet, so all of them take the routes of the configuration.")}</p>
      ) : (
        <>
          <div className="tools">
            <input className="f" type="search" placeholder={t("ডোমেইন বা সার্ভার", "Domain or server")} aria-label={t("খুঁজুন", "Search")} autoCapitalize="off" value={text} onChange={(event) => setText(event.target.value)} />
            <Tabs label={t("কোনগুলো", "Which ones")} value={tab} options={[["all", t("সব", "All")], ["wrong", t("দেখা দরকার", "Needs a look")]] as const} counts={{ all: found.length, wrong: found.filter(isWrong).length }} onChange={setTab} />
          </div>
          {shown.length === 0 ? <p className="empty">{tab === "wrong" && !wanted ? t("সব ঠিক আছে।", "Everything is fine.") : t("এমন কিছু নেই।", "Nothing found.")}</p> : (
            <div className="panel table sites">
              <div className="head" aria-hidden="true"><span>{t("ডোমেইন", "Domain")}</span><span>{t("এখন যাচ্ছে", "Goes through")}</span><span>{t("ব্যাকআপ", "Backup")}</span><span>{t("অবস্থা", "Status")}</span></div>
              <ul>{shown.map((route) => <li key={route.name}><Line route={route} onClick={() => setOpen(route.name)} /></li>)}</ul>
            </div>
          )}
        </>
      )}
      {current && !editing && <Details key={current.name} isPlace={open === asked} route={current} all={routes} at={server} onClose={close} onEdit={() => setEditing(current)} onChange={reload} />}
      {editing && (
        <Edit
          route={editing === "new" ? null : editing}
          all={routes}
          at={server}
          onClose={() => setEditing(null)}
          onChange={reload}
          onDone={(route) => {
            setEditing(null);
            // It says there what is missing. Otherwise a sheet would only cover the way back.
            setOpen(route.listed ? null : route.name);
            reload();
          }}
        />
      )}
    </>
  );
}

function Line({ route, onClick }: { route: Route; onClick: () => void }) {
  const state = stateOf(route);
  const now = currentOf(route);
  const all = route.servers.length;
  const dead = deadOf(route);
  return (
    <button className="line" onClick={onClick}>
      <b className="name"><Name>{route.name}</Name></b>
      <span className="now-at">{now ? <>{partsOf(now.server).address}{now.ms !== null && <small> {ms(now.ms)}</small>}</> : "–"}</span>
      <span className="others-at">{all === 1 ? t("ব্যাকআপ নেই", "No backup") : dead > 0 ? <span className="bad">{t(<>{count(all)}টার {count(dead)}টা বন্ধ</>, <>{count(dead)} of {count(all)} down</>)}</span> : t(`${count(all - 1)}টা ব্যাকআপ`, `${plural(all - 1, "backup", "backups")}`)}</span>
      <span className={`pill ${PILL[state]}`}>{STATE[state]}</span>
    </button>
  );
}

/** A server in its place, with what can be done with it. */
const Place = ({ number, server, children, note }: { number: number; server: string; children?: ReactNode; note?: ReactNode }) => {
  const { kind, address, hasLogin } = partsOf(server);
  return (
    <>
      <i className="number">{count(number)}</i>
      <span className="text">
        <b>{address}</b>
        <small>{KIND[kind]}{hasLogin && t(", লগিন আছে", ", with login")}{note}</small>
      </span>
      {children}
    </>
  );
};

const health = ({ server, up, ms: time, error, checked_at }: RouteServer) =>
  up === false ? <span className="bad">, {whyDown(error)}</span>
    : up ? `, ${ms(time)}`
      : server === DIRECT || !checked_at ? "" : t(", এখনো জানা নেই", ", not known yet");

function Details({ route, all, at, isPlace, onClose, onEdit, onChange }: { route: Route; all: Route[]; at: Server; isPlace: boolean; onClose: () => void; onEdit: () => void; onChange: () => void }) {
  const { error, isBusy, run } = useWork();
  const [isSure, setSure] = useState(false);
  const { name, servers, note, since, listed } = route;
  const state = stateOf(route);
  const before = texts(route);
  const back = () => put(name, before, note, at).then(onChange);
  const first = (server: string) => run(async () => {
    await put(name, [server, ...before.filter((one) => one !== server)], note, at);
    say(t(`${name} এখন থেকে আগে ${partsOf(server).address} দিয়ে যাবে`, `${name} goes through ${partsOf(server).address} first from now on`), back);
    onChange();
    onClose();
  });
  const isLosing = !canUndo(route, [], all);
  const remove = async () => {
    if (isLosing && !isSure) return setSure(true);
    if (!(await run(() => orGone(send("DELETE", `site-routes/${encodeURIComponent(name)}`, undefined, at))))) return;
    say(t(`${name}-এর পথ মোছা হয়েছে`, `The route of ${name} is deleted`), isLosing ? undefined : back);
    onChange();
    onClose();
  };
  const list = () => run(() => everywhere({
    text: t(`${name} এখন BD ডোমেইনে`, `${name} is a BD domain now`),
    work: (to) => send("POST", "bd/names", { name, note }, to),
    undo: (to) => orGone(send("DELETE", `bd/names/${encodeURIComponent(name)}`, undefined, to)),
    onChange,
  }).then(onClose));
  return (
    <Sheet over={t("ডোমেইনের পথ", "Domain routes")} title={name} isPlace={isPlace} onClose={onClose}>
      <span className={`pill ${PILL[state]}`}>{state === "backup" ? t(`${count(servers.findIndex(({ current }) => current) + 1)} নম্বর সার্ভারে চলছে`, `Runs on server number ${count(servers.findIndex(({ current }) => current) + 1)}`) : STATE[state]}</span>
      {note && <p className="why">{note}</p>}
      {!listed && (
        <div className="unlisted">
          <p>{t("এই নাম BD ডোমেইনের তালিকায় নেই। তাই DNS একে proxy-তে পাঠায় না, আর এই পথও কাজে লাগে না।", "This name isn't on the list of BD domains. So DNS doesn't send it to the proxy, and this route has no effect.")}</p>
          <button className="btn go" disabled={isBusy} onClick={() => void list()}>{t("BD ডোমেইনে যোগ করুন", "Add it to the BD domains")}</button>
        </div>
      )}
      {state === "down" && <p className="problem below">{t("কোনো সার্ভারে পৌঁছানো যাচ্ছে না, তাই এই ডোমেইন এখন চলছে না।", "No server can be reached, so this domain doesn't work at the moment.")}</p>}
      <ol className="order below">
        {servers.map((one, index) => (
          <li key={one.server} className={one.current ? "current" : one.up === false ? "dead" : ""}>
            <Place number={index + 1} server={one.server} note={health(one)}>
              {one.current ? <span className="pill ok">{t("এখন এটা", "In use")}</span> : index > 0 && <button className="btn" disabled={isBusy} aria-label={t(`${partsOf(one.server).address} প্রথমে আনুন`, `Put ${partsOf(one.server).address} first`)} onClick={() => void first(one.server)}>{t("প্রথমে আনুন", "Put first")}</button>}
            </Place>
          </li>
        ))}
      </ol>
      <p className="note">{servers.some(({ checked_at }) => checked_at) && t(`শেষ দেখা ${ago(servers.find(({ checked_at }) => checked_at)!.checked_at!)}। `, `Checked ${ago(servers.find(({ checked_at }) => checked_at)!.checked_at!)}. `)}{t("বদলালে শুধু নতুন সংযোগ নতুন পথে যায়।", "A change only counts for new connections.")}{since && t(` শেষ বদল ${ago(since)}।`, ` Changed ${ago(since)}.`)}</p>
      <Problem error={error} />
      <div className="foot">
        {isSure && <p className="why">{t("এখানকার proxy-র লগিন আর কোথাও রাখা নেই। আবার যোগ করতে হলে পাসওয়ার্ড নতুন করে লিখতে হবে।", "The login of a proxy here isn't kept anywhere else. To add it again, you will have to type the password.")}</p>}
        <div className="acts">
          {isSure ? <button className="btn" onClick={() => setSure(false)}>{t("থাক", "Cancel")}</button> : <button className="btn kill" disabled={isBusy} onClick={() => void remove()}>{t("মুছুন", "Delete")}</button>}
          {isSure ? <button className="btn sure" disabled={isBusy} onClick={() => void remove()}>{t("হ্যাঁ, মুছুন", "Yes, delete")}</button> : <button className="btn go" disabled={isBusy} onClick={onEdit}>{t("বদলান", "Change")}</button>}
        </div>
      </div>
    </Sheet>
  );
}

function Edit({ route, all, at, onClose, onChange, onDone }: { route: Route | null; all: Route[]; at: Server; onClose: () => void; onChange: () => void; onDone: (route: Route) => void }) {
  const [servers, setServers] = useState<string[]>(route ? texts(route) : []);
  const [isAdding, setAdding] = useState(!route);
  const [kind, setKind] = useState<Kind>("plain");
  const [address, setAddress] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const { error, isBusy, submit } = useWork();
  const isFull = servers.length >= MOST_SERVERS;
  // Those of other names, with their logins
  const used = [...new Set(all.flatMap(texts))].filter((server) => !servers.includes(server) && server !== DIRECT);
  const including = (server: string) => {
    if (servers.some((one) => partsOf(one).address === partsOf(server).address && partsOf(one).kind === partsOf(server).kind)) throw new Error(t("এই সার্ভার আগে থেকেই ক্রমে আছে।", "This server is in the order already."));
    return [...servers, server];
  };
  const clear = (all: string[]) => {
    setServers(all);
    setAddress("");
    setUser("");
    setPassword("");
    setWrong(null);
    setAdding(false);
  };
  const written = () => including(kind === "site" ? DIRECT : writeServer(kind, address, user, password));
  const add = (make: () => string[]) => {
    try {
      clear(make());
    } catch (problem) {
      setWrong((problem as Error).message);
    }
  };
  const move = (index: number, to: number) => {
    const next = [...servers];
    next.splice(to, 0, ...next.splice(index, 1));
    setServers(next);
  };
  const save = submit(async (field) => {
    // Somebody may not have added the one that is written there.
    const next = isAdding && (address.trim() || (kind === "site" && servers.length === 0)) ? written() : servers;
    if (next.length === 0) throw new Error(t("অন্তত একটা সার্ভার দিন।", "Add at least one server."));
    const name = route?.name ?? field("name").trim();
    if (!route && all.some((one) => one.name === `*.${name.replace(/^\*?\.?/, "").toLowerCase()}`)) throw new Error(t("এই ডোমেইনের পথ আগে থেকেই আছে। তালিকা থেকে খুলে বদলান।", "This domain has a route already. Open it in the list to change it."));
    const saved = await put(name, next, field("note").trim(), at);
    const undo = route ? canUndo(route, next, all) && (() => put(route.name, texts(route), route.note, at)) : () => orGone(send("DELETE", `site-routes/${encodeURIComponent(saved.name)}`, undefined, at));
    say(t(`${saved.name}-এর পথ ${route ? "বদলেছে" : "যোগ হয়েছে"}`, `The route of ${saved.name} is ${route ? "changed" : "added"}`), undo ? () => undo().then(onChange) : undefined);
    onDone(saved);
  });
  return (
    <Sheet over={route ? t("ডোমেইনের পথ", "Domain routes") : ""} title={route ? route.name : t("নতুন পথ", "New route")} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {!route && (
          <label>
            {t("ডোমেইন", "Domain")}
            <input className="f" name="name" required placeholder="*.mybank.example" autoComplete="off" autoCapitalize="off" inputMode="url" spellCheck={false} />
            <small className="soft">{t("এই নাম আর তার নিচের সবকিছু ধরা হবে।", "It also stands for everything below it.")}</small>
          </label>
        )}
        <div>
          <b>{t("কোন ক্রমে চেষ্টা করবে", "The order to try")}</b>
          {servers.length === 0 && <p className="soft">{t("আগে মূল সার্ভার দিন, তারপর ব্যাকআপ।", "Add the main server first, then the backups.")}</p>}
          <ol className="order">
            {servers.map((server, index) => (
              <li key={server}>
                <Place number={index + 1} server={server.replace(/\/\/.*@/, "//***@")}>
                  {index > 0 && <button type="button" className="tool" aria-label={t(`${partsOf(server).address} উপরে তুলুন`, `Move ${partsOf(server).address} up`)} onClick={() => move(index, index - 1)}><Icon name="up" /></button>}
                  <button type="button" className="tool" aria-label={t(`${partsOf(server).address} বাদ দিন`, `Remove ${partsOf(server).address}`)} onClick={() => setServers(servers.filter((one) => one !== server))}><Icon name="close" /></button>
                </Place>
              </li>
            ))}
          </ol>
          {!isAdding && !isFull && <button type="button" className="btn" onClick={() => setAdding(true)}><Icon name="plus" />{servers.length > 0 ? t("ব্যাকআপ সার্ভার", "Backup server") : t("সার্ভার", "Server")}</button>}
        </div>
        {isAdding && !isFull && (
          <div className="adding stack">
            {used.length > 0 && (
              <div className="used">
                <small className="soft">{t("আগে ব্যবহার করা", "Used before")}</small>
                {used.slice(0, 6).map((server) => <button key={server} type="button" className="btn" onClick={() => add(() => including(server))}>{partsOf(server).address}</button>)}
              </div>
            )}
            <Choice label={t("সার্ভারের ধরন", "Kind of server")} name="kind" options={KINDS.filter(([value]) => value !== "site" || !servers.includes(DIRECT))} value={kind} onChange={(kind) => (setKind(kind), setWrong(null))} />
            {kind === "site" ? <p className="soft">{t("মাঝে কোনো সার্ভার ছাড়া proxy নিজেই সাইটে যাবে।", "The proxy goes to the site itself, without another server between them.")}</p> : (
              <label>
                {t("IP আর port", "IP and port")}
                <input className="f" value={address} onChange={(event) => setAddress(event.target.value)} placeholder={kind === "plain" ? "192.0.2.1:443" : "192.0.2.1:1080"} autoComplete="off" autoCapitalize="off" inputMode="url" spellCheck={false} />
              </label>
            )}
            {(kind === "socks" || kind === "http") && (
              <div className="pair">
                <label>{t("ইউজার (থাকলে)", "User (if any)")}<input className="f" value={user} onChange={(event) => setUser(event.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} /></label>
                <label>{t("পাসওয়ার্ড", "Password")}<input className="f" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" /></label>
              </div>
            )}
            <Problem error={wrong} />
            <div className="acts">
              {servers.length > 0 && <button type="button" className="btn" onClick={() => clear(servers)}>{t("থাক", "Cancel")}</button>}
              <button type="button" className="btn" onClick={() => add(written)}>{t("ক্রমে যোগ করুন", "Add to the order")}</button>
            </div>
          </div>
        )}
        <label>
          {t("নোট (ঐচ্ছিক)", "Note (optional)")}
          <input className="f" name="note" maxLength={200} defaultValue={route?.note} />
        </label>
        <Problem error={error} />
        <button className="btn go" disabled={isBusy}>{isBusy ? t("সার্ভারগুলো দেখা হচ্ছে…", "Checking the servers…") : t("রাখুন", "Save")}</button>
      </form>
    </Sheet>
  );
}
