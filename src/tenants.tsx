import { useState } from "react";
import { useEach, type Answer, type ServerStatus, type Tenant as Row, type TenantDetails, type TenantStatus } from "./api";
import { Differences, everywhere, everyServer, onAll, only, orGone, Unseen, type Difference } from "./both";
import { ago, count, duration, plural } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
import { Go, Problem, say, Sheet, Tabs, TENANT, useWork } from "./parts";
import { nameOf, send, type Server } from "./server";
import { replace, useKept } from "./way";

const STATUSES: [TenantStatus | "", string][] = [["", t("সব", "All")], ...(Object.entries(TENANT) as [TenantStatus, string][])];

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
  removeText: t("আবার চালু", "Unsuspend"),
});

export function Tenants({ search }: { search: string }) {
  const { all: answers, here, isReady, reload } = useEach<{ tenants: Row[] }>("tenants", 10);
  const servers = useEach<ServerStatus>("status", 60);
  const places = servers.all.find(({ data }) => data?.device_lock)?.data?.device_lock?.devices ?? null;
  const [text, setText] = useKept("text", "");
  const [status, setStatus] = useKept<TenantStatus | "">("status", "");
  const asked = new URLSearchParams(search).get("code");
  const [open, setOpen] = useKept("open", asked);
  const close = () => {
    setOpen(null);
    if (asked) replace("#/tenants");
  };
  const work = useWork();
  if (isReady && here.length === 0) return <><div className="top"><h1>{t("Tenant", "Tenants")}</h1></div><p className="empty">{t("সার্ভারের কনফিগে [tenants] নেই।", "The configuration of the server has no [tenants].")}</p></>;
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
    work.run(() => everywhere({ text: t("তালিকা আনা হয়েছে", "The list is up to date"), work: (to) => send("POST", "tenants/refresh", undefined, to), isUnseen: true, onChange: reload }));
  return (
    <>
      <div className="top">
        <h1>{t("Tenant", "Tenants")}</h1>
        {data && <span className="live">{t("এখন যুক্ত", "Connected now")} {count(all.filter((tenant) => tenant.connections > 0).length)}</span>}
        <button className="btn short" aria-label={t("তালিকা আবার আনুন", "Load the list again")} disabled={work.isBusy} onClick={() => void refresh()}><Icon name="refresh" />{t("আবার আনুন", "Load again")}</button>
      </div>
      <Unseen answers={here} />
      <Problem error={work.error ?? (answers.length === 1 ? answers[0]!.error : null)} />
      <Differences title={t(`${count(differences.length)}টা tenant শুধু এক সার্ভারে suspended`, `${plural(differences.length, "tenant is", "tenants are")} suspended on one server only`)} all={differences.map(different)} onChange={reload} />
      <div className="tools">
        <input className="f" type="search" placeholder={t("কোড দিয়ে খুঁজুন", "Search by code")} aria-label={t("খুঁজুন", "Search")} autoCapitalize="off" value={text} onChange={(event) => setText(event.target.value)} />
        <Tabs label={t("কোন tenant", "Which tenants")} value={status} options={STATUSES} counts={counts} onChange={setStatus} />
      </div>
      {found.length > 0 && (
        <div className="panel table tenants">
          <div className="head" aria-hidden="true"><span>{t("কোড", "Code")}</span><span>{t("অবস্থা", "Status")}</span><span>{t("সংযোগ", "Connections")}</span><span>{t("ডিভাইস", "Devices")}</span></div>
          <ul>
          {/* Drawing thousands takes too long, and nobody reads them. */}
          {found.slice(0, 200).map((tenant) => (
            <li key={tenant.code}>
              <button className="line" onClick={() => setOpen(tenant.code)}>
                <b className="name">{tenant.code}</b>
                <span className={`pill ${tenant.status}`}>{TENANT[tenant.status]}</span>
                <span className="who">{isDifferent(tenant) ? <span className="only-on">{only(tenant.has)}</span> : tenant.connections ? t(`${count(tenant.connections)}টা সংযোগ`, `${plural(tenant.connections, "connection", "connections")}`) : t("যুক্ত নেই", "Not connected")}</span>
                {tenant.devices !== null && <Places used={tenant.devices} all={places} />}
              </button>
            </li>
          ))}
          </ul>
        </div>
      )}
      {found.length > 200 && <p className="note">{t(<>আরও {count(found.length - 200)}টা আছে, কোড লিখে খুঁজুন</>, <>{count(found.length - 200)} more, type a code to find them</>)}</p>}
      {data && found.length === 0 && <p className="empty">{t("এমন কোনো tenant নেই।", "No such tenant.")}</p>}
      {open && <Tenant key={open} code={open} isPlace={open === asked} places={places} onClose={close} onChange={reload} />}
    </>
  );
}

const Places = ({ used, all }: { used: number; all: number | null }) => (
  <span className="places">
    {all !== null && all <= 10 && <span className="pips" aria-hidden="true">{Array.from({ length: all }, (_, index) => <i key={index} className={index < used ? "on" : ""} />)}</span>}
    {count(used)}{all !== null && `/${count(all)}`}
  </span>
);

function Tenant(props: { code: string; isPlace: boolean; places: number | null; onClose: () => void; onChange: () => void }) {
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
    void work.run(() => everywhere({ text: isSuspended ? t(`${code} suspend হয়েছে`, `${code} is suspended`) : t(`${code} আবার চালু`, `${code} is active again`), work: setSuspended(code, isSuspended), onChange }));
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
    <Sheet over="Tenant code" title={code} isPlace={props.isPlace} onClose={props.onClose}>
      <Problem error={work.error ?? (known.length === 0 ? (all.find(({ error }) => error)?.error ?? null) : null)} />
      {data && (
        <>
          {all.length < 2 ? <span className={`pill ${data.status}`}>{TENANT[data.status]}</span> : (
            <ul className="rows each">
              {all.map(({ server, data, brief }) => (
                <li key={server.url} className="row small">
                  <Icon name="server" />
                  <span className="text"><b>{nameOf(server.url)}</b><small>{data ? (data.connections.length ? t(`${count(data.connections.length)}টা সংযোগ`, `${plural(data.connections.length, "connection", "connections")}`) : t("যুক্ত নেই", "Not connected")) : brief || t("দেখা হচ্ছে", "Looking")}</small></span>
                  {data && <span className={`pill ${data.status}`}>{TENANT[data.status]}</span>}
                </li>
              ))}
            </ul>
          )}
          <div className="why-not"><Go icon="help" href={`#/diagnose?code=${encodeURIComponent(code)}`} title={t("কেন চলছে না", "Why it doesn't work")} note={t("মেয়াদ, ban, ডিভাইস, DNS, proxy", "Subscription, ban, devices, DNS, proxy")} /></div>
          {data.devices && (
            <>
              <h2 className="sub">{t("ডিভাইস", "Devices")} <span className="soft">{devices.length}{places !== null && `/${places}`}</span></h2>
              <ul className="rows">
                {devices.map((device) => (
                  <li key={device.id} className="row">
                    <Icon name="device" />
                    <span className="text">
                      <b><a href={`#/client?ip=${encodeURIComponent(device.ip)}`}>{device.ip}</a></b>
                      <small>{device.expires_in === null ? t(`${count(device.connections)}টা সংযোগ`, `${plural(device.connections, "connection", "connections")}`) : t(`যুক্ত নেই, ${duration(Math.max(device.expires_in, 60))} পর জায়গা খালি হবে`, `Not connected, its place is free in ${duration(Math.max(device.expires_in, 60))}`)}</small>
                    </span>
                    <button className="btn" disabled={work.isBusy} aria-label={t(`${device.ip} সরান`, `Remove ${device.ip}`)} onClick={() => void remove(`devices/${encodeURIComponent(device.id)}`, t("ডিভাইস সরানো হয়েছে", "The device is removed"))}>{t("সরান", "Remove")}</button>
                  </li>
                ))}
                {devices.length === 0 && <li className="empty">{t("এখন কোনো ডিভাইস নেই", "No devices at the moment")}</li>}
              </ul>
            </>
          )}
          {/* Devices show the same, if they are counted. */}
          {!data.devices && (
            <>
              <h2 className="sub">{t("খোলা সংযোগ", "Open connections")} <span className="soft">{connections.length}</span></h2>
              <ul className="rows">
                {connections.slice(0, 20).map((connection, index) => (
                  <li key={index} className="row small">
                    <span className="text"><b>{connection.ip}</b><small>{connection.listener}, {ago(connection.since)}</small></span>
                  </li>
                ))}
                {connections.length === 0 && <li className="empty">{t("এখন যুক্ত নেই", "Not connected at the moment")}</li>}
              </ul>
            </>
          )}
          <div className="foot">
            {sure ? (
              <div role="alert" ref={(element) => element?.scrollIntoView({ block: "end" })}>
                <p className="why">
                  {sure === "suspend"
                    ? t(`${all.length > 1 ? `${everyServer(all.length)} হবে। ` : ""}এর ${count(total)}টা খোলা সংযোগ এখনই কাটা হবে, আর নতুন করে যুক্ত হতে পারবে না।`, `${all.length > 1 ? `This happens ${everyServer(all.length)}. ` : ""}${plural(total, "open connection is", "open connections are")} closed at once, and no new ones get in.`)
                    : t(`${devices.length}টা জায়গা খালি হবে। চালু ডিভাইস নিজে থেকে আবার যুক্ত হবে।`, `${plural(devices.length, "place gets", "places get")} free. Devices in use connect again by themselves.`)}
                </p>
                <div className="acts">
                  <button className="btn" onClick={() => setSure(null)}>{t("থাক", "Cancel")}</button>
                  {sure === "suspend" ? (
                    <button className="btn sure" onClick={() => suspend(true)}>{t("হ্যাঁ, suspend করুন", "Yes, suspend")}</button>
                  ) : (
                    <button className="btn sure" onClick={() => void remove("devices", t("সব ডিভাইস রিসেট হয়েছে", "All devices are reset"))}>{t("হ্যাঁ, রিসেট করুন", "Yes, reset")}</button>
                  )}
                </div>
              </div>
            ) : (
              <div className="acts">
                <a className="btn" href={`#/queries?tenant=${encodeURIComponent(code)}`}>{t("সব query", "All queries")}</a>
                {devices.length > 0 && <button className="btn" disabled={work.isBusy} onClick={() => setSure("reset")}>{t("সব রিসেট", "Reset all")}</button>}
                {suspended.length > 0 && <button className="btn go" disabled={work.isBusy} onClick={() => suspend(false)}>{t("আবার চালু", "Unsuspend")}</button>}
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
