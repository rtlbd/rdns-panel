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
import { Toast } from "./parts";
import { useServer } from "./server";
import { Servers } from "./servers";
import "./style.css";
import { System } from "./system";
import { Tenants } from "./tenants";

const GROUPS = [
  ["দেখুন", [["", "home", "ড্যাশবোর্ড"], ["queries", "list", "Query"]]],
  ["নিয়ন্ত্রণ", [["tenants", "users", "Tenant"], ["bans", "wall", "IP ban"], ["lists", "book", "তালিকা"]]],
  // Smaller screens have these at the top.
  ["সেটআপ", [["system", "chip", "System"], ["servers", "server", "সার্ভার"], ["account", "user", "একাউন্ট"]]],
] as const;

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
        <a className="host" href="#/system" aria-label={`সার্ভার ${host}, ${error ? "সাড়া নেই" : "চালু"}`} aria-current={current("system") ?? current("servers")}>
          <i className={error ? "dot bad" : "dot"} /><span>{host}</span>
        </a>
        <a className="tool" href="#/account" aria-label="একাউন্ট" aria-current={current("account")}><Icon name="user" /></a>
      </header>
      <main>
        {page === "queries" ? (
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
              <a key={path} href={`#/${path}`} aria-current={current(path)}><Icon name={icon} />{name}</a>
            ))}
          </div>
        ))}
      </nav>
      <Toast />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
