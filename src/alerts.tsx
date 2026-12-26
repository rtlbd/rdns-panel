// What routedns-rs has found wrong, now and before, and whether it can tell so.

import { useState } from "react";
import type { Alerts as Data, PastAlert, useData } from "./api";
import { describe } from "./describe";
import { count, day, duration } from "./format";
import { Go, Name, Problem, say, Sheet, Text, useWork } from "./parts";
import { send } from "./server";

const PAGE = 20;

const TELEGRAM = {
  ok: ["ok", "Telegram চালু"],
  failing: ["error", "Telegram-এ যাচ্ছে না"],
  unused: ["", "Telegram-এ এখনো কিছু যায়নি"],
  off: ["", "Telegram নেই"],
} as const;

/** At least a minute */
const took = (since: string, until: string | number) => duration(Math.max((new Date(until).getTime() - Date.parse(since)) / 1000, 60));

export function Alerts({ alerts: { data, error, isMissing, reload } }: { alerts: Pick<ReturnType<typeof useData<Data>>, "data" | "error" | "isMissing" | "reload"> }) {
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<PastAlert | null>(null);
  const work = useWork();
  if (isMissing) return <><div className="top"><h1>Alert</h1></div><p className="empty">এই সার্ভারের কনফিগে [alerts] নেই।</p></>;
  const test = async () => {
    if (await work.run(() => send("POST", "alerts/test"))) say("Telegram-এ টেস্ট মেসেজ গেছে");
    reload();
  };
  const old = open && describe(open);
  const [state, telegram] = TELEGRAM[data?.telegram ?? "off"];
  return (
    <>
      <div className="top">
        <h1>Alert</h1>
        {data && <span className={`pill ${state}`}>{telegram}</span>}
        {data && data.telegram !== "off" && <button className="btn" disabled={work.isBusy} onClick={() => void test()}>টেস্ট</button>}
      </div>
      <Problem error={error ?? work.error} />
      {data && (
        <>
          {data.alerts.length === 0 ? <p className="empty">এখন কোনো সমস্যা নেই।</p> : (
            <ul className="warns now">
              {data.alerts.map((alert) => {
                const { icon, title, about, page } = describe(alert);
                const text = { icon, title: about ? `${title}: ${about}` : title, note: title === alert.text ? "" : alert.text };
                const time = <span className="for">{took(alert.since, Date.now())} ধরে</span>;
                return <li key={alert.id}>{page ? <Go href={`#/${page}`} {...text}>{time}</Go> : <div className="row"><Text {...text} />{time}</div>}</li>;
              })}
            </ul>
          )}
          {data.past.length > 0 && (
            <>
              <h2 className="sub">মিটে গেছে <span className="soft">{count(data.past.length)}</span></h2>
              <div className="panel table past">
                <div className="head" aria-hidden="true"><span>কী</span><span>শুরু</span><span>কত সময়</span></div>
                <ul>
                  {data.past.slice(0, shown).map((alert) => {
                    const { title, about } = describe(alert);
                    return (
                      <li key={`${alert.id} ${alert.since}`}>
                        <button className="line" onClick={() => setOpen(alert)}>
                          <span className="name">{title}{about && <small><Name>{about}</Name></small>}</span>
                          <span className="when">{day(alert.since, true)}</span>
                          <span className="ms">{took(alert.since, alert.until)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              {shown < data.past.length && <button className="btn more" onClick={() => setShown(shown + PAGE)}>আরও পুরনো</button>}
            </>
          )}
        </>
      )}
      {open && old && (
        <Sheet over={old.about} title={old.title} onClose={() => setOpen(null)}>
          {old.title !== open.text && <p>{open.text}</p>}
          <dl className="kv">
            <div><dt>শুরু</dt><dd>{day(open.since, true)}</dd></div>
            <div><dt>শেষ</dt><dd>{day(open.until, true)}</dd></div>
            <div><dt>কত সময়</dt><dd>{took(open.since, open.until)}</dd></div>
          </dl>
        </Sheet>
      )}
    </>
  );
}
