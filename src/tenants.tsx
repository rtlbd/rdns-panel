import { useEffect, useState } from "react";
import { useData, type Tenant as Row, type TenantDetails, type TenantStatus } from "./api";
import { ago, count, duration } from "./format";
import { Icon } from "./icons";
import { Go, Problem, say, Sheet, Tabs, TENANT, useWork } from "./parts";
import { send } from "./server";

const STATUSES: [TenantStatus | "", string][] = [["", "সব"], ...(Object.entries(TENANT) as [TenantStatus, string][])];

/** `places` is how many devices each tenant can have. */
export function Tenants({ places, search }: { places: number | null; search: string }) {
  const { data, error, isMissing, reload } = useData<{ tenants: Row[] }>("tenants", 10);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<TenantStatus | "">("");
  const [open, setOpen] = useState<string | null>(null);
  const asked = new URLSearchParams(search).get("code");
  useEffect(() => setOpen(asked), [asked]);
  const close = () => {
    setOpen(null);
    if (asked) window.location.replace("#/tenants");
  };
  const work = useWork();
  if (isMissing) return <><div className="top"><h1>Tenant</h1></div><p className="empty">এই সার্ভারের কনফিগে [tenants] নেই।</p></>;
  const all = data?.tenants ?? [];
  const wanted = text.trim().toLowerCase();
  const found = all
    .filter((tenant) => (!status || tenant.status === status) && tenant.code.includes(wanted))
    // Those that are here now come first.
    .sort((a, b) => Number(b.connections > 0) - Number(a.connections > 0));
  const counts = { "": all.length, active: 0, inactive: 0, suspended: 0 };
  for (const tenant of all) counts[tenant.status] += 1;
  const refresh = async () => {
    if (!(await work.run(() => send("POST", "tenants/refresh")))) return;
    say("তালিকা আনা হয়েছে");
    reload();
  };
  return (
    <>
      <div className="top">
        <h1>Tenant</h1>
        {data && <span className="live">এখন যুক্ত {count(all.filter((tenant) => tenant.connections > 0).length)}</span>}
        <button className="btn" aria-label="তালিকা আবার আনুন" disabled={work.isBusy} onClick={() => void refresh()}><Icon name="refresh" />আবার আনুন</button>
      </div>
      <Problem error={error ?? work.error} />
      <div className="tools">
        <input className="f" type="search" placeholder="কোড দিয়ে খুঁজুন" aria-label="খুঁজুন" autoCapitalize="off" value={text} onChange={(event) => setText(event.target.value)} />
        <Tabs label="কোন tenant" value={status} options={STATUSES} counts={counts} onChange={setStatus} />
      </div>
      {found.length > 0 && (
        <div className="panel table tenants">
          <div className="head" aria-hidden="true"><span>কোড</span><span>অবস্থা</span><span>সংযোগ</span><span>ডিভাইস</span></div>
          <ul>
          {/* Drawing thousands takes too long, and nobody reads them. */}
          {found.slice(0, 200).map((tenant) => (
            <li key={tenant.code}>
              <button className="line" onClick={() => setOpen(tenant.code)}>
                <b className="name">{tenant.code}</b>
                <span className={`pill ${tenant.status}`}>{TENANT[tenant.status]}</span>
                <span className="who">{tenant.connections ? `${count(tenant.connections)}টা সংযোগ` : "যুক্ত নেই"}</span>
                {tenant.devices !== null && <Places used={tenant.devices} all={places} />}
              </button>
            </li>
          ))}
          </ul>
        </div>
      )}
      {found.length > 200 && <p className="note">আরও {count(found.length - 200)}টা আছে, কোড লিখে খুঁজুন</p>}
      {data && found.length === 0 && <p className="empty">এমন কোনো tenant নেই।</p>}
      {open && <Tenant code={open} places={places} onClose={close} onChange={reload} />}
    </>
  );
}

const Places = ({ used, all }: { used: number; all: number | null }) => (
  <span className="places">
    {all !== null && all <= 10 && <span className="pips" aria-hidden="true">{Array.from({ length: all }, (_, index) => <i key={index} className={index < used ? "on" : ""} />)}</span>}
    {count(used)}{all !== null && `/${count(all)}`}
  </span>
);

function Tenant(props: { code: string; places: number | null; onClose: () => void; onChange: () => void }) {
  const { code, places } = props;
  const { data, error, reload } = useData<TenantDetails>(`tenants/${code}`, 5);
  const [sure, setSure] = useState<"suspend" | "reset" | null>(null);
  const work = useWork();
  const change = async (method: string, path: string, text: string) => {
    setSure(null);
    if (!(await work.run(() => send(method, `tenants/${code}/${path}`)))) return;
    say(text);
    reload();
    props.onChange();
  };
  const devices = data?.devices ?? [];
  const connections = data?.connections ?? [];
  return (
    <Sheet over="Tenant code" title={code} onClose={props.onClose}>
      <Problem error={error ?? work.error} />
      {data && (
        <>
          <span className={`pill ${data.status}`}>{TENANT[data.status]}</span>
          <div className="why-not"><Go icon="help" href={`#/diagnose?code=${encodeURIComponent(code)}`} title="কেন চলছে না" note="মেয়াদ, ban, ডিভাইস, DNS, proxy" /></div>
          {data.devices && (
            <>
              <h2 className="sub">ডিভাইস <span className="soft">{devices.length}{places !== null && `/${places}`}</span></h2>
              <ul className="rows">
                {devices.map((device) => (
                  <li key={device.id} className="row">
                    <Icon name="device" />
                    <span className="text">
                      <b><a href={`#/client?ip=${encodeURIComponent(device.ip)}`}>{device.ip}</a></b>
                      <small>{device.expires_in === null ? `${count(device.connections)}টা সংযোগ` : `যুক্ত নেই, ${duration(Math.max(device.expires_in, 60))} পর জায়গা খালি হবে`}</small>
                    </span>
                    <button className="btn" disabled={work.isBusy} aria-label={`${device.ip} সরান`} onClick={() => void change("DELETE", `devices/${encodeURIComponent(device.id)}`, "ডিভাইস সরানো হয়েছে")}>সরান</button>
                  </li>
                ))}
                {devices.length === 0 && <li className="empty">এখন কোনো ডিভাইস নেই</li>}
              </ul>
            </>
          )}
          {/* Devices show the same, if they are counted. */}
          {!data.devices && (
            <>
              <h2 className="sub">খোলা সংযোগ <span className="soft">{connections.length}</span></h2>
              <ul className="rows">
                {connections.slice(0, 20).map((connection, index) => (
                  <li key={index} className="row small">
                    <span className="text"><b>{connection.ip}</b><small>{connection.listener}, {ago(connection.since)}</small></span>
                  </li>
                ))}
                {connections.length === 0 && <li className="empty">এখন যুক্ত নেই</li>}
              </ul>
            </>
          )}
          <div className="foot">
            {sure ? (
              <div role="alert" ref={(element) => element?.scrollIntoView({ block: "end" })}>
                <p className="why">
                  {sure === "suspend"
                    ? `এর ${connections.length}টা খোলা সংযোগ এখনই কাটা হবে, আর নতুন করে যুক্ত হতে পারবে না।`
                    : `${devices.length}টা জায়গা খালি হবে। চালু ডিভাইস নিজে থেকে আবার যুক্ত হবে।`}
                </p>
                <div className="acts">
                  <button className="btn" onClick={() => setSure(null)}>থাক</button>
                  {sure === "suspend" ? (
                    <button className="btn sure" onClick={() => void change("POST", "suspend", `${code} suspend হয়েছে`)}>হ্যাঁ, suspend করুন</button>
                  ) : (
                    <button className="btn sure" onClick={() => void change("DELETE", "devices", "সব ডিভাইস রিসেট হয়েছে")}>হ্যাঁ, রিসেট করুন</button>
                  )}
                </div>
              </div>
            ) : (
              <div className="acts">
                <a className="btn" href={`#/queries?tenant=${encodeURIComponent(code)}`}>সব query</a>
                {devices.length > 0 && <button className="btn" disabled={work.isBusy} onClick={() => setSure("reset")}>সব রিসেট</button>}
                {data.status === "suspended" ? (
                  <button className="btn go" disabled={work.isBusy} onClick={() => void change("POST", "unsuspend", `${code} আবার চালু`)}>আবার চালু</button>
                ) : (
                  <button className="btn kill" disabled={work.isBusy} onClick={() => setSure("suspend")}>Suspend</button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
