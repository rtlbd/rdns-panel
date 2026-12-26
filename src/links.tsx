// The other servers: those that this one asks, and those that ask it.

import { useState } from "react";
import { useData, type Incoming, type Outgoing } from "./api";
import { ago, ms } from "./format";
import { Go, Problem, say, Sheet, Text, useWork } from "./parts";
import { send } from "./server";

export function Links() {
  const { data, reload } = useData<{ outgoing: Outgoing[]; incoming: Incoming[] }>("links", 15);
  const [open, setOpen] = useState<string | null>(null);
  if (!data || data.outgoing.length + data.incoming.length === 0) return null;
  const current = data.outgoing.find((link) => link.resolver === open);
  return (
    <>
      <h2 className="sub">অন্য সার্ভার</h2>
      <ul className="panel list links">
        {data.outgoing.map((link) => (
          <li key={link.resolver}>
            <Go icon="link" title={link.resolver} note={`এই সার্ভার থেকে যায়, ${link.address}`} onClick={() => setOpen(link.resolver)}>
              <Health link={link} />
            </Go>
          </li>
        ))}
        {data.incoming.map((link) => {
          const isGone = link.checked_at !== null && Date.now() - Date.parse(link.checked_at) > GONE;
          return (
            <li key={`${link.listener} ${link.ip}`}>
              <div className="row">
                <Text icon="link" title={link.ip} note={`এই সার্ভারে আসে, ${link.encrypted ? "encrypted" : "encryption নেই"}`} />
                <span className={`pill ${isGone ? "error" : "ok"}`}>{isGone ? "আসছে না" : ago(link.last_at)}</span>
              </div>
            </li>
          );
        })}
      </ul>
      {current && <Details link={current} onClose={() => setOpen(null)} onChange={reload} />}
    </>
  );
}

/** They look every 120 seconds, or more often. The server sends an alert after the same time. */
const GONE = 5 * 60_000;

const Health = ({ link: { works, milliseconds } }: { link: Outgoing }) => (
  <span className={`pill ${works === null ? "" : works ? "ok" : "error"}`}>{works === null ? "দেখা হচ্ছে" : works ? ms(milliseconds) : "সাড়া নেই"}</span>
);

function Details({ link, onClose, onChange }: { link: Outgoing; onClose: () => void; onChange: () => void }) {
  const { error, isBusy, run } = useWork();
  const [isSure, setSure] = useState(false);
  const encrypt = async (encrypted: boolean) => {
    setSure(false);
    if (!(await run(() => send("PATCH", `links/${encodeURIComponent(link.resolver)}`, { encrypted })))) return;
    say(encrypted ? "Encryption চালু" : "Encryption বন্ধ");
    onChange();
  };
  return (
    <Sheet over="অন্য সার্ভার" title={link.resolver} onClose={onClose}>
      <Health link={link} />
      {link.error && <p className="problem below">{link.error}</p>}
      <dl className="kv">
        <div><dt>ঠিকানা</dt><dd>{link.address}</dd></div>
        <div><dt>শেষ দেখা</dt><dd>{link.checked_at ? ago(link.checked_at) : "–"}</dd></div>
        {!link.works && <div><dt>শেষ সাড়া</dt><dd>{link.worked_at ? ago(link.worked_at) : "চালুর পর একবারও না"}</dd></div>}
        <div><dt>Encryption</dt><dd>{link.encrypted ? "চালু" : "বন্ধ"}</dd></div>
      </dl>
      {!link.has_secret && <p className="note">চালু করতে দুই সার্ভারের কনফিগে একই shared-secret লাগবে।</p>}
      <Problem error={error} />
      {link.has_secret && (
        <div className="foot">
          {isSure && <p className="why">কাস্টমারের IP আর tenant code পথে অন্য কেউ পড়তে পারবে।</p>}
          <div className="acts">
            {isSure && <button className="btn" onClick={() => setSure(false)}>থাক</button>}
            {isSure ? <button className="btn sure" onClick={() => void encrypt(false)}>হ্যাঁ, বন্ধ করুন</button>
              : link.encrypted ? <button className="btn kill" disabled={isBusy} onClick={() => setSure(true)}>Encryption বন্ধ করুন</button>
                : <button className="btn go" disabled={isBusy} onClick={() => void encrypt(true)}>{isBusy ? "হচ্ছে…" : "Encryption চালু করুন"}</button>}
          </div>
        </div>
      )}
    </Sheet>
  );
}
