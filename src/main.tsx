import "@fontsource-variable/anek-bangla";
import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Account } from "./account";
import { Alerts } from "./alerts";
import { useEach, type Alerts as AlertsData, type ServerStatus } from "./api";
import { Bans } from "./bans";
import { forgetHalf, HalfDone } from "./both";
import { Client } from "./client";
import { Dashboard } from "./dashboard";
import { Diagnose } from "./diagnose";
import { Find } from "./find";
import { Icon } from "./icons";
import { Lists } from "./lists";
import { Login } from "./login";
import { Queries } from "./queries";
import { Go, Toast } from "./parts";
import { Proxy } from "./proxy";
import { nameOf, signOut, switchTo, useServer } from "./server";
import { Servers } from "./servers";
import { Sites } from "./sites";
import "./style.css";
import { Switch, trouble as troubleOf } from "./switch";
import { System } from "./system";
import { Tenants } from "./tenants";

const GROUPS = [
  ["দেখুন", [["", "home", "ড্যাশবোর্ড"], ["queries", "list", "Query"], ["alerts", "bell", "Alert"]]],
  ["নিয়ন্ত্রণ", [["tenants", "users", "Tenant"], ["bans", "wall", "IP ban"], ["diagnose", "help", "কেন চলছে না"], ["proxy", "gate", "Proxy"], ["routes", "fork", "ডোমেইনের পথ"], ["lists", "book", "তালিকা"]]],
  ["সেটআপ", [["system", "chip", "System"], ["servers", "server", "সার্ভার"], ["account", "user", "একাউন্ট"]]],
] as const;
/** Smaller screens have these on a page of their own. */
const MORE = {
  alerts: "এখনকার ও আগের সমস্যা, Telegram",
  diagnose: "কোনো কাস্টমারের সমস্যা কোথায়",
  proxy: "কে ঢুকতে পারে, কে আটকেছে",
  routes: "কোন ডোমেইন কোন সার্ভার দিয়ে যাবে",
  lists: "কোন নাম চলবে, কোনটা বন্ধ",
  system: "CPU, RAM, disk, network",
  servers: "Upstream, অন্য সার্ভার, সার্টিফিকেট",
  account: "পাসওয়ার্ড, 2FA, passkey",
};
const note = (path: string) => (MORE as Record<string, string>)[path];

/** What somebody may type for a page, besides its name */
const WORDS: Record<string, string> = {
  "": "home dashboard হোম",
  queries: "log লগ",
  alerts: "telegram notification সতর্কতা সমস্যা নোটিফিকেশন",
  lists: "blocklist allowlist bd ডোমেইন",
  diagnose: "diagnose problem সমস্যা অভিযোগ মেয়াদ",
  proxy: "sni pass subscriber enforce log guest",
  routes: "route path socks5 failover backup পথ রুট",
  system: "cpu ram load disk network os সিস্টেম",
  servers: "server upstream listener link encryption certificate সার্টিফিকেট",
  account: "password 2fa passkey পাসওয়ার্ড",
};
const PAGES = GROUPS.flatMap(([, pages]) => pages.map(([path, icon, name]) => [path, icon, name, WORDS[path] ?? ""] as const));

function useHash(): string {
  const subscribe = (changed: () => void) => {
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  };
  return useSyncExternalStore(subscribe, () => window.location.hash);
}

function App() {
  const { servers, server, url, problem } = useServer();
  const isOut = !servers.some(({ token }) => token);
  useEffect(() => {
    if (isOut) forgetHalf();
  }, [isOut]);
  // Nothing of one server should stay for the next.
  return server?.token ? <Panel key={url} address={url} /> : <Login key={url} address={url} problem={problem} others={servers.filter((one) => one.token)} onSwitch={switchTo} />;
}

function Panel({ address }: { address: string }) {
  const [page = "", search = ""] = useHash().replace(/^#\/?/, "").split("?", 2);
  const states = useEach<ServerStatus>("status", 30);
  const warnings = useEach<AlertsData>("alerts", 30);
  const known = { status: states.all, alerts: warnings.all };
  const isCurrent = (one: { server: { url: string } }) => one.server.url === address;
  const server = states.all.find(isCurrent)?.data ?? null;
  const error = states.all.find(isCurrent)?.error ?? null;
  const alerts = { ...(warnings.all.find(isCurrent) ?? { data: null, error: null, isMissing: false }), reload: warnings.reload };
  const trouble = alerts.data?.alerts.length ?? 0;
  /** Of those that aren't shown */
  const others = states.all.filter((one) => !isCurrent(one)).flatMap(({ server: { url } }) => {
    const wrong = troubleOf(url, known);
    return wrong ? [{ url, name: nameOf(url), ...wrong }] : [];
  });
  const name = nameOf(address);
  const [isSwitching, setSwitching] = useState(false);
  const [isFinding, setFinding] = useState(false);
  const ip = page === "client" ? new URLSearchParams(search).get("ip") : null;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, ip]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const isTyping = (event.target as Element).matches("input, select");
      if (!(event.key === "k" && (event.ctrlKey || event.metaKey)) && (event.key !== "/" || isTyping)) return;
      event.preventDefault();
      // Not above another sheet
      if (!document.querySelector("dialog[open]")) setFinding(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const current = (path: string) => (path === (ip ? "queries" : page) ? "page" : undefined);
  return (
    <div className="app">
      <header>
        <a className="logo" href="#/">rdns-panel</a>
        <button className="host" aria-haspopup="dialog" aria-label={`সার্ভার ${name}, ${error ? "সাড়া নেই" : "চালু"}। বদলান`} onClick={() => setSwitching(true)}>
          <i className={error ? "dot bad" : "dot"} /><span>{name}</span><Icon name="down" />
          {others.length > 0 && <b className="badge" aria-label="অন্য সার্ভারে সমস্যা">!</b>}
        </button>
        <button className="tool seek" onClick={() => setFinding(true)}><Icon name="search" /><span>খুঁজুন</span><kbd aria-hidden="true">/</kbd></button>
      </header>
      <main>
        {page === "menu" ? (
          <Menu trouble={trouble} />
        ) : page === "queries" ? (
          <Queries search={search} />
        ) : ip ? (
          <Client key={ip} ip={ip} />
        ) : page === "tenants" ? (
          <Tenants search={search} />
        ) : page === "alerts" ? (
          <Alerts alerts={alerts} />
        ) : page === "bans" ? (
          <Bans />
        ) : page === "diagnose" ? (
          <Diagnose search={search} />
        ) : page === "proxy" ? (
          <Proxy />
        ) : page === "routes" ? (
          <Sites search={search} />
        ) : page === "lists" ? (
          <Lists search={search} />
        ) : page === "account" ? (
          <Account />
        ) : page === "system" ? (
          <System />
        ) : page === "servers" ? (
          <Servers server={server} address={address} known={known} />
        ) : (
          <Dashboard server={server} others={others} />
        )}
      </main>
      <nav aria-label="পাতা">
        {GROUPS.map(([title, pages]) => (
          <div key={title} role="group" aria-label={title}>
            <small>{title}</small>
            {pages.map(([path, icon, name]) => (
              <a key={path} className={note(path) && "more"} href={`#/${path}`} aria-current={current(path)}><Icon name={icon} />{name}{path === "alerts" && <Badge count={trouble} />}</a>
            ))}
          </div>
        ))}
        <a className="menu" href="#/menu" aria-current={page === "menu" || note(page) ? "page" : undefined}><Icon name="menu" />মেনু<Badge count={trouble} /></a>
      </nav>
      {isFinding && <Find pages={PAGES} onClose={() => setFinding(false)} />}
      {isSwitching && <Switch current={address} known={known} onClose={() => setSwitching(false)} />}
      <HalfDone />
      <Toast />
    </div>
  );
}

/** How many alerts there are at the moment */
const Badge = ({ count }: { count: number }) => count > 0 && <span className="badge" aria-label={`${count}টা alert চলছে`}>{count}</span>;

const Menu = ({ trouble }: { trouble: number }) => (
  <>
    <div className="top"><h1>মেনু</h1></div>
    {GROUPS.map(([title, pages]) => (
      <section key={title} className="group">
        <h2 className="soft">{title}</h2>
        <ul className="panel list">
          {pages.map(([path, icon, name]) => note(path) && (
            <li key={path}><Go href={`#/${path}`} icon={icon} title={name} note={note(path)!}>{path === "alerts" && <Badge count={trouble} />}</Go></li>
          ))}
          {pages.some(([path]) => path === "account") && <li><button className="row" onClick={() => signOut()}><Icon name="out" /><b className="text">বের হোন</b></button></li>}
        </ul>
      </section>
    ))}
  </>
);

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
