import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { useData, type ServerStatus } from "./api";
import { duration } from "./format";
import { Overview } from "./overview";
import { Choice } from "./parts";
import { Queries } from "./queries";
import "./style.css";
import { Upstreams } from "./upstreams";

const PAGES = [["", "Overview"], ["queries", "Queries"], ["upstreams", "Upstreams"]] as const;
const THEMES = [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]] as const;
type Theme = (typeof THEMES)[number][0];

function useHash(): string {
  const subscribe = (changed: () => void) => {
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  };
  return useSyncExternalStore(subscribe, () => window.location.hash);
}

function storedTheme(): Theme {
  try {
    return (localStorage.getItem("theme") as Theme | null) ?? "auto";
  } catch {
    return "auto";
  }
}

function App() {
  const [page = "", search = ""] = useHash().replace(/^#\/?/, "").split("?", 2);
  const [theme, setTheme] = useState(storedTheme);
  const { data: server, error } = useData<ServerStatus>("status", 30);
  useEffect(() => {
    if (theme === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("theme", theme);
    } catch {
      // It only lasts until the page is closed then.
    }
  }, [theme]);
  return (
    <>
      <aside>
        <a className="brand" href="#/"><Logo />RouteDNS</a>
        <nav>
          {PAGES.map(([path, name]) => (
            <a key={path} href={`#/${path}`} aria-current={path === page ? "page" : undefined}>{name}</a>
          ))}
        </nav>
        <footer>
          <p className="server">
            <i className={error ? "down" : server ? "up" : ""} />
            {error ? "Not reachable" : server ? `Running for ${duration(server.uptime_seconds)}` : "Connecting"}
          </p>
          {server && <p className="muted">Version {server.version}</p>}
          <Choice label="Theme" value={theme} options={THEMES} onChange={setTheme} />
        </footer>
      </aside>
      <main>
        {page === "queries" ? <Queries search={search} /> : page === "upstreams" ? <Upstreams /> : <Overview />}
      </main>
    </>
  );
}

function Logo() {
  return (
    <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" className="allowed" />
      <path d="M8 22V10h7a4 4 0 0 1 0 8H8m7 0 5 4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="22" r="2" fill="#fff" />
    </svg>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
