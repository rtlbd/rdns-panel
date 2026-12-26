// What routedns-rs answers, and hooks to get it.

import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "./lang";
import { allServers, ApiError, brief, Ended, get, getSoon, listen, message, useServer, type Server } from "./server";
import { keep, recall } from "./way";

export type Status = "allowed" | "blocked" | "rate_limited" | "error";

export interface Counts {
  queries: number;
  blocked: number;
  rate_limited: number;
  errors: number;
  cached: number;
  average_ms: number | null;
}
export type Point = Counts & { time: string };
export interface Row {
  value: string;
  count: number;
  average_ms: number | null;
}
type Table = "names" | "blocked_names" | "clients" | "tenants" | "types" | "rcodes" | "lists" | "upstreams" | "listeners";
export interface Stats {
  from: string;
  to: string;
  step_seconds: number;
  total: Counts;
  series: Point[];
  /** Nothing is known about the time before it. */
  first: string | null;
  top: Record<Table, Row[]>;
}
export interface Query {
  id: number;
  time: string;
  client: string;
  tenant: string | null;
  listener: string;
  name: string;
  type: string;
  rcode: string | null;
  status: Status;
  elapsed_ms: number;
  answers: string[];
  cached: boolean | null;
  rule: { group: string; list: string | null; rule: string | null } | null;
  upstream: { id: string; elapsed_ms: number } | null;
}
interface Endpoint {
  id: string;
  protocol: string;
  address: string;
}
export type Upstream = Endpoint & {
  queries: number;
  responses: Record<string, number>;
  errors: Record<string, number>;
};
export interface ServerStatus {
  version: string;
  started_at: string;
  history: { queries: number; days: number };
  listeners: Endpoint[];
  connections: number;
  tenants: { active: number; inactive: number; suspended: number } | null;
  bans: number | null;
  device_lock: { devices: number; ttl: number } | null;
  /** The days that are left, by file */
  certificates: Record<string, number> | null;
}
interface Space {
  used: number;
  total: number;
}
export interface Usage {
  /** In percent of all cores */
  cpu: number;
  /** In percent */
  memory: number;
  /** Of the last minute */
  load: number;
  /** Bytes per second */
  received: number;
  sent: number;
}
/** The machine that the server runs on. */
export interface Machine {
  os: { name: string | null; kernel: string; architecture: string; processor: string | null; started_at: string };
  cpu: { cores: number[]; steal: number };
  /** Of 1, 5 and 15 minutes */
  load: [number, number, number];
  /** In bytes. `cache` is given to programs when they need it. */
  memory: { total: number; server: number; others: number; cache: number };
  swap: Space;
  disks: (Space & { path: string })[];
  /** `lost` packets came faster than they could be read, in the last hour. */
  network: { connections: number; lost: number };
  server: { started_at: string; cpu: number; files: number; most_files: number | null; history: number };
  now: Usage;
  from: string;
  to: string;
  first: string | null;
  step_seconds: number;
  /** Nothing is known if the server was off. */
  series: (Partial<Usage> & { time: string })[];
}
export type TenantStatus = "active" | "inactive" | "suspended";
export interface Tenant {
  code: string;
  status: TenantStatus;
  connections: number;
  devices: number | null;
}
export interface TenantDetails {
  code: string;
  status: TenantStatus;
  connections: { ip: string; listener: string; since: string }[];
  /** `expires_in` is `null` while it is connected. */
  devices: { id: string; ip: string; connections: number; expires_in: number | null }[] | null;
}
export interface Ban {
  ip: string;
  reason: string;
  banned_at: string;
  expires_at: string | null;
}
export interface Alert {
  id: string;
  /** In English, as in the message */
  text: string;
  since: string;
}
export type PastAlert = Alert & { until: string };
export interface Alerts {
  alerts: Alert[];
  /** The latest first, up to 100 */
  past: PastAlert[];
  /** `unused`: nothing was sent since the start. */
  telegram: "ok" | "failing" | "unused" | "off";
}
/** Whether the proxy serves an address. `guest`: somebody has allowed it. */
export type Verdict = "ok" | "guest" | "inactive" | "suspended" | "no-pass";
export interface Pass {
  ip: string;
  tenant: string;
  verdict: Verdict;
  connected: boolean;
  seen_at: string;
}
export interface Refused {
  ip: string;
  reason: Verdict;
  tenant: string | null;
  site: string | null;
  count: number;
  last_at: string;
}
export interface Guest {
  ip: string;
  note: string;
  since: string;
  until: string;
}
/** `log` serves everyone, and `refused` are those that `enforce` would turn away. */
export type Mode = "off" | "log" | "enforce";
export interface Passes {
  mode: Mode;
  ttl: number;
  passes: Pass[];
  guests: Guest[];
  refused: Refused[];
}
interface Visit {
  ip: string;
  listener: string;
  at: string;
}
/** Why something doesn't work for a tenant */
export interface Diagnosis {
  code: string;
  status: TenantStatus | "unknown";
  expires_at: string | null;
  problems: { id: string; text: string }[];
  last_seen: Visit | null;
  last_refused: (Visit & { reason: string }) | null;
  /** `null` without a proxy */
  passes: Pass[] | null;
  refused: Refused[] | null;
}
/** A server that this one asks */
export interface Outgoing {
  resolver: string;
  address: string;
  encrypted: boolean;
  has_secret: boolean;
  works: boolean | null;
  error: string | null;
  milliseconds: number | null;
  checked_at: string | null;
  worked_at: string | null;
}
/** A server that asks this one */
export interface Incoming {
  listener: string;
  ip: string;
  encrypted: boolean;
  last_at: string;
  checked_at: string | null;
}
export interface Account {
  name: string;
  totp: boolean;
  sessions: number;
  passkeys: { id: string; name: string; host: string; created_at: string; used_at: string | null }[];
}

/** Asks again every `seconds`, if there is a path. Keeps the last data while it waits. */
export function useData<T>(path: string | null, seconds: number) {
  const [state, setState] = useState<{ path: string; data: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMissing, setMissing] = useState(false);
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((round) => round + 1), []);
  useEffect(() => {
    if (path === null) return;
    const abort = new AbortController();
    let timer: number | undefined;
    const load = async () => {
      window.clearTimeout(timer);
      try {
        const data = await get<T>(path, abort.signal);
        setState({ path, data });
        setError(null);
      } catch (problem) {
        if (abort.signal.aborted) return;
        setMissing(problem instanceof ApiError && problem.status === 404);
        setError(message(problem));
      }
      // Nobody looks at a hidden page.
      if (!document.hidden && !abort.signal.aborted) timer = window.setTimeout(load, seconds * 1000);
    };
    const onVisible = () => void (document.hidden || load());
    document.addEventListener("visibilitychange", onVisible);
    void load();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [path, seconds, round]);
  // `isMissing`: the server isn't configured for it.
  return { data: state?.data ?? null, error, isMissing, reload, isStale: state !== null && state.path !== path };
}

/** What one of the servers answers */
export interface Answer<T> {
  server: Server;
  data: T | null;
  error: string | null;
  /** The same, next to the name of the server */
  brief: string;
  /** The server isn't configured for it. */
  isMissing: boolean;
  /** Somebody has to sign in there first. */
  isEnded: boolean;
}

const UNKNOWN = { data: null, error: null, brief: "", isMissing: false, isEnded: false };

/** The same as `useData`, from every server. One that is off doesn't hold up the others. */
export function useEach<T>(path: string, seconds: number) {
  const { servers } = useServer();
  const [state, setState] = useState<{ path: string; answers: Record<string, Omit<Answer<T>, "server">> }>({ path, answers: {} });
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((round) => round + 1), []);
  const sessions = servers.map(({ url, token }) => `${url} ${token}`).join();
  useEffect(() => {
    const abort = new AbortController();
    let timer: number | undefined;
    const set = (url: string, to: Partial<Answer<T>>) =>
      setState((before) => {
        const answers = before.path === path ? before.answers : {};
        const old = answers[url] ?? UNKNOWN;
        return { path, answers: { ...answers, [url]: { ...old, ...to } } };
      });
    const load = async () => {
      window.clearTimeout(timer);
      await Promise.all(allServers().map(async (server) => {
        try {
          if (!server.token) throw new Ended(t("আগে ঢুকতে হবে।", "Sign in first."));
          const data = await getSoon<T>(path, abort.signal, server);
          set(server.url, { data, error: null, brief: "", isMissing: false, isEnded: false });
        } catch (problem) {
          if (abort.signal.aborted) return;
          // What it said before may be wrong by now.
          set(server.url, { data: null, error: message(problem), brief: brief(problem), isMissing: problem instanceof ApiError && problem.status === 404, isEnded: problem instanceof Ended });
        }
      }));
      if (!document.hidden && !abort.signal.aborted) timer = window.setTimeout(load, seconds * 1000);
    };
    const onVisible = () => void (document.hidden || load());
    document.addEventListener("visibilitychange", onVisible);
    void load();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [path, seconds, round, sessions]);
  const answers = state.path === path ? state.answers : {};
  return { ...everyAnswer(servers, answers), reload };
}

export function everyAnswer<T>(servers: Server[], answers: Record<string, Omit<Answer<T>, "server">>) {
  const all = servers.map((server): Answer<T> => ({ server, ...(answers[server.url] ?? UNKNOWN) }));
  return {
    /** Without data and error if it hasn't answered yet */
    all,
    /** Those that are configured for it, as far as it's known. Changes have to reach slow ones too. */
    here: all.filter((one) => !one.isMissing),
    isReady: all.every(({ data, error }) => data || error),
  };
}

const PAGE = 100;
/** The table gets slow with more. */
const MAX_LIVE = 500;

interface Page {
  queries: Query[];
  next: number | null;
}

const key = (query: Query) => `${query.id} ${query.time}`;

/** The latest first. */
function merge(a: Query[], b: Query[]): Query[] {
  const all = new Map([...a, ...b].map((query) => [key(query), query]));
  return [...all.values()].sort((x, y) => Date.parse(y.time) - Date.parse(x.time) || y.id - x.id);
}

interface Paused {
  filter: string;
  queries: Query[];
  next: number | null;
}

/** Queries that match `filter`, with new ones as they come if `isLive`. */
export function useQueries(filter: string, isLive: boolean) {
  const [queries, setQueries] = useState<Query[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lost, setLost] = useState(0);
  const current = useRef(filter);

  useEffect(() => {
    const abort = new AbortController();
    if (current.current !== filter) setQueries(null);
    current.current = filter;
    setLost(0);
    const load = async () => {
      try {
        const page = await get<Page>(`queries?limit=${PAGE}&${filter}`, abort.signal);
        setQueries((old) => merge(page.queries, old ?? []));
        setNext((old) => old ?? page.next);
        setError(null);
      } catch (problem) {
        if (!abort.signal.aborted) setError(message(problem));
      }
    };
    setNext(null);
    if (!isLive) {
      const old = recall<Paused>("paused");
      if (old?.filter === filter) {
        setQueries(old.queries);
        setNext(old.next);
        return;
      }
      void load();
      return () => abort.abort();
    }
    // Drawing each one on its own is too much for a busy server.
    let waiting: Query[] = [];
    void listen(`queries/live?${filter}`, abort.signal, {
      // Only then, so that nothing is missed in between. Also after an
      // interruption.
      open: () => void load(),
      event: (type, data) => {
        if (type === "lost") setLost((sum) => sum + Number(data));
        else waiting.push(JSON.parse(data));
      },
      interrupted: (problem) => setError(message(problem)),
    });
    const timer = window.setInterval(() => {
      if (waiting.length === 0) return;
      const fresh = waiting.slice(-MAX_LIVE);
      waiting = [];
      setQueries((old) => {
        const all = merge(fresh, old ?? []);
        if (all.length <= MAX_LIVE) return all;
        const kept = all.slice(0, MAX_LIVE);
        setNext(kept.at(-1)!.id);
        return kept;
      });
    }, 400);
    return () => {
      abort.abort();
      window.clearInterval(timer);
    };
  }, [filter, isLive]);

  // Somebody who went far back shouldn't have to do it again after a look at another page.
  useEffect(() => keep("paused", !isLive && queries ? { filter, queries, next } satisfies Paused : undefined), [filter, isLive, queries, next]);

  const more = useCallback(async () => {
    try {
      const page = await get<Page>(`queries?limit=${PAGE}&before=${next}&${filter}`);
      if (current.current !== filter) return;
      setQueries((old) => merge(old ?? [], page.queries));
      setNext(page.next);
    } catch (problem) {
      setError(message(problem));
    }
  }, [filter, next]);
  return { queries, error, lost, more: next === null ? null : more };
}
