import { useEffect, useRef, useState } from "react";
import { useQueries, type Query, type Status } from "./api";
import { clock, count, day, isAddress, ms, plural } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
import { Name, Pill, Problem, say, Sheet, STATUS, Tabs, useWork } from "./parts";
import { send } from "./server";
import { replace, useKept } from "./way";

const RESULTS: [Status | "", string][] = [["", t("সব", "All")], ...(Object.entries(STATUS) as [Status, string][])];

export function Queries({ search }: { search: string }) {
  const filter = new URLSearchParams(search);
  const [isLive, setLive] = useKept("live", true);
  const { queries, error, lost, more } = useQueries(search, isLive);
  const change = (values: Record<string, string>) => {
    const changed = new URLSearchParams(search);
    for (const [name, value] of Object.entries(values)) {
      if (value) changed.set(name, value);
      else changed.delete(name);
    }
    replace(`#/queries?${changed}`);
  };
  const status = (filter.get("status") ?? "") as Status | "";
  const text = filter.get("client") ?? filter.get("name") ?? "";
  return (
    <>
      <div className="top">
        <h1>{t("Query", "Queries")}</h1>
        <span className={isLive ? "live" : "live off"}>{isLive ? t("লাইভ", "Live") : t("থামানো", "Paused")}</span>
        <button className="btn" onClick={() => setLive(!isLive)}><Icon name={isLive ? "pause" : "play"} />{isLive ? t("থামান", "Pause") : t("চালু করুন", "Resume")}</button>
      </div>
      <div className="tools">
        <Search value={text} onChange={(text) => change(isAddress(text) ? { client: text, name: "" } : { name: text, client: "" })} />
        <Tabs label={t("কোন query", "Which queries")} value={status} options={RESULTS} onChange={(status) => change({ status })} />
      </div>
      {["tenant", "type"].some((field) => filter.get(field)) && (
        <div className="only">
          {[["tenant", "Tenant"], ["type", t("ধরন", "Type")]].map(([field, name]) => filter.get(field!) && (
            <button key={field} className="btn" aria-label={t(`${name} ${filter.get(field!)}, বাদ দিন`, `Remove ${name} ${filter.get(field!)}`)} onClick={() => change({ [field!]: "" })}>
              <span className="soft">{name}</span>{filter.get(field!)}<Icon name="close" />
            </button>
          ))}
        </div>
      )}
      {filter.get("client") && <a className="link" href={`#/client?ip=${encodeURIComponent(filter.get("client")!)}`}>{t(<>{filter.get("client")}-এর হিসাব ও ban</>, <>Numbers and ban of {filter.get("client")}</>)}</a>}
      <Problem error={error} />
      {lost > 0 && <p className="note">{t(<>এত দ্রুত আসছে যে {count(lost)}টা query দেখানো যায়নি।</>, <>They come so fast that {plural(lost, "query isn't", "queries aren't")} shown.</>)}</p>}
      {queries && queries.length > 0 && <QueryTable queries={queries} />}
      {queries?.length === 0 && (
        <p className="empty">{/^[\d.]+$/.test(text) ? t("এমন কিছু নেই। IP হলে পুরোটা লিখুন।", "Nothing found. Write the whole address of an IP.") : t("এমন কোনো query নেই।", "No such queries.")}</p>
      )}
      {more && <button className="btn more" onClick={() => (setLive(false), void more())}>{t("আরও পুরনো", "Older ones")}</button>}
    </>
  );
}

export function QueryTable({ queries }: { queries: Query[] }) {
  const [open, setOpen] = useKept<Query | null>("query", null);
  return (
    <>
      <div className="panel table queries">
        <div className="head" aria-hidden="true"><span>{t("কখন", "When")}</span><span>{t("নাম", "Name")}</span><span>{t("ধরন", "Type")}</span><span>{t("কে", "Who")}</span><span>{t("ফল", "Result")}</span><span>{t("কোথা থেকে", "From")}</span><span>{t("সময়", "Time")}</span></div>
        <ul>
          {queries.map((query) => (
            <li key={`${query.id} ${query.time}`}>
              <button className="line" onClick={() => setOpen(query)}>
                <span className="when">{when(query.time)}</span>
                <b className="name"><Name>{query.name}</Name></b>
                <span className="type">{query.type}</span>
                <span className="who">{query.tenant ?? query.client}</span>
                <Pill status={query.status} />
                <span className="by">{answeredBy(query)}</span>
                <span className="ms">{ms(query.elapsed_ms)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {open && <Details query={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Applies what is typed after a short while. */
function Search(props: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(props.value);
  useEffect(() => setText(props.value), [props.value]);
  const latest = useRef(props.onChange);
  latest.current = props.onChange;
  useEffect(() => {
    if (text.trim() === props.value) return;
    const timer = window.setTimeout(() => latest.current(text.trim()), 400);
    return () => window.clearTimeout(timer);
    // Not whenever it is drawn again, as new queries come all the time.
  }, [text, props.value]);
  return (
    <input
      type="search"
      className="f"
      placeholder={t("নাম বা IP দিয়ে খুঁজুন", "Search for a name or an IP")}
      aria-label={t("খুঁজুন", "Search")}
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
      if (rule) return rule.list ? t(`“${rule.list}” list-এ এই নাম আটকানো আছে।`, `The list “${rule.list}” blocks this name.`) : t("সার্ভারের একটা নিয়মে এই নাম আটকানো আছে।", "A rule of the server blocks this name.");
      if (source) return t(`${source} কোনো আসল ঠিকানা দেয়নি। আটকানো নামের বেলায় সার্ভার এমন উত্তর দেয়।`, `${source} gave no real address. Servers answer like this for blocked names.`);
      return t("সার্ভারের কনফিগে এমন query আটকানো আছে।", "The configuration of the server blocks such queries.");
    case "rate_limited":
      return t("যতটা পাঠানো যায়, এই client তার চেয়ে বেশি query পাঠিয়েছে।", "This client has sent more queries than it may.");
    case "error":
      return source && rcode ? t(`${source} থেকে ${rcode} এসেছে।`, `${source} answered ${rcode}.`) : t("কোনো upstream সার্ভার উত্তর দেয়নি।", "No upstream server answered.");
    case "allowed":
      if (rcode === "NXDOMAIN") return t(`${source ?? "এই সার্ভার"} বলছে, এমন কোনো নাম নেই।`, `${source ?? "This server"} says that there is no such name.`);
      if (cached) return t("উত্তর cache-এ ছিল, তাই বাইরে যেতে হয়নি।", "The answer was in the cache, so nobody had to be asked.");
      return source ? t(`${source} উত্তর দিয়েছে।`, `${source} answered.`) : t("উত্তরটা এই সার্ভারেরই জানা।", "This server knows the answer itself.");
  }
}

function Details({ query, onClose }: { query: Query; onClose: () => void }) {
  const { rule, upstream } = query;
  const facts: [string, string | null | undefined][] = [
    [t("কে", "Who"), query.client],
    ["Tenant", query.tenant],
    [t("কখন", "When"), when(query.time)],
    [t("কত সময়ে", "Took"), ms(query.elapsed_ms)],
    [t("ধরন", "Type"), query.type],
    [t("উত্তর", "Answer"), query.rcode],
    ["Upstream", upstream && `${upstream.id}, ${ms(upstream.elapsed_ms)}`],
    [t("পথ", "Path"), query.listener],
    ["Group", rule?.group],
  ];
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
          <h2 className="sub">{t("যে উত্তর গেছে", "The answer")}</h2>
          <code className="lu">{query.answers.map((answer, index) => <span key={index}>{answer}</span>)}</code>
        </>
      )}
      <div className="foot">
        <div className="acts">
          <a className="btn" href={`#/queries?name=${encodeURIComponent(query.name)}`}>{t("এই নামের সব", "All of this name")}</a>
          <a className="btn" href={`#/client?ip=${encodeURIComponent(query.client)}`}>{t("এই client", "This client")}</a>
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
      say(kind === "block" ? t(`${name} সবার জন্য বন্ধ`, `${name} is blocked for everyone`) : t(`${name} সবার জন্য খোলা`, `${name} is open for everyone`), () => send("DELETE", `names/${encodeURIComponent(name)}`));
      onDone();
    });
  return (
    <>
      <div className="acts">
        <button className={kind === "block" ? "btn kill" : "btn go"} disabled={isBusy} onClick={() => void decide()}>
          {kind === "block" ? t("নামটা block করুন", "Block this name") : t("নামটা allow করুন", "Allow this name")}
        </button>
      </div>
      <Problem error={error} />
    </>
  );
}
