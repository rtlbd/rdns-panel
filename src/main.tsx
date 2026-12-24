import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { useData, type ServerStatus } from "./api";
import { duration } from "./format";
import { Login } from "./login";
import { Overview } from "./overview";
import { Choice, Logo } from "./parts";
import { Queries } from "./queries";
import { signOut, useServer } from "./server";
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
  const { server, problem } = useServer();
  // Nothing of one server should stay for the next.
  return server ? <Panel key={server.url} address={server.url} /> : <Login problem={problem} />;
}

function Panel({ address }: { address: string }) {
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
          <p className="muted">{new URL(address).host}{server && `, version ${server.version}`}</p>
          <Choice label="Theme" value={theme} options={THEMES} onChange={setTheme} />
          <button className="plain sign-out" onClick={() => signOut()}>Sign out</button>
        </footer>
      </aside>
      <main>
        {page === "queries" ? <Queries search={search} /> : page === "upstreams" ? <Upstreams /> : <Overview />}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
