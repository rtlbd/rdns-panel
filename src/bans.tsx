import { useState } from "react";
import { useEach, type Answer, type Ban } from "./api";
import { Differences, everywhere, onAll, only, orGone, Unseen, Where, type Difference } from "./both";
import { count, duration } from "./format";
import { Icon } from "./icons";
import { Choice, Problem, Sheet, useWork } from "./parts";
import { send, type Server } from "./server";

const LONG = [["3600", "1 ঘণ্টা"], ["86400", "24 ঘণ্টা"], ["604800", "7 দিন"], ["0", "স্থায়ী"]] as const;

/** `seconds` is 0 for a ban that doesn't end. */
const ban = (ip: string, reason: string, seconds: number) => (to: Server) =>
  send("PUT", `bans/${ip}`, { reason, ...(seconds && { seconds }) }, to);
const again = ({ ip, reason, expires_at }: Ban) => ban(ip, reason, expires_at ? rest(expires_at) : 0);
const end = (ip: string) => (to: Server) => orGone(send("DELETE", `bans/${ip}`, undefined, to));

const rest = (end: string) => Math.max(1, Math.ceil((Date.parse(end) - Date.now()) / 1000));

export const unban = (one: Ban, onChange: () => void) =>
  everywhere({ text: `${one.ip} unban হয়েছে`, work: end(one.ip), undo: again(one), onChange });

/** A ban, and the servers that have it and don't */
export type Shared = Ban & { has: Server[]; lacks: Server[] };

export function shared(answers: Answer<{ bans: Ban[] }>[]): Shared[] {
  const found = new Map<string, Shared>();
  for (const { server, data } of answers) {
    for (const one of data?.bans ?? []) found.set(one.ip, { ...one, lacks: [], has: [...(found.get(one.ip)?.has ?? []), server] });
  }
  const known = answers.filter(({ data }) => data).map(({ server }) => server);
  return [...found.values()].map((one) => ({ ...one, lacks: known.filter((server) => !one.has.includes(server)) }));
}

export const left = ({ expires_at }: Ban) => (expires_at ? `${duration(Math.max(rest(expires_at), 60))} বাকি` : "স্থায়ী");

const different = (one: Shared): Difference => ({
  title: one.ip,
  note: [one.reason, left(one)].filter(Boolean).join(", "),
  has: one.has,
  lacks: one.lacks,
  add: again(one),
  addText: onAll("ban"),
  remove: end(one.ip),
  removeText: "Unban",
});

export function Bans() {
  const { all, here, isReady, reload } = useEach<{ bans: Ban[] }>("bans", 15);
  const [isAdding, setAdding] = useState(false);
  const work = useWork();
  if (isReady && here.length === 0) return <><div className="top"><h1>IP ban</h1></div><p className="empty">সার্ভারের কনফিগে [bans] নেই, তাই এখান থেকে ban করা যায় না।</p></>;
  const bans = shared(here);
  const differences = bans.filter(({ lacks }) => lacks.length > 0);
  const isKnown = here.some(({ data }) => data);
  return (
    <>
      <div className="top">
        <h1>IP ban {isKnown && <span className="soft">{count(bans.length)}</span>}</h1>
        <button className="btn go" onClick={() => setAdding(true)}><Icon name="plus" />নতুন ban</button>
      </div>
      <Unseen answers={here} />
      <Problem error={work.error ?? (all.length === 1 ? all[0]!.error : null)} />
      <Differences title={`${count(differences.length)}টা ban সব সার্ভারে নেই`} all={differences.map(different)} onChange={reload} />
      {bans.length > 0 && (
        <div className="panel table bans">
          <div className="head" aria-hidden="true"><span>IP</span><span>কারণ</span><span>কত দিন</span><span /></div>
          <ul>
            {bans.map((one) => (
              <li key={one.ip} className="line">
                <span className="name"><a href={`#/client?ip=${encodeURIComponent(one.ip)}`}>{one.ip}</a>{one.lacks.length > 0 && <small className="only-on">{only(one.has)}</small>}</span>
                <span className="why">{one.reason}</span>
                <span className="who">{left(one)}</span>
                <button className="btn" disabled={work.isBusy} aria-label={`${one.ip} unban করুন`} onClick={() => void work.run(() => unban(one, reload))}>Unban</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isKnown && bans.length === 0 && <p className="empty">এখন কেউ ban নেই।</p>}
      {isAdding && <BanSheet at={here.map(({ server }) => server)} onClose={() => setAdding(false)} onChange={reload} />}
    </>
  );
}

export function BanSheet({ ip, at, onClose, onChange }: { ip?: string; at: Server[]; onClose: () => void; onChange: () => void }) {
  const { error, isBusy, submit } = useWork();
  const add = submit(async (field) => {
    const ip = field("ip").trim();
    await everywhere({ text: `${ip} ban হয়েছে`, work: ban(ip, field("reason").trim(), Number(field("long"))), undo: end(ip), onChange, at });
    onClose();
  });
  return (
    <Sheet title="IP ban" onClose={onClose}>
      <form className="stack" onSubmit={add}>
        <p className="soft">খোলা সংযোগও সঙ্গে সঙ্গে কাটবে।</p>
        <Problem error={error} />
        <label>
          IP ঠিকানা
          <input className="f" name="ip" defaultValue={ip} readOnly={ip !== undefined} required pattern="[0-9a-fA-F:.]+" title="যেমন 198.51.100.7" placeholder="198.51.100.7" autoComplete="off" autoCapitalize="off" />
        </label>
        <label>
          কারণ (ঐচ্ছিক)
          <input className="f" name="reason" maxLength={200} />
        </label>
        <Choice label="কত সময়" name="long" options={LONG} value="86400" />
        <Where at={at} />
        <button className="btn sure" disabled={isBusy}>{isBusy ? "হচ্ছে…" : "Ban করুন"}</button>
      </form>
    </Sheet>
  );
}
