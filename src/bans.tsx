import { useState } from "react";
import { useData, type Ban } from "./api";
import { count, duration } from "./format";
import { Icon } from "./icons";
import { Choice, Problem, say, Sheet, useWork } from "./parts";
import { send } from "./server";

const LONG = [["3600", "1 ঘণ্টা"], ["86400", "24 ঘণ্টা"], ["604800", "7 দিন"], ["0", "স্থায়ী"]] as const;

/** `seconds` is 0 for a ban that doesn't end. */
const ban = (ip: string, reason: string, seconds: number) =>
  send("PUT", `bans/${ip}`, { reason, ...(seconds && { seconds }) });

const rest = (end: string) => Math.max(1, Math.ceil((Date.parse(end) - Date.now()) / 1000));

export async function unban({ ip, reason, expires_at }: Ban, reload: () => void) {
  await send("DELETE", `bans/${ip}`);
  say(`${ip} unban হয়েছে`, () => ban(ip, reason, expires_at ? rest(expires_at) : 0).then(reload));
  reload();
}

export function Bans() {
  const { data, error, isMissing, reload } = useData<{ bans: Ban[] }>("bans", 15);
  const [isAdding, setAdding] = useState(false);
  const work = useWork();
  if (isMissing) return <><div className="top"><h1>IP ban</h1></div><p className="empty">এই সার্ভারের কনফিগে [bans] নেই, তাই এখান থেকে ban করা যায় না।</p></>;
  return (
    <>
      <div className="top">
        <h1>IP ban {data && <span className="soft">{count(data.bans.length)}</span>}</h1>
        <button className="btn go" onClick={() => setAdding(true)}><Icon name="plus" />নতুন ban</button>
      </div>
      <Problem error={error ?? work.error} />
      {data && data.bans.length > 0 && (
        <div className="panel table bans">
          <div className="head" aria-hidden="true"><span>IP</span><span>কারণ</span><span>কত দিন</span><span /></div>
          <ul>
            {data.bans.map((one) => (
              <li key={one.ip} className="line">
                <a className="name" href={`#/client?ip=${encodeURIComponent(one.ip)}`}>{one.ip}</a>
                <span className="why">{one.reason}</span>
                <span className="who">{one.expires_at ? `${duration(Math.max(rest(one.expires_at), 60))} বাকি` : "স্থায়ী"}</span>
                <button className="btn" disabled={work.isBusy} aria-label={`${one.ip} unban করুন`} onClick={() => void work.run(() => unban(one, reload))}>Unban</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data?.bans.length === 0 && <p className="empty">এখন কেউ ban নেই।</p>}
      {isAdding && <BanSheet onClose={() => setAdding(false)} onDone={() => (setAdding(false), reload())} />}
    </>
  );
}

export function BanSheet({ ip, onClose, onDone }: { ip?: string; onClose: () => void; onDone: () => void }) {
  const { error, isBusy, submit } = useWork();
  const add = submit(async (field) => {
    const ip = field("ip").trim();
    await ban(ip, field("reason").trim(), Number(field("long")));
    say(`${ip} ban হয়েছে`);
    onDone();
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
        <button className="btn sure" disabled={isBusy}>Ban করুন</button>
      </form>
    </Sheet>
  );
}
