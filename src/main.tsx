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
import { Tenants } from "./tenants";

const PAGES = [
  ["", "home", "ড্যাশবোর্ড"],
  ["queries", "list", "Query"],
  ["tenants", "users", "Tenant"],
  ["bans", "wall", "IP ban"],
  ["lists", "book", "তালিকা"],
  ["servers", "server", "সার্ভার"],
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
  const { data: server } = useData<ServerStatus>("status", 30);
  const { host } = new URL(address);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  return (
    <div className="app">
      <header>
        <div className="logo">rdns-panel</div>
        <span className="host">{host}</span>
        <a className="round soft" href="#/account" aria-label="একাউন্ট" aria-current={page === "account" ? "page" : undefined}><Icon name="user" /></a>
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
        ) : page === "servers" ? (
          <Servers server={server} host={host} />
        ) : (
          <Dashboard server={server} />
        )}
      </main>
      <nav aria-label="পাতা">
        {PAGES.map(([path, icon, name]) => (
          <a key={path} href={`#/${path}`} aria-current={path === page ? "page" : undefined}><Icon name={icon} />{name}</a>
        ))}
      </nav>
      <Toast />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
