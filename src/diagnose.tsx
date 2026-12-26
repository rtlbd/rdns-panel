// Why something doesn't work for a tenant, step by step from the subscription to the proxy.

import { useState, type FormEvent } from "react";
import { useData, type Ban, type Diagnosis, type ServerStatus, type Tenant } from "./api";
import { unban } from "./bans";
import { everywhere } from "./both";
import { ago, count, date } from "./format";
import { Icon } from "./icons";
import { Problem, TENANT, useWork } from "./parts";
import { GiveSheet } from "./proxy";
import { send } from "./server";

interface Step {
  title: string;
  /** `null` if it wasn't looked at, since something before it is wrong */
  isGood: boolean | null;
  /** In a few words */
  wrong?: string;
  note: string;
  /** What helps */
  action?: { text: string; href?: string; run?: () => void };
}

export function Diagnose({ search }: { search: string }) {
  const asked = new URLSearchParams(search);
  const [code, ip] = [asked.get("code") ?? "", asked.get("ip") ?? ""];
  const { data, error, isStale, reload } = useData<Diagnosis>(code ? `tenants/${encodeURIComponent(code)}/diagnose${ip && `?ip=${encodeURIComponent(ip)}`}` : null, 15);
  const { data: server } = useData<ServerStatus>("status", 300);
  // A server that only has the proxy knows nothing about devices.
  const hasDns = !server || server.listeners.some(({ protocol }) => ["dot", "doh", "doq"].includes(protocol));
  const { data: tenants } = useData<{ tenants: Tenant[] }>("tenants", 300);
  const [giving, setGiving] = useState<string | null>(null);
  const work = useWork();
  const look = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams({ code: String(form.get("code")).trim().toLowerCase() });
    const address = String(form.get("ip")).trim();
    if (address) next.set("ip", address);
    window.location.replace(`#/diagnose?${next}`);
    reload();
  };
  const actions = {
    unban: (ip: string) => void work.run(async () => {
      const { bans } = await send<{ bans: Ban[] }>("GET", "bans");
      const ban = bans.find((one) => one.ip === ip);
      if (ban) await unban(ban, reload);
      reload();
    }),
    unsuspend: () => void work.run(async () => {
      await everywhere({ text: `${code} আবার চালু`, work: (to) => send("POST", `tenants/${code}/unsuspend`, undefined, to), onChange: reload });
    }),
    give: (ip: string) => setGiving(ip),
  };
  const isShown = code && data && !isStale && !error;
  const steps = isShown ? explain(data, ip, hasDns, actions) : [];
  const wrong = steps.find((step) => step.isGood === false);
  return (
    <>
      <div className="top"><h1>কেন চলছে না</h1></div>
      <form key={search} className="asking" onSubmit={look}>
        <label>
          Tenant code
          <input className="f" name="code" list="codes" defaultValue={code} required pattern="[A-Za-z0-9\-]+" title="যেমন hx359r" placeholder="hx359r" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </label>
        <label>
          <span>কাস্টমারের IP <small className="soft">(জানা থাকলে)</small></span>
          <input className="f" name="ip" defaultValue={ip} pattern="[0-9a-fA-F:.]+" title="যেমন 198.51.100.7" placeholder="198.51.100.7" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </label>
        <button className="btn go">দেখুন</button>
        <datalist id="codes">{tenants?.tenants.map(({ code }) => <option key={code} value={code} />)}</datalist>
      </form>
      <Problem error={(code ? error : null) ?? work.error} />
      {isShown && (
        <div role="status">
          <div className={wrong ? "verdict no" : "verdict yes"}>
            <b>{wrong ? wrong.wrong : "এই সার্ভারে কোনো সমস্যা নেই"}</b>
            <span className="soft">
              {data.status === "unknown" ? data.code : <a href={`#/tenants?code=${encodeURIComponent(data.code)}`}>{data.code}</a>}
              {ip && `, ${ip}`}
            </span>
          </div>
          <ol className="panel steps">
            {steps.map((step) => (
              <li key={step.title} className={step.isGood === null ? "skipped" : step.isGood ? "good" : "wrong"}>
                <Icon name={step.isGood === null ? "pause" : step.isGood ? "yes" : "close"} />
                <span className="text"><b>{step.title}</b><small>{step.note}</small></span>
                {step.action && (step.action.href
                  ? <a className="btn" href={step.action.href}>{step.action.text}</a>
                  : <button className="btn" disabled={work.isBusy} onClick={step.action.run}>{step.action.text}</button>)}
              </li>
            ))}
          </ol>
          {data.status !== "unknown" && data.passes === null && <p className="note">Proxy অন্য সার্ভারে থাকলে সেখানেও দেখুন।</p>}
          {data.status !== "unknown" && !hasDns && <p className="note">ডিভাইস আর DNS-এর অবস্থা DNS সার্ভারে দেখুন।</p>}
        </div>
      )}
      {giving && <GiveSheet ip={giving} onClose={() => setGiving(null)} onDone={() => (setGiving(null), reload())} />}
    </>
  );
}

interface Actions {
  unban: (ip: string) => void;
  unsuspend: () => void;
  give: (ip: string) => void;
}

/** The server only looks at the last two steps if nothing before them is wrong. */
export function explain(data: Diagnosis, ip: string, hasDns: boolean, actions: Actions): Step[] {
  const { status, expires_at, last_seen, last_refused, passes } = data;
  const has = (...ids: string[]) => data.problems.find(({ id }) => ids.includes(id));
  const page = `#/tenants?code=${encodeURIComponent(data.code)}`;
  if (status === "unknown") return [{ title: "সাবস্ক্রিপশন", isGood: false, wrong: "এমন tenant নেই", note: `${data.code} তালিকায় নেই` }];
  const until = expires_at && date(expires_at);
  const wrong = (title: string, wrong: string, note: string, action?: Step["action"]): Step => ({ title, isGood: false, wrong, note, action });
  const first = "উপরেরটা ঠিক হলে দেখা যাবে";
  const steps: Step[] = [];

  const [paid, looked, connected, proxy] = ["সাবস্ক্রিপশন", "IP ban", "DNS", "Proxy"];
  if (status === "suspended") steps.push(wrong(paid, "Suspend করা আছে", until ? `মেয়াদ ${until} পর্যন্ত` : "হাতে বন্ধ করা", { text: "আবার চালু", run: actions.unsuspend }));
  else if (has("no-date")) steps.push(wrong(paid, "মেয়াদের তারিখ নেই", "Database-এ চালু, কিন্তু কবে পর্যন্ত তা লেখা নেই"));
  else if (has("switched-off")) steps.push(wrong(paid, "Database-এ বন্ধ করা", "সেখানে is_active চালু করতে হবে"));
  else if (status === "inactive") steps.push(wrong(paid, "মেয়াদ শেষ", until ? `${until} পর্যন্ত ছিল` : "তারিখ জানা নেই"));
  else steps.push({ title: paid, isGood: true, note: until ? `${until} পর্যন্ত` : TENANT[status] });

  const banned = has("banned")?.text.split(" ", 1)[0];
  steps.push(banned
    ? wrong(looked, "IP ban করা আছে", banned, { text: "Unban", run: () => actions.unban(banned) })
    : ip || last_seen || last_refused || passes?.length
      ? { title: looked, isGood: true, note: ip ? `${ip} ban নেই` : "তার শেষ IP ban নেই" }
      : { title: looked, isGood: null, note: "তার কোনো IP জানা নেই" });

  const from = last_refused ? `${last_refused.ip} আটকেছে, ${ago(last_refused.at)}` : "";
  const see = { text: "দেখুন", href: page };
  if (hasDns) steps.push(has("devices") ? wrong("ডিভাইস", "ডিভাইসের সব জায়গা ভরা", from, see)
    : has("connections") ? wrong("ডিভাইস", "সংযোগ অনেক বেশি", from, see)
      : { title: "ডিভাইস", isGood: true, note: "1 ঘণ্টায় কোনো ডিভাইস আটকায়নি" });

  const isStopped = steps.some((step) => step.isGood === false);
  if (has("not-seen")) steps.push(wrong(connected, "কোনো ডিভাইস যুক্ত হয়নি", "ফোনে Private DNS ঠিক লেখা আছে কি না দেখুন"));
  else if (last_seen) steps.push({ title: connected, isGood: true, note: `শেষ যুক্ত ${ago(last_seen.at)}, ${last_seen.ip}, ${last_seen.listener}` });
  else if (isStopped && hasDns) steps.push({ title: connected, isGood: null, note: first });

  if (!passes) return steps;
  const none = has("no-pass");
  if (none?.text.includes("another customer")) steps.push(wrong(proxy, "Pass অন্য কাস্টমারের", `${ip} থেকে যে যুক্ত, তার মেয়াদ নেই`, { text: "Pass দিন", run: () => actions.give(ip) }));
  else if (none && ip) steps.push(wrong(proxy, "এই IP-র pass নেই", `${ip} এখনো কোনো BD সাইটের নাম চায়নি`, { text: "Pass দিন", run: () => actions.give(ip) }));
  else if (none) steps.push(wrong(proxy, "কোনো IP-র pass নেই", "কোনো ডিভাইস এখনো BD সাইটের নাম চায়নি"));
  else if (isStopped || has("not-seen")) steps.push({ title: proxy, isGood: null, note: first });
  else steps.push({ title: proxy, isGood: true, note: ip ? `${ip} ঢুকতে পারে` : `${count(passes.length)}টা IP-র pass আছে` });
  return steps;
}
