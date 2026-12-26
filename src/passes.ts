// Addresses that the proxy lets through without a subscription.

import type { Guest, Verdict } from "./api";
import { say } from "./parts";
import { send } from "./server";

export const VERDICT: Record<Verdict, string> = {
  ok: "ঢুকতে পারে",
  guest: "হাতে দেওয়া",
  inactive: "মেয়াদ শেষ",
  suspended: "Suspended",
  "no-pass": "Pass নেই",
};

/** Networks of IPv6 are shown like `2001:db8::/64`. */
const plain = (ip: string) => ip.replace(/\/\d+$/, "");

export const give = (ip: string, note: string, seconds: number) =>
  send<Guest>("PUT", `passes/${plain(ip)}`, { note, seconds });

export async function end({ ip, note, until }: Guest, reload: () => void) {
  await send("DELETE", `passes/${plain(ip)}`);
  const rest = Math.max(60, Math.round((Date.parse(until) - Date.now()) / 1000));
  say(`${ip}-এর pass শেষ`, () => give(ip, note, rest).then(reload));
  reload();
}
