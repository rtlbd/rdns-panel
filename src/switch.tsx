// The servers that this browser knows, and which of them is shown.

import { useState } from "react";
import type { Alerts, Answer, ServerStatus } from "./api";
import { count, plural } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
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
  if (answer?.isEnded) return { text: t("আবার ঢুকতে হবে", "Sign in again"), isEnded: true, alerts: 0 };
  if (answer?.error) return { text: t("সাড়া নেই", "No answer"), isEnded: false, alerts: 0 };
  return number > 0 ? { text: t(`${count(number)}টা alert চলছে`, `${plural(number, "alert", "alerts")} now`), isEnded: false, alerts: number } : null;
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
                <span className={wrong ? "is wrong" : "is"}>{wrong?.text ?? (data ? t(`${count(data.connections)}টা সংযোগ`, `${plural(data.connections, "connection", "connections")}`) : "")}</span>
                {url === current ? <Icon name="yes" /> : <Icon name="go" />}
              </button>
            </li>
          );
        })}
        <li><button className="row" onClick={() => setEntering("")}><Icon name="plus" /><b className="text">{t("সার্ভার যোগ করুন", "Add a server")}</b></button></li>
      </ul>
      {entering !== null && <Entry url={entering} onClose={() => setEntering(null)} onDone={() => setEntering(null)} />}
    </>
  );
}

export const Switch = ({ current, known, onClose }: { current: string; known: Known; onClose: () => void }) => (
  <Sheet title={t("কোন সার্ভার দেখবেন", "Which server to show")} onClose={onClose}>
    <ServerList current={current} known={known} onDone={onClose} />
    <p className="note">{t("Tenant, IP ban আর তালিকা পাতায় সব সার্ভার একসাথে থাকে। বাকি পাতা বেছে নেওয়া সার্ভারের।", "Tenants, IP bans and lists show all servers together. The other pages show the one that is chosen here.")}</p>
  </Sheet>
);
