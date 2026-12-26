// Why something doesn't work for a tenant, step by step from the subscription to the proxy.

import { useState, type FormEvent } from "react";
import { useData, type Ban, type Diagnosis, type ServerStatus, type Tenant } from "./api";
import { unban } from "./bans";
import { everywhere } from "./both";
import { ago, count, date, plural } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
import { Problem, TENANT, useWork } from "./parts";
import { GiveSheet } from "./proxy";
import { send } from "./server";
import { replace } from "./way";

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
    replace(`#/diagnose?${next}`);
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
      await everywhere({ text: t(`${code} আবার চালু`, `${code} is active again`), work: (to) => send("POST", `tenants/${code}/unsuspend`, undefined, to), onChange: reload });
    }),
    give: (ip: string) => setGiving(ip),
  };
  const isShown = code && data && !isStale && !error;
  const steps = isShown ? explain(data, ip, hasDns, actions) : [];
  const wrong = steps.find((step) => step.isGood === false);
  return (
    <>
      <div className="top"><h1>{t("কেন চলছে না", "Why it doesn't work")}</h1></div>
      <form key={search} className="asking" onSubmit={look}>
        <label>
          Tenant code
          <input className="f" name="code" list="codes" defaultValue={code} required pattern="[A-Za-z0-9\-]+" title={t("যেমন hx359r", "Such as hx359r")} placeholder="hx359r" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </label>
        <label>
          <span>{t(<>কাস্টমারের IP <small className="soft">(জানা থাকলে)</small></>, <>The customer's IP <small className="soft">(if you know it)</small></>)}</span>
          <input className="f" name="ip" defaultValue={ip} pattern="[0-9a-fA-F:.]+" title={t("যেমন 198.51.100.7", "Such as 198.51.100.7")} placeholder="198.51.100.7" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </label>
        <button className="btn go">{t("দেখুন", "Look")}</button>
        <datalist id="codes">{tenants?.tenants.map(({ code }) => <option key={code} value={code} />)}</datalist>
      </form>
      <Problem error={(code ? error : null) ?? work.error} />
      {isShown && (
        <div role="status">
          <div className={wrong ? "verdict no" : "verdict yes"}>
            <b>{wrong ? wrong.wrong : t("এই সার্ভারে কোনো সমস্যা নেই", "No problem on this server")}</b>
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
          {data.status !== "unknown" && data.passes === null && <p className="note">{t("Proxy অন্য সার্ভারে থাকলে সেখানেও দেখুন।", "If the proxy is on another server, look there as well.")}</p>}
          {data.status !== "unknown" && !hasDns && <p className="note">{t("ডিভাইস আর DNS-এর অবস্থা DNS সার্ভারে দেখুন।", "See the DNS server for the devices and DNS.")}</p>}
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
  if (status === "unknown") return [{ title: t("সাবস্ক্রিপশন", "Subscription"), isGood: false, wrong: t("এমন tenant নেই", "No such tenant"), note: t(`${data.code} তালিকায় নেই`, `${data.code} isn't on the list`) }];
  const until = expires_at && date(expires_at);
  const wrong = (title: string, wrong: string, note: string, action?: Step["action"]): Step => ({ title, isGood: false, wrong, note, action });
  const first = t("উপরেরটা ঠিক হলে দেখা যাবে", "Shown once the one above is fixed");
  const steps: Step[] = [];

  const [paid, looked, connected, proxy] = [t("সাবস্ক্রিপশন", "Subscription"), "IP ban", "DNS", "Proxy"];
  if (status === "suspended") steps.push(wrong(paid, t("Suspend করা আছে", "Suspended"), until ? t(`মেয়াদ ${until} পর্যন্ত`, `Paid until ${until}`) : t("হাতে বন্ধ করা", "Suspended by hand"), { text: t("আবার চালু", "Unsuspend"), run: actions.unsuspend }));
  else if (has("no-date")) steps.push(wrong(paid, t("মেয়াদের তারিখ নেই", "No end date"), t("Database-এ চালু, কিন্তু কবে পর্যন্ত তা লেখা নেই", "Active in the database, but without a date until when")));
  else if (has("switched-off")) steps.push(wrong(paid, t("Database-এ বন্ধ করা", "Switched off in the database"), t("সেখানে is_active চালু করতে হবে", "is_active has to be turned on there")));
  else if (status === "inactive") steps.push(wrong(paid, t("মেয়াদ শেষ", "Expired"), until ? t(`${until} পর্যন্ত ছিল`, `It was until ${until}`) : t("তারিখ জানা নেই", "The date is unknown")));
  else steps.push({ title: paid, isGood: true, note: until ? t(`${until} পর্যন্ত`, `Until ${until}`) : TENANT[status] });

  const banned = has("banned")?.text.split(" ", 1)[0];
  steps.push(banned
    ? wrong(looked, t("IP ban করা আছে", "The IP is banned"), banned, { text: "Unban", run: () => actions.unban(banned) })
    : ip || last_seen || last_refused || passes?.length
      ? { title: looked, isGood: true, note: ip ? t(`${ip} ban নেই`, `${ip} isn't banned`) : t("তার শেষ IP ban নেই", "The last IP isn't banned") }
      : { title: looked, isGood: null, note: t("তার কোনো IP জানা নেই", "No IP is known") });

  const from = last_refused ? t(`${last_refused.ip} আটকেছে, ${ago(last_refused.at)}`, `${last_refused.ip} was turned away ${ago(last_refused.at)}`) : "";
  const see = { text: t("দেখুন", "Look"), href: page };
  if (hasDns) steps.push(has("devices") ? wrong(t("ডিভাইস", "Devices"), t("ডিভাইসের সব জায়গা ভরা", "All places for devices are taken"), from, see)
    : has("connections") ? wrong(t("ডিভাইস", "Devices"), t("সংযোগ অনেক বেশি", "Too many connections"), from, see)
      : { title: t("ডিভাইস", "Devices"), isGood: true, note: t("1 ঘণ্টায় কোনো ডিভাইস আটকায়নি", "No device was turned away in the last hour") });

  const isStopped = steps.some((step) => step.isGood === false);
  if (has("not-seen")) steps.push(wrong(connected, t("কোনো ডিভাইস যুক্ত হয়নি", "No device has connected"), t("ফোনে Private DNS ঠিক লেখা আছে কি না দেখুন", "Check whether Private DNS is right on the phone")));
  else if (last_seen) steps.push({ title: connected, isGood: true, note: t(`শেষ যুক্ত ${ago(last_seen.at)}, ${last_seen.ip}, ${last_seen.listener}`, `Last connected ${ago(last_seen.at)}, ${last_seen.ip}, ${last_seen.listener}`) });
  else if (isStopped && hasDns) steps.push({ title: connected, isGood: null, note: first });

  if (!passes) return steps;
  const none = has("no-pass");
  if (none?.text.includes("another customer")) steps.push(wrong(proxy, t("Pass অন্য কাস্টমারের", "The pass belongs to somebody else"), t(`${ip} থেকে যে যুক্ত, তার মেয়াদ নেই`, `Whoever is connected from ${ip} has no subscription`), { text: t("Pass দিন", "Give a pass"), run: () => actions.give(ip) }));
  else if (none && ip) steps.push(wrong(proxy, t("এই IP-র pass নেই", "This IP has no pass"), t(`${ip} এখনো কোনো BD সাইটের নাম চায়নি`, `${ip} hasn't asked for a BD domain yet`), { text: t("Pass দিন", "Give a pass"), run: () => actions.give(ip) }));
  else if (none) steps.push(wrong(proxy, t("কোনো IP-র pass নেই", "No IP has a pass"), t("কোনো ডিভাইস এখনো BD সাইটের নাম চায়নি", "No device has asked for a BD domain yet")));
  else if (isStopped || has("not-seen")) steps.push({ title: proxy, isGood: null, note: first });
  else steps.push({ title: proxy, isGood: true, note: ip ? t(`${ip} ঢুকতে পারে`, `${ip} may enter`) : t(`${count(passes.length)}টা IP-র pass আছে`, `${plural(passes.length, "IP has", "IPs have")} a pass`) });
  return steps;
}
