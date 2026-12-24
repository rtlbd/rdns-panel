// What routedns-rs answers, and hooks to get it.

import { useCallback, useEffect, useRef, useState } from "react";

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
type Table = "names" | "blocked_names" | "clients" | "tenants" | "types" | "rcodes" | "lists" | "upstreams";
export interface Stats {
  from: string;
  to: string;
  step_seconds: number;
  total: Counts;
  series: Point[];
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
  started: string;
  uptime_seconds: number;
  history: number;
  listeners: Endpoint[];
}

export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/v1/${path}`, { redirect: "manual", signal: signal ?? null });
  // Cloudflare Access wants the user to sign in again.
  if (response.type === "opaqueredirect" || response.status === 401) {
    throw new Error("Your session has ended. Reload the page to sign in again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `The server answered with status ${response.status}`);
  return body as T;
}

/** Asks again every `seconds`. Keeps the last data while it waits. */
export function useData<T>(path: string, seconds: number) {
  const [state, setState] = useState<{ path: string; data: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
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
  }, [path, seconds]);
  return { data: state?.data ?? null, error, isStale: state !== null && state.path !== path };
}

const PAGE = 100;
/** The table gets slow with more. */
const MAX_LIVE = 500;

interface Page {
  queries: Query[];
  next: number | null;
}

const key = (query: Query) => `${query.id} ${query.time}`;

/** The latest first. IDs start again when the server does. */
function merge(a: Query[], b: Query[]): Query[] {
  const all = new Map([...a, ...b].map((query) => [key(query), query]));
  return [...all.values()].sort((x, y) => Date.parse(y.time) - Date.parse(x.time) || y.id - x.id);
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
      void load();
      return () => abort.abort();
    }
    const events = new EventSource(`/api/v1/queries/live?${filter}`);
    // Only then, so that nothing is missed in between. Also after an
    // interruption.
    events.onopen = () => void load();
    events.onerror = () => setError("The live connection was interrupted. Connecting again …");
    // Drawing each one on its own is too much for a busy server.
    let waiting: Query[] = [];
    events.onmessage = (event) => void waiting.push(JSON.parse(event.data));
    events.addEventListener("lost", (event) => setLost((sum) => sum + Number((event as MessageEvent).data)));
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
      events.close();
      window.clearInterval(timer);
    };
  }, [filter, isLive]);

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

function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : String(problem);
}
