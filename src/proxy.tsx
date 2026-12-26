// Who gets through the SNI proxy: those with a subscription, and others that were let in by hand.

import { useState } from "react";
import { useData, type Guest, type Mode, type Passes, type Refused } from "./api";
import { ago, count, duration, plural } from "./format";
import { Elsewhere } from "./both";
import { Icon } from "./icons";
import { t } from "./lang";
import { Choice, Problem, say, Sheet, Tabs, useWork } from "./parts";
import { end, give, VERDICT } from "./passes";
import { send } from "./server";
import { useKept } from "./way";

const MODES = [["off", t("বন্ধ", "Off")], ["log", t("শুধু দেখা", "Only watch")], ["enforce", t("আটকানো", "Enforce")]] as const;
const MEANS: Record<Mode, string> = {
  off: t("সবাই ঢুকতে পারে, কারও pass দেখা হয় না।", "Everybody may enter, and nobody's pass is checked."),
  log: t("সবাই ঢুকতে পারে। Pass ছাড়া কারা আসছে, তা শুধু লেখা থাকে।", "Everybody may enter. Those without a pass are only written down."),
  enforce: t("যাদের pass নেই, তারা ঢুকতে পারে না।", "Those without a pass can't enter."),
};
const LONG = [["3600", t("1 ঘণ্টা", "1 hour")], ["86400", t("24 ঘণ্টা", "24 hours")], ["604800", t("7 দিন", "7 days")], ["2592000", t("30 দিন", "30 days")]] as const;
/** Drawing thousands takes too long. */
const MOST = 200;

type Tab = "refused" | "passes" | "guests";

export function Proxy() {
  const { data, error, isMissing, reload } = useData<Passes>("passes", 10);
  const [tab, setTab] = useKept<Tab>("tab", "refused");
  const [text, setText] = useKept("text", "");
  const [giving, setGiving] = useState<string | null>(null);
  const [asking, setAsking] = useState<Mode | null>(null);
  const work = useWork();
  if (isMissing) return <><div className="top"><h1>Proxy</h1></div><p className="empty">{t("এই সার্ভারে SNI proxy-র [passes] নেই।", "This server has no [passes] for an SNI proxy.")}</p><Elsewhere path="passes" /></>;
  const wanted = text.trim().toLowerCase();
  const find = <T extends { ip: string }>(all: T[] | undefined, more: (one: T) => string | null) =>
    (all ?? []).filter((one) => `${one.ip} ${more(one) ?? ""}`.toLowerCase().includes(wanted));
  const refused = find(data?.refused, (one) => `${one.tenant ?? ""} ${one.site ?? ""}`);
  const passes = find(data?.passes, (one) => one.tenant);
  const guests = find(data?.guests, (one) => one.note);
  const shown = { refused, passes, guests }[tab];
  const set = async (mode: Mode) => {
    setAsking(null);
    const before = data!.mode;
    const change = (mode: Mode) => send("PATCH", "passes", { mode });
    if (!(await work.run(() => change(mode)))) return;
    say(MEANS[mode], () => change(before).then(reload));
    reload();
  };
  const isLog = data?.mode !== "enforce";
  return (
    <>
      <div className="top">
        <h1>Proxy</h1>
        <button className="btn go" onClick={() => setGiving("")}><Icon name="plus" />{t("Pass দিন", "Give a pass")}</button>
      </div>
      <Problem error={error ?? work.error} />
      {data && (
        <>
          <section className="mode">
            <Choice label={t("Pass না থাকলে", "Without a pass")} name="mode" options={MODES} value={data.mode} onChange={(mode) => (mode === "enforce" ? setAsking(mode) : void set(mode))} />
            <p className="soft">{MEANS[data.mode]}</p>
          </section>
          <div className="tools">
            <input className="f" type="search" placeholder={t("IP, tenant বা সাইট", "IP, tenant or site")} aria-label={t("খুঁজুন", "Search")} autoCapitalize="off" value={text} onChange={(event) => setText(event.target.value)} />
            <Tabs
              label={t("কোন IP", "Which IPs")}
              value={tab}
              options={[["refused", isLog ? t("Pass ছাড়া", "No pass") : t("আটকেছে", "Turned away")], ["passes", t("Pass আছে", "With a pass")], ["guests", t("হাতে দেওয়া", "By hand")]]}
              counts={{ refused: data.refused.length, passes: data.passes.length, guests: data.guests.length }}
              onChange={setTab}
            />
          </div>
          {shown.length === 0 && <p className="empty">{wanted ? t("এমন কিছু নেই।", "Nothing found.") : tab === "refused" ? (isLog ? t("Pass ছাড়া কেউ আসেনি।", "Nobody came without a pass.") : t("এখনো কেউ আটকায়নি।", "Nobody has been turned away yet.")) : tab === "passes" ? t("এখন কারও pass নেই।", "Nobody has a pass at the moment.") : t("হাতে কাউকে pass দেওয়া নেই।", "Nobody has been given a pass by hand.")}</p>}
          {shown.length > 0 && tab === "refused" && (
            <div className="panel table refused">
              <div className="head" aria-hidden="true"><span>IP</span><span>{t("কেন", "Why")}</span><span>{t("শেষ সাইট", "Last site")}</span><span>{t("কতবার", "How often")}</span><span>{t("শেষবার", "Last time")}</span><span /></div>
              <ul>{refused.slice(0, MOST).map((one) => <RefusedLine key={one.ip} one={one} onGive={() => setGiving(one.ip)} />)}</ul>
            </div>
          )}
          {shown.length > 0 && tab === "passes" && (
            <div className="panel table passes">
              <div className="head" aria-hidden="true"><span>IP</span><span>Tenant</span><span>{t("অবস্থা", "Status")}</span><span>{t("DNS-এ শেষ যুক্ত", "Last connected for DNS")}</span></div>
              <ul>
                {passes.slice(0, MOST).map((one) => (
                  <li key={`${one.ip} ${one.tenant}`} className="line">
                    <b className="name">{one.ip}</b>
                    <a className="who" href={`#/tenants?code=${encodeURIComponent(one.tenant)}`}>{one.tenant}</a>
                    <span className={`pill ${{ ok: "ok", guest: "ok", inactive: "inactive", suspended: "suspended", "no-pass": "" }[one.verdict]}`}>{VERDICT[one.verdict]}</span>
                    <span className="when">{one.connected ? t("এখন যুক্ত", "Connected now") : ago(one.seen_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shown.length > 0 && tab === "guests" && (
            <div className="panel table bans">
              <div className="head" aria-hidden="true"><span>IP</span><span>{t("কেন", "Why")}</span><span>{t("কত দিন", "Time left")}</span><span /></div>
              <ul>
                {guests.map((one) => (
                  <li key={one.ip} className="line">
                    <b className="name">{one.ip}</b>
                    <span className="why">{one.note}</span>
                    <span className="who">{t(<>{left(one)} বাকি</>, <>{left(one)} left</>)}</span>
                    <button className="btn" disabled={work.isBusy} aria-label={t(`${one.ip}-এর pass শেষ করুন`, `End the pass of ${one.ip}`)} onClick={() => void work.run(() => end(one, reload))}>{t("শেষ করুন", "End it")}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shown.length > MOST && <p className="note">{t(<>আরও {count(shown.length - MOST)}টা আছে, লিখে খুঁজুন</>, <>{count(shown.length - MOST)} more, type to find them</>)}</p>}
        </>
      )}
      {giving !== null && <GiveSheet ip={giving} onClose={() => setGiving(null)} onDone={() => (setGiving(null), reload())} />}
      {asking && data && (
        <Sheet title={t("Pass ছাড়া সবাইকে আটকাবেন?", "Turn away everybody without a pass?")} onClose={() => setAsking(null)}>
          <p>{data.refused.length > 0 ? t(`${count(data.refused.length)}টা IP pass ছাড়া এসেছে। তারা আর ঢুকতে পারবে না।`, `${plural(data.refused.length, "IP", "IPs")} came without a pass. They won't get in any more.`) : t("এখন পর্যন্ত pass ছাড়া কেউ আসেনি।", "Nobody has come without a pass so far.")}</p>
          <div className="acts">
            <button className="btn" onClick={() => setAsking(null)}>{t("থাক", "Cancel")}</button>
            <button className="btn sure" onClick={() => void set(asking)}>{t("হ্যাঁ, আটকান", "Yes, enforce it")}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

const left = ({ until }: Guest) => duration(Math.max((Date.parse(until) - Date.now()) / 1000, 60));

const RefusedLine = ({ one, onGive }: { one: Refused; onGive: () => void }) => (
  <li className="line">
    <b className="name">{one.ip}</b>
    <span className={`pill ${{ ok: "", guest: "", inactive: "inactive", suspended: "suspended", "no-pass": "" }[one.reason]}`}>
      {VERDICT[one.reason]}{one.tenant && <>, <a href={`#/tenants?code=${encodeURIComponent(one.tenant)}`}>{one.tenant}</a></>}
    </span>
    <span className="site">{one.site}</span>
    <span className="often">{count(one.count)}<small> {t("বার", "times")}</small></span>
    <span className="when">{ago(one.last_at)}</span>
    <button className="btn" aria-label={t(`${one.ip}-কে pass দিন`, `Give ${one.ip} a pass`)} onClick={onGive}>{t("Pass দিন", "Give a pass")}</button>
  </li>
);

/** `ip` is empty if it isn't known yet. */
export function GiveSheet({ ip, onClose, onDone }: { ip: string; onClose: () => void; onDone: () => void }) {
  const { error, isBusy, submit } = useWork();
  const add = submit(async (field) => {
    const guest = await give(field("ip").trim(), field("note").trim(), Number(field("long")));
    say(t(`${guest.ip} ${left(guest)} ঢুকতে পারবে`, `${guest.ip} may enter for ${left(guest)}`));
    onDone();
  });
  return (
    <Sheet title={t("Pass দিন", "Give a pass")} onClose={onClose}>
      <form className="stack" onSubmit={add}>
        <p className="soft">{t("সাবস্ক্রিপশন ছাড়াই এই IP proxy দিয়ে যেতে পারবে।", "This IP can use the proxy without a subscription.")}</p>
        <Problem error={error} />
        <label>
          {t("IP ঠিকানা", "IP address")}
          <input className="f" name="ip" defaultValue={ip} readOnly={ip !== ""} required pattern="[0-9a-fA-F:.\/]+" title={t("যেমন 198.51.100.7", "Such as 198.51.100.7")} placeholder="198.51.100.7" autoComplete="off" autoCapitalize="off" />
        </label>
        <label>
          {t("কেন (ঐচ্ছিক)", "Why (optional)")}
          <input className="f" name="note" maxLength={200} />
        </label>
        <Choice label={t("কত সময়", "For how long")} name="long" options={LONG} value="86400" />
        <button className="btn go" disabled={isBusy}>{t("Pass দিন", "Give a pass")}</button>
      </form>
    </Sheet>
  );
}
