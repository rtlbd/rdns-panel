import "@fontsource-variable/anek-bangla";
import { StrictMode, useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Account } from "./account";
import { useData, type ServerStatus } from "./api";
import { Bans } from "./bans";
import { Dashboard } from "./dashboard";
import { Icon } from "./icons";
import { Lists } from "./lists";
import { Login } from "./login";
import { Queries } from "./queries";
import { Go, Toast } from "./parts";
import { signOut, useServer } from "./server";
import { Servers } from "./servers";
import "./style.css";
import { System } from "./system";
import { Tenants } from "./tenants";

const GROUPS = [
  ["দেখুন", [["", "home", "ড্যাশবোর্ড"], ["queries", "list", "Query"]]],
  ["নিয়ন্ত্রণ", [["tenants", "users", "Tenant"], ["bans", "wall", "IP ban"], ["lists", "book", "তালিকা"]]],
  ["সেটআপ", [["system", "chip", "System"], ["servers", "server", "সার্ভার"], ["account", "user", "একাউন্ট"]]],
] as const;
/** Smaller screens have these on a page of their own. */
const MORE = {
  lists: "কোন নাম চলবে, কোনটা বন্ধ",
  system: "CPU, RAM, disk, network",
  servers: "Listener, upstream, সার্টিফিকেট",
  account: "পাসওয়ার্ড, 2FA, passkey",
};
const note = (path: string) => (MORE as Record<string, string>)[path];

function useHash(): string {
  const subscribe = (changed: () => void) => {
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  };
  return useSyncExternalStore(subscribe, () => window.location.hash);
}

function App() {
  const { server, problem } = useServer();
  // Nothing of one server should stay for the next.
  return server ? <Panel key={server.url} address={server.url} /> : <Login problem={problem} />;
}

function Panel({ address }: { address: string }) {
  const [page = "", search = ""] = useHash().replace(/^#\/?/, "").split("?", 2);
  const { data: server, error } = useData<ServerStatus>("status", 30);
  const { host } = new URL(address);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  const current = (path: string) => (path === page ? "page" : undefined);
  return (
    <div className="app">
      <header>
        <a className="logo" href="#/">rdns-panel</a>
        <p className="host" aria-label={`সার্ভার ${host}, ${error ? "সাড়া নেই" : "চালু"}`}>
          <i className={error ? "dot bad" : "dot"} /><span>{host}</span>
        </p>
      </header>
      <main>
        {page === "menu" ? (
          <Menu />
        ) : page === "queries" ? (
          <Queries search={search} />
        ) : page === "tenants" ? (
          <Tenants places={server?.device_lock?.devices ?? null} />
        ) : page === "bans" ? (
          <Bans />
        ) : page === "lists" ? (
          <Lists />
        ) : page === "account" ? (
          <Account />
        ) : page === "system" ? (
          <System />
        ) : page === "servers" ? (
          <Servers server={server} host={host} />
        ) : (
          <Dashboard server={server} />
        )}
      </main>
      <nav aria-label="পাতা">
        {GROUPS.map(([title, pages]) => (
          <div key={title} role="group" aria-label={title}>
            <small>{title}</small>
            {pages.map(([path, icon, name]) => (
              <a key={path} className={note(path) && "more"} href={`#/${path}`} aria-current={current(path)}><Icon name={icon} />{name}</a>
            ))}
          </div>
        ))}
        <a className="menu" href="#/menu" aria-current={page === "menu" || note(page) ? "page" : undefined}><Icon name="menu" />মেনু</a>
      </nav>
      <Toast />
    </div>
  );
}

const Menu = () => (
  <>
    <div className="top"><h1>মেনু</h1></div>
    <ul className="panel list">
      {GROUPS.flatMap(([, pages]) => pages.map(([path, icon, name]) => note(path) && (
        <li key={path}><Go href={`#/${path}`} icon={icon} title={name} note={note(path)!} /></li>
      )))}
      <li><button className="row" onClick={() => signOut()}><Icon name="out" /><b className="text">বের হোন</b></button></li>
    </ul>
  </>
);

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
