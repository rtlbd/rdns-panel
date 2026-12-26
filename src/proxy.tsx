// Who gets through the SNI proxy: those with a subscription, and others that were let in by hand.

import { useState } from "react";
import { useData, type Guest, type Mode, type Passes, type Refused } from "./api";
import { ago, count, duration } from "./format";
import { Elsewhere } from "./both";
import { Icon } from "./icons";
import { Choice, Problem, say, Sheet, Tabs, useWork } from "./parts";
import { end, give, VERDICT } from "./passes";
import { send } from "./server";

const MODES = [["off", "বন্ধ"], ["log", "শুধু দেখা"], ["enforce", "আটকানো"]] as const;
const MEANS: Record<Mode, string> = {
  off: "সবাই ঢুকতে পারে, কারও pass দেখা হয় না।",
  log: "সবাই ঢুকতে পারে। Pass ছাড়া কারা আসছে, তা শুধু লেখা থাকে।",
  enforce: "যাদের pass নেই, তারা ঢুকতে পারে না।",
};
const LONG = [["3600", "1 ঘণ্টা"], ["86400", "24 ঘণ্টা"], ["604800", "7 দিন"], ["2592000", "30 দিন"]] as const;
/** Drawing thousands takes too long. */
const MOST = 200;

type Tab = "refused" | "passes" | "guests";

export function Proxy() {
  const { data, error, isMissing, reload } = useData<Passes>("passes", 10);
  const [tab, setTab] = useState<Tab>("refused");
  const [text, setText] = useState("");
  const [giving, setGiving] = useState<string | null>(null);
  const [asking, setAsking] = useState<Mode | null>(null);
  const work = useWork();
  if (isMissing) return <><div className="top"><h1>Proxy</h1></div><p className="empty">এই সার্ভারে SNI proxy-র [passes] নেই।</p><Elsewhere path="passes" /></>;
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
        <button className="btn go" onClick={() => setGiving("")}><Icon name="plus" />Pass দিন</button>
      </div>
      <Problem error={error ?? work.error} />
      {data && (
        <>
          <section className="mode">
            <Choice label="Pass না থাকলে" name="mode" options={MODES} value={data.mode} onChange={(mode) => (mode === "enforce" ? setAsking(mode) : void set(mode))} />
            <p className="soft">{MEANS[data.mode]}</p>
          </section>
          <div className="tools">
            <input className="f" type="search" placeholder="IP, tenant বা সাইট" aria-label="খুঁজুন" autoCapitalize="off" value={text} onChange={(event) => setText(event.target.value)} />
            <Tabs
              label="কোন IP"
              value={tab}
              options={[["refused", isLog ? "Pass ছাড়া" : "আটকেছে"], ["passes", "Pass আছে"], ["guests", "হাতে দেওয়া"]]}
              counts={{ refused: data.refused.length, passes: data.passes.length, guests: data.guests.length }}
              onChange={setTab}
            />
          </div>
          {shown.length === 0 && <p className="empty">{wanted ? "এমন কিছু নেই।" : tab === "refused" ? (isLog ? "Pass ছাড়া কেউ আসেনি।" : "এখনো কেউ আটকায়নি।") : tab === "passes" ? "এখন কারও pass নেই।" : "হাতে কাউকে pass দেওয়া নেই।"}</p>}
          {shown.length > 0 && tab === "refused" && (
            <div className="panel table refused">
              <div className="head" aria-hidden="true"><span>IP</span><span>কেন</span><span>শেষ সাইট</span><span>কতবার</span><span>শেষবার</span><span /></div>
              <ul>{refused.slice(0, MOST).map((one) => <RefusedLine key={one.ip} one={one} onGive={() => setGiving(one.ip)} />)}</ul>
            </div>
          )}
          {shown.length > 0 && tab === "passes" && (
            <div className="panel table passes">
              <div className="head" aria-hidden="true"><span>IP</span><span>Tenant</span><span>অবস্থা</span><span>DNS-এ শেষ যুক্ত</span></div>
              <ul>
                {passes.slice(0, MOST).map((one) => (
                  <li key={`${one.ip} ${one.tenant}`} className="line">
                    <b className="name">{one.ip}</b>
                    <a className="who" href={`#/tenants?code=${encodeURIComponent(one.tenant)}`}>{one.tenant}</a>
                    <span className={`pill ${{ ok: "ok", guest: "ok", inactive: "inactive", suspended: "suspended", "no-pass": "" }[one.verdict]}`}>{VERDICT[one.verdict]}</span>
                    <span className="when">{one.connected ? "এখন যুক্ত" : ago(one.seen_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shown.length > 0 && tab === "guests" && (
            <div className="panel table bans">
              <div className="head" aria-hidden="true"><span>IP</span><span>কেন</span><span>কত দিন</span><span /></div>
              <ul>
                {guests.map((one) => (
                  <li key={one.ip} className="line">
                    <b className="name">{one.ip}</b>
                    <span className="why">{one.note}</span>
                    <span className="who">{left(one)} বাকি</span>
                    <button className="btn" disabled={work.isBusy} aria-label={`${one.ip}-এর pass শেষ করুন`} onClick={() => void work.run(() => end(one, reload))}>শেষ করুন</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shown.length > MOST && <p className="note">আরও {count(shown.length - MOST)}টা আছে, লিখে খুঁজুন</p>}
        </>
      )}
      {giving !== null && <GiveSheet ip={giving} onClose={() => setGiving(null)} onDone={() => (setGiving(null), reload())} />}
      {asking && data && (
        <Sheet title="Pass ছাড়া সবাইকে আটকাবেন?" onClose={() => setAsking(null)}>
          <p>{data.refused.length > 0 ? `${count(data.refused.length)}টা IP pass ছাড়া এসেছে। তারা আর ঢুকতে পারবে না।` : "এখন পর্যন্ত pass ছাড়া কেউ আসেনি।"}</p>
          <div className="acts">
            <button className="btn" onClick={() => setAsking(null)}>থাক</button>
            <button className="btn sure" onClick={() => void set(asking)}>হ্যাঁ, আটকান</button>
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
    <span className="often">{count(one.count)}<small> বার</small></span>
    <span className="when">{ago(one.last_at)}</span>
    <button className="btn" aria-label={`${one.ip}-কে pass দিন`} onClick={onGive}>Pass দিন</button>
  </li>
);

/** `ip` is empty if it isn't known yet. */
export function GiveSheet({ ip, onClose, onDone }: { ip: string; onClose: () => void; onDone: () => void }) {
  const { error, isBusy, submit } = useWork();
  const add = submit(async (field) => {
    const guest = await give(field("ip").trim(), field("note").trim(), Number(field("long")));
    say(`${guest.ip} ${left(guest)} ঢুকতে পারবে`);
    onDone();
  });
  return (
    <Sheet title="Pass দিন" onClose={onClose}>
      <form className="stack" onSubmit={add}>
        <p className="soft">সাবস্ক্রিপশন ছাড়াই এই IP proxy দিয়ে যেতে পারবে।</p>
        <Problem error={error} />
        <label>
          IP ঠিকানা
          <input className="f" name="ip" defaultValue={ip} readOnly={ip !== ""} required pattern="[0-9a-fA-F:.\/]+" title="যেমন 198.51.100.7" placeholder="198.51.100.7" autoComplete="off" autoCapitalize="off" />
        </label>
        <label>
          কেন (ঐচ্ছিক)
          <input className="f" name="note" maxLength={200} />
        </label>
        <Choice label="কত সময়" name="long" options={LONG} value="86400" />
        <button className="btn go" disabled={isBusy}>Pass দিন</button>
      </form>
    </Sheet>
  );
}
