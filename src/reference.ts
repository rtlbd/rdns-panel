// What the API of routedns-rs can do. The same as its README, "Admin API".

import { t } from "./lang";

export interface Request {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** After "/api/v1/". Parts such as ":ip" are filled in. */
  path: string;
  does: string;
  query?: Record<string, string>;
  /** An example */
  body?: object;
  /** Doesn't end, so it can't be tried here. */
  isEndless?: boolean;
}

/** Examples for the parts of a path */
export const PARTS: Record<string, string> = {
  code: "hx359r",
  ip: "198.51.100.7",
  id: "1",
  name: "*.mybank.example",
  resolver: "proxy-server",
};

const get = (path: string, does: string, query?: Record<string, string>): Request => ({ method: "GET", path, does, ...(query && { query }) });
const ask = (method: Request["method"], path: string, does: string, body?: object): Request => ({ method, path, does, ...(body && { body }) });

export const API: [string, Request[]][] = [
  [t("সার্ভার", "Server"), [
    get("status", t("ভার্সন, listener, সংযোগ, tenant আর ban কয়টা, সার্টিফিকেটের মেয়াদ", "Version, listeners, connections, number of tenants and bans, days until certificates expire")),
    get("system", t("CPU, RAM, disk, network, এখন আর আগের", "Processor, memory, disk and network, now and over time"), { hours: "24" }),
    get("upstreams", t("প্রতিটা upstream সার্ভারের উত্তর আর ব্যর্থতা", "Answers and errors of each upstream server")),
    get("metrics", t("সব metric, Prometheus ছাড়া JSON-এ", "All metrics as JSON")),
    get("alerts", t("এখনকার আর আগের সমস্যা", "Problems now and before")),
    ask("POST", "alerts/test", t("Telegram-এ একটা টেস্ট মেসেজ পাঠায়", "Sends a test message to Telegram")),
  ]],
  [t("Query", "Queries"), [
    get("stats", t("সময় ধরে হিসাব, আর সবচেয়ে বেশি আসা নাম, client, tenant", "Numbers over time, and the most frequent names, clients and tenants"), { hours: "24", top: "10" }),
    get("queries", t("শেষ query-গুলো, নতুনটা আগে। এর `next` পরের পাতার `before`", "The last queries, the latest first. `next` is `before` of the next page"), { name: "", client: "", tenant: "", type: "", status: "", limit: "20", before: "" }),
    { ...get("queries/live", t("নতুন query আসামাত্র, server-sent events দিয়ে", "New queries as they come, as server-sent events")), isEndless: true },
  ]],
  [t("Tenant", "Tenants"), [
    get("tenants", t("সব tenant: অবস্থা, সংযোগ, ডিভাইস", "All tenants with status, connections and devices")),
    get("tenants/:code", t("একজনের সব সংযোগ আর ডিভাইসের IP", "One, with the address of each connection and device")),
    get("tenants/:code/diagnose", t("একজনের কেন চলছে না", "Why it doesn't work for a customer"), { ip: "" }),
    ask("POST", "tenants/:code/suspend", t("Suspend করে, খোলা সংযোগও কাটে", "Suspends it, and closes its connections")),
    ask("POST", "tenants/:code/unsuspend", t("আবার চালু করে", "Lets it in again")),
    ask("DELETE", "tenants/:code/devices", t("সব ডিভাইসের জায়গা খালি করে", "Frees the places of all its devices")),
    ask("DELETE", "tenants/:code/devices/:id", t("একটা ডিভাইসের জায়গা খালি করে", "Frees the place of one device")),
    ask("POST", "tenants/refresh", t("কাস্টমারের তালিকা এখনই আবার আনে", "Loads the list of customers again now")),
  ]],
  [t("IP ban", "IP bans"), [
    get("bans", t("Ban হওয়া সব IP", "Banned addresses")),
    ask("PUT", "bans/:ip", t("Ban করে। `seconds` না দিলে স্থায়ী", "Bans an address, forever without `seconds`"), { reason: "abuse", seconds: 3600 }),
    ask("DELETE", "bans/:ip", t("Ban তুলে নেয়", "Ends a ban")),
  ]],
  [t("BD ডোমেইন", "BD domains"), [
    get("bd", t("কোন কোন route আছে", "The routes that there are")),
    get("bd/names", t("হাতে যোগ করা নাম", "Names added by hand")),
    ask("POST", "bd/names", t("নাম যোগ করে বা বদলায়। `route` না দিলে প্রথমটা", "Adds or changes a name. Without `route`, it is the first one"), { name: "*.mybank.example", note: "" }),
    ask("DELETE", "bd/names/:name", t("নাম মোছে", "Removes a name")),
    get("bd/lists", t("নামের list-গুলো", "The lists of names")),
    ask("POST", "bd/lists", t("Web থেকে list যোগ করে", "Adds a list from the web"), { source: "https://lists.example.com/bd.txt", name: "bd" }),
    ask("PATCH", "bd/lists/:id", t("চালু বা বন্ধ, নাম বা route বদলায়", "Changes whether it is on, its name or its route"), { enabled: false }),
    ask("POST", "bd/lists/:id/refresh", t("List এখনই আবার আনে", "Loads the list again now")),
    ask("DELETE", "bd/lists/:id", t("List মোছে", "Removes the list")),
  ]],
  [t("ডোমেইনের পথ", "Domain routes"), [
    get("site-routes", t("কোন ডোমেইন কোন সার্ভার দিয়ে যায়, কোনটা চলছে", "Which domain goes through which servers, and which of them work")),
    ask("POST", "site-routes", t("পথ দেয় বা বদলায়। যেটা আগে, সেটাই আগে চেষ্টা হয়", "Adds or changes a route. The first server that works is used"), { name: "*.mybank.example", servers: ["192.0.2.1:443", "direct"], note: "" }),
    ask("POST", "site-routes/check", t("সব সার্ভার এখনই দেখে", "Checks all servers now")),
    ask("DELETE", "site-routes/:name", t("পথ মোছে, আবার কনফিগের route চলে", "Removes it, so the routes of the configuration count again")),
  ]],
  [t("Proxy-র pass", "Passes of the proxy"), [
    get("passes", t("Mode, কার pass আছে, কে আটকেছে", "The mode, who has a pass, and who was turned away")),
    ask("PATCH", "passes", t("Mode বদলায়: `off`, `log` বা `enforce`", "Changes the mode: `off`, `log` or `enforce`"), { mode: "log" }),
    ask("PUT", "passes/:ip", t("একটা IP-কে কিছুক্ষণ ঢুকতে দেয়, সর্বোচ্চ 30 দিন", "Lets an address in for a while, at most 30 days"), { note: "monitor", seconds: 86400 }),
    ask("DELETE", "passes/:ip", t("হাতে দেওয়া pass আগেই শেষ করে", "Ends a pass that was given by hand")),
  ]],
  [t("Blocklist", "Blocklists"), [
    get("lists", t("সব blocklist আর allowlist", "All blocklists and allowlists")),
    ask("POST", "lists", t("List যোগ করে। `kind`: `block` বা `allow`", "Adds a list. `kind` is `block` or `allow`"), { kind: "block", source: "https://lists.example.com/ads.txt", name: "Ads", format: "adblock" }),
    ask("PATCH", "lists/:id", t("চালু বা বন্ধ, বা নাম বদলায়", "Changes whether it is on, or its name"), { enabled: false }),
    ask("POST", "lists/:id/refresh", t("List এখনই আবার আনে", "Loads the list again now")),
    ask("DELETE", "lists/:id", t("List মোছে", "Removes the list")),
    get("names", t("হাতে block বা allow করা নাম", "Names blocked or allowed by hand")),
    ask("POST", "names", t("নাম block বা allow করে", "Blocks or allows a name"), { name: "*.ads.example", kind: "block", note: "" }),
    ask("DELETE", "names/:name", t("নাম মোছে", "Removes a name")),
    get("check", t("একটা নাম চলে না বন্ধ, আর কেন", "Whether a name works, and why"), { name: "www.mybank.example" }),
  ]],
  [t("অন্য সার্ভার", "Other servers"), [
    get("links", t("DNS আর proxy সার্ভারের সংযোগের অবস্থা", "The links between the DNS and the proxy server")),
    ask("PATCH", "links/:resolver", t("Encryption চালু বা বন্ধ করে", "Turns encryption on or off"), { encrypted: true }),
  ]],
];

/** What isn't filled in is missing. */
export const fill = (path: string, values: Record<string, string>) =>
  path.replace(/:(\w+)/g, (_, part: string) => encodeURIComponent((values[part] ?? "").trim()));

export function withQuery(path: string, query: Record<string, string>): string {
  const given = Object.entries(query).filter(([, value]) => value.trim() !== "");
  return given.length > 0 ? `${path}?${new URLSearchParams(given.map(([key, value]) => [key, value.trim()]))}` : path;
}

const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/** For a shell. The key stays in a variable, so that it isn't copied around. */
export function curl(url: string, { method, isEndless }: Request, path: string, body: string): string {
  const lines = [
    `curl ${isEndless ? "-N " : "-sS "}${method === "GET" ? "" : `-X ${method} `}${quoted(`${url}/api/v1/${path}`)}`,
    '-H "X-API-Key: $ADMIN_KEY"',
    ...(body ? [`-d ${quoted(body)}`] : []),
  ];
  return lines.join(" \\\n  ");
}
