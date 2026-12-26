import { useEffect, useState } from "react";
import { useEach, type Answer, type ServerStatus, type Tenant as Row, type TenantDetails, type TenantStatus } from "./api";
import { Differences, everywhere, everyServer, onAll, only, orGone, Unseen, type Difference } from "./both";
import { ago, count, duration } from "./format";
import { Icon } from "./icons";
import { Go, Problem, say, Sheet, Tabs, TENANT, useWork } from "./parts";
import { nameOf, send, type Server } from "./server";

const STATUSES: [TenantStatus | "", string][] = [["", "সব"], ...(Object.entries(TENANT) as [TenantStatus, string][])];

const setSuspended = (code: string, isSuspended: boolean) => (to: Server) =>
  send("POST", `tenants/${code}/${isSuspended ? "suspend" : "unsuspend"}`, undefined, to);

/** The servers that serve it, and those that have suspended it */
type Shared = Row & { has: Server[]; lacks: Server[] };

/** The first one that counts devices comes first, since customers connect to it. */
const first = <T,>(answers: Answer<T>[], hasDevices: (data: T) => boolean) =>
  answers.filter(({ data }) => data).sort((a, b) => Number(hasDevices(b.data!)) - Number(hasDevices(a.data!)));

function shared(answers: Answer<{ tenants: Row[] }>[]): Shared[] {
  const found = new Map<string, Shared>();
  for (const { server, data } of first(answers, ({ tenants }) => tenants.some(({ devices }) => devices !== null))) {
    for (const tenant of data!.tenants) {
      const one = found.get(tenant.code) ?? { ...tenant, has: [], lacks: [] };
      (tenant.status === "suspended" ? one.has : one.lacks).push(server);
      // It doesn't work for the customer then.
      if (tenant.status === "suspended") one.status = "suspended";
      found.set(tenant.code, one);
    }
  }
  return [...found.values()];
}

const isDifferent = ({ has, lacks }: Shared) => has.length > 0 && lacks.length > 0;
const different = ({ code, has, lacks }: Shared): Difference => ({
  title: code,
  note: "Suspended",
  has,
  lacks,
  add: setSuspended(code, true),
  addText: onAll("suspend"),
  remove: setSuspended(code, false),
  removeText: "আবার চালু",
});

export function Tenants({ search }: { search: string }) {
  const { all: answers, here, isReady, reload } = useEach<{ tenants: Row[] }>("tenants", 10);
  const servers = useEach<ServerStatus>("status", 60);
  const places = servers.all.find(({ data }) => data?.device_lock)?.data?.device_lock?.devices ?? null;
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
  if (isReady && here.length === 0) return <><div className="top"><h1>Tenant</h1></div><p className="empty">সার্ভারের কনফিগে [tenants] নেই।</p></>;
  const data = here.some(({ data }) => data);
  const all = shared(here);
  const differences = all.filter(isDifferent);
  const wanted = text.trim().toLowerCase();
  const found = all
    .filter((tenant) => (!status || tenant.status === status) && tenant.code.includes(wanted))
    // Those that are here now come first.
    .sort((a, b) => Number(b.connections > 0) - Number(a.connections > 0));
  const counts = { "": all.length, active: 0, inactive: 0, suspended: 0 };
  for (const tenant of all) counts[tenant.status] += 1;
  const refresh = () =>
    work.run(() => everywhere({ text: "তালিকা আনা হয়েছে", work: (to) => send("POST", "tenants/refresh", undefined, to), isUnseen: true, onChange: reload }));
  return (
    <>
      <div className="top">
        <h1>Tenant</h1>
        {data && <span className="live">এখন যুক্ত {count(all.filter((tenant) => tenant.connections > 0).length)}</span>}
        <button className="btn short" aria-label="তালিকা আবার আনুন" disabled={work.isBusy} onClick={() => void refresh()}><Icon name="refresh" />আবার আনুন</button>
      </div>
      <Unseen answers={here} />
      <Problem error={work.error ?? (answers.length === 1 ? answers[0]!.error : null)} />
      <Differences title={`${count(differences.length)}টা tenant শুধু এক সার্ভারে suspended`} all={differences.map(different)} onChange={reload} />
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
                <span className="who">{isDifferent(tenant) ? <span className="only-on">{only(tenant.has)}</span> : tenant.connections ? `${count(tenant.connections)}টা সংযোগ` : "যুক্ত নেই"}</span>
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
  const { all, here, reload } = useEach<TenantDetails>(`tenants/${code}`, 5);
  const known = first(here, ({ devices }) => devices !== null);
  const main = known[0];
  const data = main?.data;
  const suspended = known.filter((one) => one.data!.status === "suspended");
  const [sure, setSure] = useState<"suspend" | "reset" | null>(null);
  const work = useWork();
  const onChange = () => (reload(), props.onChange());
  const suspend = (isSuspended: boolean) => {
    setSure(null);
    void work.run(() => everywhere({ text: isSuspended ? `${code} suspend হয়েছে` : `${code} আবার চালু`, work: setSuspended(code, isSuspended), onChange }));
  };
  /** Only one server counts them. */
  const remove = async (path: string, text: string) => {
    setSure(null);
    if (!(await work.run(() => orGone(send("DELETE", `tenants/${code}/${path}`, undefined, main!.server))))) return;
    say(text);
    onChange();
  };
  const total = known.reduce((sum, one) => sum + one.data!.connections.length, 0);
  const devices = data?.devices ?? [];
  const connections = data?.connections ?? [];
  return (
    <Sheet over="Tenant code" title={code} onClose={props.onClose}>
      <Problem error={work.error ?? (known.length === 0 ? (all.find(({ error }) => error)?.error ?? null) : null)} />
      {data && (
        <>
          {all.length < 2 ? <span className={`pill ${data.status}`}>{TENANT[data.status]}</span> : (
            <ul className="rows each">
              {all.map(({ server, data, brief }) => (
                <li key={server.url} className="row small">
                  <Icon name="server" />
                  <span className="text"><b>{nameOf(server.url)}</b><small>{data ? (data.connections.length ? `${count(data.connections.length)}টা সংযোগ` : "যুক্ত নেই") : brief || "দেখা হচ্ছে"}</small></span>
                  {data && <span className={`pill ${data.status}`}>{TENANT[data.status]}</span>}
                </li>
              ))}
            </ul>
          )}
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
                    <button className="btn" disabled={work.isBusy} aria-label={`${device.ip} সরান`} onClick={() => void remove(`devices/${encodeURIComponent(device.id)}`, "ডিভাইস সরানো হয়েছে")}>সরান</button>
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
                    ? `${all.length > 1 ? `${everyServer(all.length)} হবে। ` : ""}এর ${count(total)}টা খোলা সংযোগ এখনই কাটা হবে, আর নতুন করে যুক্ত হতে পারবে না।`
                    : `${devices.length}টা জায়গা খালি হবে। চালু ডিভাইস নিজে থেকে আবার যুক্ত হবে।`}
                </p>
                <div className="acts">
                  <button className="btn" onClick={() => setSure(null)}>থাক</button>
                  {sure === "suspend" ? (
                    <button className="btn sure" onClick={() => suspend(true)}>হ্যাঁ, suspend করুন</button>
                  ) : (
                    <button className="btn sure" onClick={() => void remove("devices", "সব ডিভাইস রিসেট হয়েছে")}>হ্যাঁ, রিসেট করুন</button>
                  )}
                </div>
              </div>
            ) : (
              <div className="acts">
                <a className="btn" href={`#/queries?tenant=${encodeURIComponent(code)}`}>সব query</a>
                {devices.length > 0 && <button className="btn" disabled={work.isBusy} onClick={() => setSure("reset")}>সব রিসেট</button>}
                {suspended.length > 0 && <button className="btn go" disabled={work.isBusy} onClick={() => suspend(false)}>আবার চালু</button>}
                {suspended.length < known.length && (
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
