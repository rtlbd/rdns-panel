// The servers that this browser knows, and which of them is shown.

import { useState } from "react";
import type { Alerts, Answer, ServerStatus } from "./api";
import { count } from "./format";
import { Icon } from "./icons";
import { Entry } from "./login";
import { Sheet } from "./parts";
import { hostOf, nameOf, switchTo } from "./server";

export interface Known {
  status: Answer<ServerStatus>[];
  alerts: Answer<Alerts>[];
}

/** What is wrong with a server, or `null` */
export function trouble(url: string, { status, alerts }: Known): { text: string; isEnded: boolean; alerts: number } | null {
  const answer = status.find(({ server }) => server.url === url);
  const number = alerts.find(({ server }) => server.url === url)?.data?.alerts.length ?? 0;
  if (answer?.isEnded) return { text: "আবার ঢুকতে হবে", isEnded: true, alerts: 0 };
  if (answer?.error) return { text: "সাড়া নেই", isEnded: false, alerts: 0 };
  return number > 0 ? { text: `${count(number)}টা alert চলছে`, isEnded: false, alerts: number } : null;
}

export function ServerList({ current, known, onDone }: { current: string; known: Known; onDone?: () => void }) {
  const [entering, setEntering] = useState<string | null>(null);
  return (
    <>
      <ul className="list servers">
        {known.status.map(({ server: { url }, data }) => {
          const wrong = trouble(url, known);
          return (
            <li key={url}>
              <button className="row" aria-current={url === current ? "true" : undefined} onClick={() => (wrong?.isEnded ? setEntering(url) : (switchTo(url), onDone?.()))}>
                <i className={wrong ? "dot bad" : "dot"} />
                <span className="text"><b>{nameOf(url)}</b><small>{hostOf(url)}</small></span>
                <span className={wrong ? "is wrong" : "is"}>{wrong?.text ?? (data ? `${count(data.connections)}টা সংযোগ` : "")}</span>
                {url === current ? <Icon name="yes" /> : <Icon name="go" />}
              </button>
            </li>
          );
        })}
        <li><button className="row" onClick={() => setEntering("")}><Icon name="plus" /><b className="text">সার্ভার যোগ করুন</b></button></li>
      </ul>
      {entering !== null && <Entry url={entering} onClose={() => setEntering(null)} onDone={() => setEntering(null)} />}
    </>
  );
}

export const Switch = ({ current, known, onClose }: { current: string; known: Known; onClose: () => void }) => (
  <Sheet title="কোন সার্ভার দেখবেন" onClose={onClose}>
    <ServerList current={current} known={known} onDone={onClose} />
    <p className="note">Tenant, IP ban আর তালিকা পাতায় সব সার্ভার একসাথে থাকে। বাকি পাতা বেছে নেওয়া সার্ভারের।</p>
  </Sheet>
);
