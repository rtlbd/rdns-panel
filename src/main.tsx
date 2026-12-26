import "@fontsource-variable/anek-bangla";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Account } from "./account";
import { Alerts } from "./alerts";
import { useEach, type Alerts as AlertsData, type ServerStatus } from "./api";
import { Bans } from "./bans";
import { forgetHalf, HalfDone } from "./both";
import { Client } from "./client";
import { Crash } from "./crash";
import { Dashboard } from "./dashboard";
import { Diagnose } from "./diagnose";
import { Docs } from "./docs";
import { Find } from "./find";
import { Icon } from "./icons";
import { plural } from "./format";
import { t } from "./lang";
import { Lists } from "./lists";
import { Login } from "./login";
import { QuickLook } from "./look";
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
import { go, start, up, useHere, useScroll, type Place } from "./way";

const GROUPS = [
  [t("দেখুন", "Watch"), [["", "home", t("ড্যাশবোর্ড", "Dashboard")], ["queries", "list", t("Query", "Queries")], ["alerts", "bell", t("Alert", "Alerts")]]],
  [t("নিয়ন্ত্রণ", "Control"), [["tenants", "users", t("Tenant", "Tenants")], ["bans", "wall", t("IP ban", "IP bans")], ["diagnose", "help", t("কেন চলছে না", "Why it doesn't work")], ["proxy", "gate", "Proxy"], ["routes", "fork", t("ডোমেইনের পথ", "Domain routes")], ["lists", "book", t("তালিকা", "Lists")]]],
  [t("সেটআপ", "Setup"), [["system", "chip", "System"], ["servers", "server", t("সার্ভার", "Server")], ["account", "user", t("একাউন্ট", "Account")], ["docs", "doc", t("গাইড ও API", "Guide and API")]]],
] as const;
/** Smaller screens have these on a page of their own. */
const MORE = {
  alerts: t("এখনকার ও আগের সমস্যা, Telegram", "Problems now and before, Telegram"),
  diagnose: t("কোনো কাস্টমারের সমস্যা কোথায়", "Where a customer's problem is"),
  proxy: t("কে ঢুকতে পারে, কে আটকেছে", "Who may enter, who was turned away"),
  routes: t("কোন ডোমেইন কোন সার্ভার দিয়ে যাবে", "Which domain goes through which server"),
  lists: t("কোন নাম চলবে, কোনটা বন্ধ", "Which names work, which are blocked"),
  system: "CPU, RAM, disk, network",
  servers: t("Upstream, অন্য সার্ভার, সার্টিফিকেট", "Upstreams, other servers, certificates"),
  account: t("পাসওয়ার্ড, 2FA, passkey, থিম, ভাষা", "Password, 2FA, passkeys, theme, language"),
  docs: t("কোনটা কীভাবে করবেন, আর API", "How to do things, and the API"),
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
  account: "password 2fa passkey পাসওয়ার্ড theme night dark language english থিম রাত ভাষা",
  docs: "docs help guide api key curl সাহায্য নিয়ম গাইড ডকস",
};
const PAGES = GROUPS.flatMap(([, pages]) => pages.map(([path, icon, name]) => [path, icon, name, WORDS[path] ?? ""] as const));

const partsOf = (hash: string) => hash.replace(/^#\/?/, "").split("?", 2) as [string, string?];

/** What a page is called, or what it is about */
function titleOf(hash: string): string | null {
  const [page, search] = partsOf(hash);
  const about = new URLSearchParams(search);
  if (page === "menu") return t("মেনু", "Menu");
  if (page === "client") return about.get("ip");
  return (page === "tenants" && about.get("code")) || (PAGES.find(([path]) => path === page)?.[2] ?? null);
}

/** Where the way back goes, if there is one. The first pages have none if they were chosen below. */
function backFrom({ hash, from, isChosen }: Place): { title: string; onClick: () => void } | null {
  const [page] = partsOf(hash);
  const above = page === "menu" ? "#/" : page === "client" ? "#/queries" : note(page) ? "#/menu" : null;
  if (from !== undefined && (!isChosen || page === "menu")) return { title: titleOf(from) ?? t("পেছনে", "Back"), onClick: () => window.history.back() };
  if (above === null) return null;
  return { title: titleOf(above)!, onClick: () => (from === undefined ? up(above) : go(above)) };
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
  const here = useHere();
  const [page, search = ""] = partsOf(here.hash);
  const back = backFrom(here);
  const title = titleOf(here.hash);
  useScroll();
  useEffect(() => {
    document.title = title ? `${title}, rdns-panel` : "rdns-panel";
  }, [title]);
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
      <header className={back ? "deep" : ""}>
        <a className="logo" href="#/">rdns-panel</a>
        {back && <Back {...back} />}
        <button className="host" aria-haspopup="dialog" aria-label={t(`সার্ভার ${name}, ${error ? "সাড়া নেই" : "চালু"}। বদলান`, `Server ${name}, ${error ? "no answer" : "running"}. Change it`)} onClick={() => setSwitching(true)}>
          <i className={error ? "dot bad" : "dot"} /><span>{name}</span><Icon name="down" />
          {others.length > 0 && <b className="badge" aria-label={t("অন্য সার্ভারে সমস্যা", "Problems on other servers")}>!</b>}
        </button>
        <button className="tool seek" onClick={() => setFinding(true)}><Icon name="search" /><span>{t("খুঁজুন", "Search")}</span><kbd aria-hidden="true">/</kbd></button>
        <QuickLook />
      </header>
      <main>
        {/* Wider screens have all pages at the side. */}
        {back && (!here.isChosen || page === "client") && here.from !== undefined && <Back {...back} />}
        <Crash key={here.id}>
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
        ) : page === "docs" ? (
          <Docs search={search} />
        ) : page === "account" ? (
          <Account />
        ) : page === "system" ? (
          <System />
        ) : page === "servers" ? (
          <Servers server={server} address={address} known={known} />
        ) : page === "" ? (
          <Dashboard server={server} others={others} />
        ) : (
          <Missing />
        )}
        </Crash>
      </main>
      <nav aria-label={t("পাতা", "Pages")}>
        {GROUPS.map(([title, pages]) => (
          <div key={title} role="group" aria-label={title}>
            <small>{title}</small>
            {pages.map(([path, icon, name]) => (
              <a key={path} className={note(path) && "more"} href={`#/${path}`} aria-current={current(path)}><Icon name={icon} />{name}{path === "alerts" && <Badge count={trouble} />}</a>
            ))}
          </div>
        ))}
        <a className="menu" href="#/menu" aria-current={page === "menu" || note(page) ? "page" : undefined}><Icon name="menu" />{t("মেনু", "Menu")}<Badge count={trouble} /></a>
      </nav>
      {isFinding && <Find pages={PAGES} onClose={() => setFinding(false)} />}
      {isSwitching && <Switch current={address} known={known} onClose={() => setSwitching(false)} />}
      <HalfDone />
      <Toast />
    </div>
  );
}

const Back = ({ title, onClick }: { title: string; onClick: () => void }) => (
  <button className="back" aria-label={t(`${title}-এ ফিরে যান`, `Back to ${title}`)} onClick={onClick}><Icon name="back" /><span>{title}</span></button>
);

const Missing = () => (
  <>
    <div className="top"><h1>{t("এই ঠিকানায় কোনো পাতা নেই", "There is no page at this address")}</h1></div>
    <p className="empty">{t("লিংকটা পুরনো বা ভুল হতে পারে।", "The link may be old or wrong.")}</p>
    <p className="ways"><a className="btn go" href="#/">{t("ড্যাশবোর্ড", "Dashboard")}</a><a className="btn" href="#/menu">{t("মেনু", "Menu")}</a></p>
  </>
);

/** How many alerts there are at the moment */
const Badge = ({ count }: { count: number }) => count > 0 && <span className="badge" aria-label={t(`${count}টা alert চলছে`, `${plural(count, "alert", "alerts")} now`)}>{count}</span>;

const Menu = ({ trouble }: { trouble: number }) => (
  <>
    <div className="top"><h1>{t("মেনু", "Menu")}</h1></div>
    {GROUPS.map(([title, pages]) => (
      <section key={title} className="group">
        <h2 className="soft">{title}</h2>
        <ul className="panel list">
          {pages.map(([path, icon, name]) => note(path) && (
            <li key={path}><Go href={`#/${path}`} icon={icon} title={name} note={note(path)!}>{path === "alerts" && <Badge count={trouble} />}</Go></li>
          ))}
          {pages.some(([path]) => path === "account") && <li><button className="row" onClick={() => signOut()}><Icon name="out" /><b className="text">{t("বের হোন", "Sign out")}</b></button></li>}
        </ul>
      </section>
    ))}
  </>
);

start();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
