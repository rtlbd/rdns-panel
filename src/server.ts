// The routedns-rs servers that this browser is signed in to, and requests to them.

import { useSyncExternalStore } from "react";
import { events } from "./events";
import { t } from "./lang";

export interface Server {
  /** Without a slash at the end */
  url: string;
  /** `null` once the session has ended */
  token: string | null;
}
interface State {
  servers: Server[];
  /** The one that is shown */
  url: string;
  problem: string | null;
}

const KEY = "server";
const LAST = "last-url";
const readFrom = (storage: () => Storage, key: string) => {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
};

/** Before there could be several, it was only one. */
const parse = (text: string | null) => [JSON.parse(text ?? "[]") as Server | Server[]].flat();
const sorted = (all: Server[]) => all.sort((a, b) => a.url.localeCompare(b.url));

/** Those of this tab, and those that are kept. */
function stored(): Server[] {
  const found = new Map<string, Server>();
  for (const storage of [() => sessionStorage, () => localStorage]) {
    try {
      for (const one of parse(readFrom(storage, KEY))) if (!found.get(one.url)?.token) found.set(one.url, one);
    } catch {
      // Then it's as if there was nothing.
    }
  }
  return sorted([...found.values()]);
}

let state: State = { servers: stored(), url: readFrom(() => sessionStorage, LAST) ?? readFrom(() => localStorage, LAST) ?? "", problem: null };
const listeners = new Set<() => void>();

function change(to: Partial<State>) {
  state = { ...state, ...to };
  listeners.forEach((listener) => listener());
}

/** Puts it in place of the old one, or only takes that away. */
function replace(url: string, server: Server | null, isKept = true): Server[] {
  try {
    for (const [storage, isHere] of [[sessionStorage, !isKept], [localStorage, isKept]] as const) {
      const rest = parse(storage.getItem(KEY)).filter((one) => one.url !== url);
      storage.setItem(KEY, JSON.stringify(server && isHere ? [...rest, server] : rest));
    }
  } catch {
    // It only lasts until the page is closed then.
  }
  return sorted([...state.servers.filter((one) => one.url !== url), ...(server ? [server] : [])]);
}
/** Without a session. It stays in the list, to not type it again. */
const ended = (url: string) => replace(url, { url, token: null });

function remember(url: string) {
  try {
    sessionStorage.setItem(LAST, url);
    localStorage.setItem(LAST, url);
  } catch {
    // Then the first one is shown again next time.
  }
}

const current = () => state.servers.find(({ url }) => url === state.url) ?? null;

/** Shows another one. */
export function switchTo(url: string) {
  remember(url);
  change({ url, problem: null });
}

const end = (server: Server | undefined) => {
  // The server ends it by itself if this gets lost.
  if (server?.token) call("DELETE", "account/session", undefined, server).catch(() => {});
};

/** Of all servers */
export function signOut() {
  for (const server of state.servers) {
    end(server);
    change({ servers: ended(server.url), problem: null });
  }
}

/** Leaves a server out from now on. */
export function forget(url: string) {
  end(state.servers.find((one) => one.url === url));
  const servers = replace(url, null);
  change({ servers });
  if (state.url === url) switchTo(servers[0]?.url ?? "");
}

/** Whether there is a routedns-rs with a panel, and if someone can sign in yet. */
export async function find(address: string): Promise<{ url: string; hasAccount: boolean }> {
  const url = parseAddress(address);
  const answer = await call<{ has_account: boolean }>("GET", "login", undefined, { url, token: null });
  return { url, hasAccount: answer.has_account };
}

/** What to do before someone is signed in, with a path that begins with `login`. */
export const ask = <T>(url: string, path: string, body: object) => call<T>("POST", path, body, { url, token: null });

/**
 * `path` says how, and `body` has what it needs. A server that is added while
 * another one is shown doesn't replace it.
 */
export async function signIn(url: string, path: string, body: object, isKept: boolean) {
  const { token } = await ask<{ token: string }>(url, path, body);
  const isAdded = current()?.token && state.url !== url;
  const servers = replace(url, { url, token }, isKept);
  if (!isAdded) remember(url);
  change({ servers, problem: null, ...(!isAdded && { url }) });
}

export function useServer() {
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const now = useSyncExternalStore(subscribe, () => state);
  return { ...now, server: now.servers.find(({ url }) => url === now.url) ?? null };
}

export const allServers = () => state.servers;

export const hostOf = (url: string) => url.replace(/^https?:\/\//, "");

/** What people call it: `dns-api` of `dns-api.example.com`, unless another one starts the same. */
export function nameOf(url: string, all: Server[] = state.servers): string {
  const first = (url: string) => (/^[\d.:[\]]+(\/|$)|^localhost/.test(hostOf(url)) ? hostOf(url) : hostOf(url).split(".")[0]!);
  return all.some((one) => one.url !== url && first(one.url) === first(url)) ? hostOf(url) : first(url);
}

export function parseAddress(text: string): string {
  const trimmed = text.trim();
  const isLocal = /^(localhost|127\.0\.0\.1)(:|\/|$)/.test(trimmed);
  const full = /^https?:\/\//i.test(trimmed) ? trimmed : `${isLocal ? "http" : "https"}://${trimmed}`;
  const url = URL.canParse(full) ? new URL(full) : null;
  if (!url?.hostname) throw new Error(t("ঠিকানাটা ঠিক নয়। এভাবে লিখুন: https://dns-api.example.com", "This isn't an address. Write it like this: https://dns-api.example.com"));
  if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    // The browser refuses it as well, but doesn't say why.
    throw new Error(t("ঠিকানা https:// দিয়ে শুরু হতে হবে, নইলে পাসওয়ার্ড অন্য কেউ দেখে ফেলতে পারে।", "The address has to start with https://, or others could see the password."));
  }
  return (url.origin + url.pathname).replace(/\/+$/, "");
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
}

/** There is no session, so somebody has to sign in first. */
export class Ended extends Error {}

/** It is off, or doesn't let this page in. */
class Silent extends Error {}

const isTimeout = (reason: unknown) => reason instanceof DOMException && reason.name === "TimeoutError";
/** A server that is off may not even refuse. Browsers wait for minutes then. */
const PATIENCE = 8_000;

type To = { url: string; token: string | null };

async function request(
  path: string,
  { method = "GET", body, signal, to = current() }: { method?: string; body?: object | undefined; signal?: AbortSignal | undefined; to?: To | null } = {},
): Promise<Response> {
  if (!to) throw new Ended(t("আগে ঢুকতে হবে।", "Sign in first."));
  const response = await fetch(`${to.url}/api/v1/${path}`, {
    method,
    headers: {
      ...(to.token && { authorization: `Bearer ${to.token}` }),
      ...(body && { "content-type": "application/json" }),
    },
    body: body ? JSON.stringify(body) : null,
    cache: "no-store",
    credentials: "omit",
    signal: signal ?? null,
  }).catch((error: unknown) => {
    if (signal?.aborted && !isTimeout(signal.reason)) throw error;
    throw new Silent(
      t(`${to.url} থেকে উত্তর আসেনি। দেখুন সার্ভার চালু আছে কি না, আর তার [panel]-এর origins-এ ${window.location.origin} আছে কি না।`, `No answer from ${to.url}. Check whether the server runs, and whether the origins of its [panel] have ${window.location.origin}.`),
    );
  });
  if (response.ok) return response;
  const text = ((await response.json().catch(() => null)) as { error?: string } | null)?.error;
  if (response.status === 401 && to.token) {
    const why = t("সময় শেষ, তাই আবার ঢুকতে হবে।", "The session has ended, so sign in again.");
    // Somebody may have signed in again since it was sent.
    if (state.servers.some(({ url, token }) => url === to.url && token === to.token)) {
      change({ servers: ended(to.url), ...(to.url === state.url && { problem: why }) });
    }
    throw new Ended(why);
  }
  throw new ApiError(translate(text) ?? t(`সার্ভার ${response.status} উত্তর দিয়েছে।`, `The server answered with status ${response.status}.`), response.status, text ?? "");
}

/** What people see often. The rest is for those who read the documentation. */
const TEXTS: Record<string, string> = {
  "the name or the password is wrong": t("নাম বা পাসওয়ার্ড ভুল।", "The name or the password is wrong."),
  "the password is wrong": t("পাসওয়ার্ড ভুল।", "The password is wrong."),
  "the code is wrong": t("কোডটা ভুল। একবার ব্যবহার করা কোড আবার চলে না, নতুনটা দিন।", "The code is wrong. Each code works only once, so use the next one."),
  "the setup code is wrong or too old": t("Setup code ভুল, বা তার সময় শেষ।", "The setup code is wrong or too old."),
  "too many wrong attempts, wait 15 minutes": t("অনেকবার ভুল হয়েছে। 15 মিনিট পর আবার চেষ্টা করুন।", "Too many wrong attempts. Try again in 15 minutes."),
  "the password must have 12 to 200 characters": t("পাসওয়ার্ড অন্তত 12 অক্ষরের হতে হবে।", "The password must have at least 12 characters."),
  "this passkey isn't known here": t("এই passkey এখানে যোগ করা নেই।", "This passkey isn't known here."),
  "it took too long, try it again": t("বেশি দেরি হয়েছে, আবার চেষ্টা করুন।", "It took too long, try it again."),
  "this passkey exists already": t("এই passkey আগে থেকেই আছে।", "This passkey exists already."),
  "not an IP address": t("এটা সঠিক IP নয়।", "This isn't an IP address."),
  "this isn't a name such as *.example.com": t("এটা সঠিক ডোমেইন নয়। যেমন *.mybank.example", "This isn't a domain. Such as *.mybank.example"),
  "this would be a whole top-level domain": t("পুরো .com বা .bd নয়, একটা ডোমেইন লিখুন। যেমন *.mybank.example", "Write a domain, not all of .com or .bd. Such as *.mybank.example"),
  "not found": t("ঠিকানাটা routedns-rs-এর, কিন্তু তাতে [panel] চালু নেই, বা ভার্সন পুরনো।", "This is routedns-rs, but its [panel] is off, or the version is too old."),
};
const translate = (text?: string) => text && (TEXTS[text] ?? text);

async function call<T>(method: string, path: string, body?: object, to?: To): Promise<T> {
  return read<T>(await request(path, { method, body, ...(to && { to }) }));
}

/** Changes something. */
export const send = call;

async function read<T>(response: Response): Promise<T> {
  if (!response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error(t("উত্তরটা routedns-rs-এর নয়। ঠিকানাটা মিলিয়ে দেখুন।", "This isn't an answer of routedns-rs. Check the address."));
  }
  return (await response.json()) as T;
}

/** Fails soon if the server is off, before something is sent to it that takes a while. */
export async function reach(to: Server) {
  const response = await request("login", { to: { url: to.url, token: null }, signal: AbortSignal.timeout(PATIENCE) });
  // An answer that nobody reads keeps its connection busy.
  await response.text();
}

/** Like `get`, but doesn't wait for long. */
export const getSoon = <T>(path: string, signal: AbortSignal, to: Server) => get<T>(path, AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]), to);

export const get = async <T>(path: string, signal?: AbortSignal, to?: To) => read<T>(await request(path, { signal, ...(to && { to }) }));

export function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : String(problem);
}

/** For where the name of the server is next to it */
export const brief = (problem: unknown) => (problem instanceof Silent ? t("সাড়া দিচ্ছে না", "no answer") : message(problem));

/** The server says something every 15 seconds. */
const SILENCE = 40_000;
const RETRY = 3_000;

/**
 * Server-sent events. `EventSource` can't send the session. Connects again until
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
      const response = await request(path, { signal: attempt.signal });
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
      const text = t("সংযোগ কেটে গেছে। আবার চেষ্টা হচ্ছে…", "The connection was lost. Trying again…");
      if (!signal.aborted) on.interrupted(isOpen ? new Error(text) : error);
    } finally {
      window.clearTimeout(timer);
      stop();
      signal.removeEventListener("abort", stop);
    }
    if (!signal.aborted) await new Promise((resolve) => window.setTimeout(resolve, RETRY));
  }
}
