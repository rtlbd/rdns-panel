// The routedns-rs that this browser is signed in to, and requests to it.

import { useSyncExternalStore } from "react";
import { events } from "./events";

export interface Server {
  /** Without a slash at the end */
  url: string;
  token: string;
}

const KEY = "server";
let problem: string | null = null;
let server = stored();
const listeners = new Set<() => void>();

function stored(): Server | null {
  try {
    const text = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY);
    return text ? (JSON.parse(text) as Server) : null;
  } catch {
    return null;
  }
}

/** Also what the last user of this browser entered, to not type it again. */
export function lastUrl(): string {
  try {
    return localStorage.getItem("last-url") ?? "";
  } catch {
    return "";
  }
}

function change(to: Server | null, why: string | null) {
  server = to;
  problem = why;
  listeners.forEach((listener) => listener());
}

export function signOut(why: string | null = null) {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    // Then it wasn't stored either.
  }
  change(null, why);
}

/** Fails if the server doesn't answer or the token is wrong. */
export async function signIn(address: string, token: string, isKept: boolean) {
  const to = { url: parseAddress(address), token: token.trim() };
  await request("status", undefined, to);
  try {
    localStorage.setItem("last-url", to.url);
    (isKept ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(to));
  } catch {
    // It only lasts until the page is closed then.
  }
  change(to, null);
}

export function useServer() {
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return { server: useSyncExternalStore(subscribe, () => server), problem };
}

export function parseAddress(text: string): string {
  const trimmed = text.trim();
  const isLocal = /^(localhost|127\.0\.0\.1)(:|\/|$)/.test(trimmed);
  const full = /^https?:\/\//i.test(trimmed) ? trimmed : `${isLocal ? "http" : "https"}://${trimmed}`;
  const url = URL.canParse(full) ? new URL(full) : null;
  if (!url?.hostname) throw new Error("This is not an address like https://dns-api.example.com");
  if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    // The browser refuses it as well, but doesn't say why.
    throw new Error("The address has to start with https://, or else others could read the token");
  }
  return (url.origin + url.pathname).replace(/\/+$/, "");
}

async function request(path: string, signal?: AbortSignal, to = server): Promise<Response> {
  if (!to) throw new Error("Not signed in");
  const response = await fetch(`${to.url}/api/v1/${path}`, {
    headers: { authorization: `Bearer ${to.token}` },
    cache: "no-store",
    credentials: "omit",
    signal: signal ?? null,
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new Error(
      `No answer from ${to.url}. Check that it runs, and that "origins" in its [api] settings has ${window.location.origin}`,
    );
  });
  if (response.ok) return response;
  if (response.status === 401) {
    const why = "The server doesn't accept this token";
    if (to === server) signOut(why);
    throw new Error(why);
  }
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? `The server answered with status ${response.status}`);
}

export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await request(path, signal);
  if (!response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("The answer is not from routedns-rs. Check the address of the server.");
  }
  return (await response.json()) as T;
}

/** The server says something every 15 seconds. */
const SILENCE = 40_000;
const RETRY = 3_000;

/**
 * Server-sent events. `EventSource` can't send the token. Connects again until
 * `signal` ends it.
 */
export async function listen(
  path: string,
  signal: AbortSignal,
  on: { open: () => void; event: (type: string, data: string) => void; interrupted: (error: unknown) => void },
) {
  while (!signal.aborted) {
    let isOpen = false;
    const attempt = new AbortController();
    const stop = () => attempt.abort();
    signal.addEventListener("abort", stop);
    let timer = window.setTimeout(stop, SILENCE);
    try {
      const response = await request(path, attempt.signal);
      isOpen = true;
      on.open();
      for await (const { type, data } of events(response.body!, () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(stop, SILENCE);
      })) {
        on.event(type, data);
      }
      throw new Error();
    } catch (error) {
      // What browsers say about a broken connection is of no use.
      const text = "The live connection was interrupted. Connecting again …";
      if (!signal.aborted) on.interrupted(isOpen ? new Error(text) : error);
    } finally {
      window.clearTimeout(timer);
      stop();
      signal.removeEventListener("abort", stop);
    }
    if (!signal.aborted) await new Promise((resolve) => window.setTimeout(resolve, RETRY));
  }
}
