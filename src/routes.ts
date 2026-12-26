// The servers through which the SNI proxy sends a name.

import { isAddress } from "./format";
import { t } from "./lang";

export interface RouteServer {
  /** Such as "192.0.2.1:443", "socks5://***@192.0.2.2:1080" or "direct" */
  server: string;
  /** `null` if nobody knows, as for the site itself */
  up: boolean | null;
  /** New connections use it. */
  current: boolean;
  checked_at: string | null;
  ms: number | null;
  error: string | null;
}
export interface Route {
  /** Such as "*.example.com", which is also for the name itself */
  name: string;
  /** The first one that works is used. */
  servers: RouteServer[];
  note: string;
  since: string | null;
  /** Otherwise the route has no effect. */
  listed: boolean;
}

export const DIRECT = "direct";
export const MOST_SERVERS = 10;

export type Kind = "plain" | "socks" | "http" | "site";
export const KIND: Record<Kind, string> = { plain: "SNI proxy", socks: "SOCKS5", http: "HTTP proxy", site: t("সাইটের নিজের ঠিকানা", "The site itself") };
const START = { plain: "", socks: "socks5://", http: "http://" };

/** What a server is, and whether it has a login. That itself is never known here. */
export function partsOf(server: string): { kind: Kind; address: string; hasLogin: boolean } {
  if (server === DIRECT) return { kind: "site", address: t("সরাসরি", "Direct"), hasLogin: false };
  const kind = server.startsWith(START.socks) ? "socks" : server.startsWith(START.http) ? "http" : "plain";
  const rest = server.slice(START[kind].length);
  const at = rest.lastIndexOf("@");
  return { kind, address: rest.slice(at + 1), hasLogin: at >= 0 };
}

/** Such as "192.0.2.1:443". Fails with what is wrong. */
export function writeServer(kind: Exclude<Kind, "site">, address: string, user: string, password: string): string {
  const pasted = partsOf(address.trim().replace(/\/$/, ""));
  // With everything in one line, it says itself what it is.
  if (pasted.kind === "socks" || pasted.kind === "http") {
    const login = address.trim().slice(START[pasted.kind].length).replace(/\/$/, "").slice(0, -pasted.address.length - 1);
    return `${START[pasted.kind]}${pasted.hasLogin ? `${login}@` : ""}${check(pasted.kind, pasted.address)}`;
  }
  const isSafe = kind !== "plain" && (user !== "" || password !== "");
  if (isSafe && (user === "" || password === "")) throw new Error(t("লগিন থাকলে ইউজার আর পাসওয়ার্ড দুটোই লিখুন।", "With a login, write both the user and the password."));
  if (user.includes(":")) throw new Error(t("ইউজারের নামে : থাকতে পারে না।", "The name of the user can't have a colon."));
  return `${START[kind]}${isSafe ? `${user}:${password}@` : ""}${check(kind, address.trim())}`;
}

function check(kind: Kind, address: string): string {
  const [, ip = "", port] = /^\[(.+)\](?::(\d+))?$/.exec(address) ?? /^([^:]+)(?::(\d+))?$/.exec(address) ?? [null, address];
  if (!isAddress(ip)) throw new Error(t("সার্ভারের IP লিখুন, নাম নয়। যেমন 192.0.2.1:443", "Write the IP of the server, not a name. Such as 192.0.2.1:443"));
  if (port === undefined && kind !== "plain") throw new Error(t("IP-র পরে port-ও লিখুন। যেমন 192.0.2.1:1080", "Write the port after the IP. Such as 192.0.2.1:1080"));
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) throw new Error(t("Port 1 থেকে 65535-এর মধ্যে হয়।", "A port is between 1 and 65535."));
  return address;
}

export type State = "ok" | "backup" | "down" | "waiting" | "unused";
export const STATE: Record<State, string> = {
  ok: t("চলছে", "Works"),
  backup: t("ব্যাকআপে", "On backup"),
  down: t("কোনোটা চলছে না", "None works"),
  waiting: t("দেখা হচ্ছে", "Checking"),
  unused: t("কাজে লাগছে না", "No effect"),
};

export const currentOf = ({ servers }: Route) => servers.find(({ current }) => current);

export function stateOf(route: Route): State {
  if (!route.listed) return "unused";
  const now = currentOf(route);
  if (!now) return "down";
  if (now.up === null && now.server !== DIRECT) return "waiting";
  return now === route.servers[0] ? "ok" : "backup";
}

export const deadOf = ({ servers }: Route) => servers.filter(({ up }) => up === false).length;
/** Somebody should have a look, although it may still work. */
export const isWrong = (route: Route) => !["ok", "waiting"].includes(stateOf(route)) || deadOf(route) > 0;

/** Why a server doesn't work, which its system says in English */
export function whyDown(error: string | null): string {
  if (!error) return t("সাড়া নেই", "No answer");
  if (/timed out/i.test(error)) return t("সাড়া নেই", "No answer");
  if (/refused/i.test(error)) return t("port বন্ধ", "Port is closed");
  if (/unreachable|no route/i.test(error)) return t("সেখানে যাওয়ার পথ নেই", "Can't be reached");
  if (/user name and password/.test(error)) return t("ইউজার বা পাসওয়ার্ড মানছে না", "Refuses the login");
  return error;
}

const hasHidden = (server: string) => partsOf(server).hasLogin;
/** Whether the server still knows the logins of `before` when it has `after`, so that `before` can come back. */
export const canUndo = (before: Route, after: string[], others: Route[]) =>
  before.servers.every(({ server }) => !hasHidden(server) || after.includes(server) || others.some((route) => route.name !== before.name && route.servers.some((one) => one.server === server)));
