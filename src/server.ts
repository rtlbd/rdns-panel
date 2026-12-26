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
  // Without a reason, the session still works. The server ends it by itself if
  // this gets lost.
  if (!why && server) call("DELETE", "account/session").catch(() => {});
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    // Then it wasn't stored either.
  }
  change(null, why);
}

/** Whether there is a routedns-rs with a panel, and if someone can sign in yet. */
export async function find(address: string): Promise<{ url: string; hasAccount: boolean }> {
  const url = parseAddress(address);
  const answer = await call<{ has_account: boolean }>("GET", "login", undefined, { url, token: null });
  return { url, hasAccount: answer.has_account };
}

/** What to do before someone is signed in, with a path that begins with `login`. */
export const ask = <T>(url: string, path: string, body: object) => call<T>("POST", path, body, { url, token: null });

/** `path` says how, and `body` has what it needs. */
export async function signIn(url: string, path: string, body: object, isKept: boolean) {
  const { token } = await ask<{ token: string }>(url, path, body);
  const to = { url, token };
  try {
    localStorage.setItem("last-url", url);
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
  if (!url?.hostname) throw new Error("ঠিকানাটা ঠিক নয়। এভাবে লিখুন: https://dns-api.example.com");
  if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    // The browser refuses it as well, but doesn't say why.
    throw new Error("ঠিকানা https:// দিয়ে শুরু হতে হবে, নইলে পাসওয়ার্ড অন্য কেউ দেখে ফেলতে পারে।");
  }
  return (url.origin + url.pathname).replace(/\/+$/, "");
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
}

type To = { url: string; token: string | null };

async function request(
  path: string,
  { method = "GET", body, signal, to = server }: { method?: string; body?: object | undefined; signal?: AbortSignal | undefined; to?: To | null } = {},
): Promise<Response> {
  if (!to) throw new Error("আগে ঢুকতে হবে।");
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
    if (signal?.aborted) throw error;
    throw new Error(
      `${to.url} থেকে উত্তর আসেনি। দেখুন সার্ভার চালু আছে কি না, আর তার [panel]-এর origins-এ ${window.location.origin} আছে কি না।`,
    );
  });
  if (response.ok) return response;
  const text = ((await response.json().catch(() => null)) as { error?: string } | null)?.error;
  if (response.status === 401 && to.token) {
    const why = "সময় শেষ, তাই আবার ঢুকতে হবে।";
    if (to === server) signOut(why);
    throw new Error(why);
  }
  throw new ApiError(translate(text) ?? `সার্ভার ${response.status} উত্তর দিয়েছে।`, response.status, text ?? "");
}

/** What people see often. The rest is for those who read the documentation. */
const TEXTS: Record<string, string> = {
  "the name or the password is wrong": "নাম বা পাসওয়ার্ড ভুল।",
  "the password is wrong": "পাসওয়ার্ড ভুল।",
  "the code is wrong": "কোডটা ভুল। একবার ব্যবহার করা কোড আবার চলে না, নতুনটা দিন।",
  "the setup code is wrong or too old": "Setup code ভুল, বা তার সময় শেষ।",
  "too many wrong attempts, wait 15 minutes": "অনেকবার ভুল হয়েছে। 15 মিনিট পর আবার চেষ্টা করুন।",
  "the password must have 12 to 200 characters": "পাসওয়ার্ড অন্তত 12 অক্ষরের হতে হবে।",
  "this passkey isn't known here": "এই passkey এখানে যোগ করা নেই।",
  "it took too long, try it again": "বেশি দেরি হয়েছে, আবার চেষ্টা করুন।",
  "this passkey exists already": "এই passkey আগে থেকেই আছে।",
  "not an IP address": "এটা সঠিক IP নয়।",
  "not found": "ঠিকানাটা routedns-rs-এর, কিন্তু তাতে [panel] চালু নেই, বা ভার্সন পুরনো।",
};
const translate = (text?: string) => text && (TEXTS[text] ?? text);

async function call<T>(method: string, path: string, body?: object, to?: To): Promise<T> {
  return read<T>(await request(path, { method, body, ...(to && { to }) }));
}

/** Changes something. */
export const send = call;

async function read<T>(response: Response): Promise<T> {
  if (!response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("উত্তরটা routedns-rs-এর নয়। ঠিকানাটা মিলিয়ে দেখুন।");
  }
  return (await response.json()) as T;
}

export const get = async <T>(path: string, signal?: AbortSignal) => read<T>(await request(path, { signal }));

export function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : String(problem);
}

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
      const text = "সংযোগ কেটে গেছে। আবার চেষ্টা হচ্ছে…";
      if (!signal.aborted) on.interrupted(isOpen ? new Error(text) : error);
    } finally {
      window.clearTimeout(timer);
      stop();
      signal.removeEventListener("abort", stop);
    }
    if (!signal.aborted) await new Promise((resolve) => window.setTimeout(resolve, RETRY));
  }
}
