import { useEffect, useState } from "react";
import { useQueries, type Query, type Status } from "./api";
import { clock, count, day, isAddress, ms } from "./format";
import { Icon } from "./icons";
import { Name, Pill, Problem, say, Sheet, STATUS, Tabs, useWork } from "./parts";
import { send } from "./server";

const RESULTS: [Status | "", string][] = [["", "সব"], ...(Object.entries(STATUS) as [Status, string][])];

export function Queries({ search }: { search: string }) {
  const filter = new URLSearchParams(search);
  const [isLive, setLive] = useState(true);
  const [open, setOpen] = useState<Query | null>(null);
  const { queries, error, lost, more } = useQueries(search, isLive);
  const change = (values: Record<string, string>) => {
    const changed = new URLSearchParams(search);
    for (const [name, value] of Object.entries(values)) {
      if (value) changed.set(name, value);
      else changed.delete(name);
    }
    window.location.replace(`#/queries?${changed}`);
  };
  const status = (filter.get("status") ?? "") as Status | "";
  const tenant = filter.get("tenant");
  const text = filter.get("client") ?? filter.get("name") ?? "";
  return (
    <>
      <div className="top">
        <div>
          <h1>Query</h1>
          <small className="soft">{isLive ? "নতুন query নিজে থেকেই আসছে" : "থামানো আছে"}</small>
        </div>
        <button className="round" aria-label={isLive ? "থামান" : "আবার চালু করুন"} onClick={() => setLive(!isLive)}>
          <Icon name={isLive ? "pause" : "play"} />
        </button>
      </div>
      <Search value={text} onChange={(text) => change(isAddress(text) ? { client: text, name: "" } : { name: text, client: "" })} />
      <Tabs label="কোন query" value={status} options={RESULTS} onChange={(status) => change({ status })} />
      {tenant && (
        <button className="btn only" aria-label={`শুধু ${tenant}, বাদ দিন`} onClick={() => change({ tenant: "" })}>শুধু {tenant}<Icon name="close" /></button>
      )}
      <Problem error={error} />
      {lost > 0 && <p className="problem">এত দ্রুত আসছে যে {count(lost)}টা query দেখানো যায়নি।</p>}
      {queries && queries.length > 0 && (
        <ul className="list">
          {queries.map((query) => (
            <li key={`${query.id} ${query.time}`}>
              <button className="row" onClick={() => setOpen(query)}>
                <span className="text">
                  <b><Name>{query.name}</Name></b>
                  <small>{when(query.time)}, {query.tenant ?? query.client}</small>
                </span>
                <small className="soft by">{answeredBy(query)}</small>
                {query.status !== "allowed" && <Pill status={query.status} />}
                <Icon name="go" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {queries?.length === 0 && (
        <p className="empty">{/^[\d.]+$/.test(text) ? "এমন কিছু নেই। IP হলে পুরোটা লিখুন।" : "এমন কোনো query নেই।"}</p>
      )}
      {more && <button className="btn more" onClick={() => (setLive(false), void more())}>আরও পুরনো</button>}
      {open && <Details query={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Applies what is typed after a short while. */
function Search(props: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(props.value);
  useEffect(() => setText(props.value), [props.value]);
  useEffect(() => {
    if (text.trim() === props.value) return;
    const timer = window.setTimeout(() => props.onChange(text.trim()), 400);
    return () => window.clearTimeout(timer);
  });
  return (
    <input
      type="search"
      className="f"
      placeholder="নাম বা IP দিয়ে খুঁজুন"
      aria-label="খুঁজুন"
      autoCapitalize="off"
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}

/** Queries can be from another day. */
function when(time: string): string {
  const isToday = new Date(time).toDateString() === new Date().toDateString();
  return isToday ? clock(time, true) : `${day(time)}, ${clock(time, true)}`;
}

function answeredBy({ status, rule, cached, upstream }: Query): string {
  if (status === "blocked" && rule) return rule.list ?? rule.group;
  if (upstream) return upstream.id;
  if (cached) return "cache";
  return "";
}

/** Why the query got this answer. */
function reason(query: Query): string {
  const { status, rule, cached, upstream, rcode } = query;
  const source = upstream?.id ?? (cached ? "cache" : null);
  switch (status) {
    case "blocked":
      if (rule) return rule.list ? `“${rule.list}” list-এ এই নাম আটকানো আছে।` : "সার্ভারের একটা নিয়মে এই নাম আটকানো আছে।";
      if (source) return `${source} কোনো আসল ঠিকানা দেয়নি। আটকানো নামের বেলায় সার্ভার এমন উত্তর দেয়।`;
      return "সার্ভারের কনফিগে এমন query আটকানো আছে।";
    case "rate_limited":
      return "যতটা পাঠানো যায়, এই client তার চেয়ে বেশি query পাঠিয়েছে।";
    case "error":
      return source && rcode ? `${source} থেকে ${rcode} এসেছে।` : "কোনো upstream সার্ভার উত্তর দেয়নি।";
    case "allowed":
      if (rcode === "NXDOMAIN") return `${source ?? "এই সার্ভার"} বলছে, এমন কোনো নাম নেই।`;
      if (cached) return "উত্তর cache-এ ছিল, তাই বাইরে যেতে হয়নি।";
      return source ? `${source} উত্তর দিয়েছে।` : "উত্তরটা এই সার্ভারেরই জানা।";
  }
}

function Details({ query, onClose }: { query: Query; onClose: () => void }) {
  const { rule, upstream } = query;
  const facts: [string, string | null | undefined][] = [
    ["কে", query.client],
    ["Tenant", query.tenant],
    ["কখন", when(query.time)],
    ["কত সময়ে", ms(query.elapsed_ms)],
    ["ধরন", query.type],
    ["উত্তর", query.rcode],
    ["Upstream", upstream && `${upstream.id}, ${ms(upstream.elapsed_ms)}`],
    ["পথ", query.listener],
    ["Group", rule?.group],
  ];
  const link = (field: string, value: string) => `#/queries?${field}=${encodeURIComponent(value)}`;
  return (
    <Sheet over="Query" title={query.name} onClose={onClose}>
      <Pill status={query.status} />
      <p className="why">{reason(query)}</p>
      {rule?.rule && <code className="lu">{rule.rule}</code>}
      <dl className="kv">
        {facts.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>
      {query.answers.length > 0 && (
        <>
          <h2 className="sub">যে উত্তর গেছে</h2>
          <code className="lu">{query.answers.map((answer, index) => <span key={index}>{answer}</span>)}</code>
        </>
      )}
      <div className="foot">
        <div className="acts">
          <a className="btn" href={link("name", query.name)} onClick={onClose}>এই নামের সব</a>
          <a className="btn" href={link("client", query.client)} onClick={onClose}>এই client-এর সব</a>
        </div>
        <Decide query={query} onDone={onClose} />
      </div>
    </Sheet>
  );
}

/** Blocks or allows the name for everyone, if the server has a list for it. */
function Decide({ query, onDone }: { query: Query; onDone: () => void }) {
  const { error, isBusy, run } = useWork();
  if (!query.name.includes(".")) return null;
  const kind = query.status === "blocked" ? "allow" : "block";
  const decide = () =>
    run(async () => {
      const { name } = await send<{ name: string }>("POST", "names", { name: query.name, kind });
      say(kind === "block" ? `${name} সবার জন্য বন্ধ` : `${name} সবার জন্য খোলা`, () => send("DELETE", `names/${encodeURIComponent(name)}`));
      onDone();
    });
  return (
    <>
      <div className="acts">
        <button className={kind === "block" ? "btn kill" : "btn go"} disabled={isBusy} onClick={() => void decide()}>
          {kind === "block" ? "নামটা block করুন" : "নামটা allow করুন"}
        </button>
      </div>
      <Problem error={error} />
    </>
  );
}
