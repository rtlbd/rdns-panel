// The other servers: those that this one asks, and those that ask it.

import { useState } from "react";
import { useData, type Incoming, type Outgoing } from "./api";
import { ago, ms } from "./format";
import { t } from "./lang";
import { Go, Problem, say, Sheet, Text, useWork } from "./parts";
import { send } from "./server";

export function Links() {
  const { data, reload } = useData<{ outgoing: Outgoing[]; incoming: Incoming[] }>("links", 15);
  const [open, setOpen] = useState<string | null>(null);
  if (!data || data.outgoing.length + data.incoming.length === 0) return null;
  const current = data.outgoing.find((link) => link.resolver === open);
  return (
    <>
      <h2 className="sub">{t("অন্য সার্ভার", "Other servers")}</h2>
      <ul className="panel list links">
        {data.outgoing.map((link) => (
          <li key={link.resolver}>
            <Go icon="link" title={link.resolver} note={t(`এই সার্ভার থেকে যায়, ${link.address}`, `From this server, ${link.address}`)} onClick={() => setOpen(link.resolver)}>
              <Health link={link} />
            </Go>
          </li>
        ))}
        {data.incoming.map((link) => {
          const isGone = link.checked_at !== null && Date.now() - Date.parse(link.checked_at) > GONE;
          return (
            <li key={`${link.listener} ${link.ip}`}>
              <div className="row">
                <Text icon="link" title={link.ip} note={t(`এই সার্ভারে আসে, ${link.encrypted ? "encrypted" : "encryption নেই"}`, `To this server, ${link.encrypted ? "encrypted" : "not encrypted"}`)} />
                <span className={`pill ${isGone ? "error" : "ok"}`}>{isGone ? t("আসছে না", "Nothing comes") : ago(link.last_at)}</span>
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
  <span className={`pill ${works === null ? "" : works ? "ok" : "error"}`}>{works === null ? t("দেখা হচ্ছে", "Checking") : works ? ms(milliseconds) : t("সাড়া নেই", "No answer")}</span>
);

function Details({ link, onClose, onChange }: { link: Outgoing; onClose: () => void; onChange: () => void }) {
  const { error, isBusy, run } = useWork();
  const [isSure, setSure] = useState(false);
  const encrypt = async (encrypted: boolean) => {
    setSure(false);
    if (!(await run(() => send("PATCH", `links/${encodeURIComponent(link.resolver)}`, { encrypted })))) return;
    say(encrypted ? t("Encryption চালু", "Encryption is on") : t("Encryption বন্ধ", "Encryption is off"));
    onChange();
  };
  return (
    <Sheet over={t("অন্য সার্ভার", "Other server")} title={link.resolver} onClose={onClose}>
      <Health link={link} />
      {link.error && <p className="problem below">{link.error}</p>}
      <dl className="kv">
        <div><dt>{t("ঠিকানা", "Address")}</dt><dd>{link.address}</dd></div>
        <div><dt>{t("শেষ দেখা", "Last seen")}</dt><dd>{link.checked_at ? ago(link.checked_at) : "–"}</dd></div>
        {!link.works && <div><dt>{t("শেষ সাড়া", "Last answer")}</dt><dd>{link.worked_at ? ago(link.worked_at) : t("চালুর পর একবারও না", "Never since the start")}</dd></div>}
        <div><dt>Encryption</dt><dd>{link.encrypted ? t("চালু", "On") : t("বন্ধ", "Off")}</dd></div>
      </dl>
      {!link.has_secret && <p className="note">{t("চালু করতে দুই সার্ভারের কনফিগে একই shared-secret লাগবে।", "To turn it on, both servers need the same shared-secret in their configurations.")}</p>}
      <Problem error={error} />
      {link.has_secret && (
        <div className="foot">
          {isSure && <p className="why">{t("কাস্টমারের IP আর tenant code পথে অন্য কেউ পড়তে পারবে।", "Others on the way will be able to read the IPs and tenant codes of your customers.")}</p>}
          <div className="acts">
            {isSure && <button className="btn" onClick={() => setSure(false)}>{t("থাক", "Cancel")}</button>}
            {isSure ? <button className="btn sure" onClick={() => void encrypt(false)}>{t("হ্যাঁ, বন্ধ করুন", "Yes, turn it off")}</button>
              : link.encrypted ? <button className="btn kill" disabled={isBusy} onClick={() => setSure(true)}>{t("Encryption বন্ধ করুন", "Turn off encryption")}</button>
                : <button className="btn go" disabled={isBusy} onClick={() => void encrypt(true)}>{isBusy ? t("হচ্ছে…", "Working…") : t("Encryption চালু করুন", "Turn on encryption")}</button>}
          </div>
        </div>
      )}
    </Sheet>
  );
}
