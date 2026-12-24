import { Fragment, useEffect, useState } from "react";
import { useQueries, type Query, type Status } from "./api";
import { clock, count, day, ms } from "./format";
import { Problem, STATUS, StatusLabel } from "./parts";

const FIELDS = [["name", "Part of a name"], ["client", "Client address"], ["type", "Type"]] as const;

export function Queries({ search }: { search: string }) {
  const filter = new URLSearchParams(search);
  const [isLive, setLive] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const { queries, error, lost, more } = useQueries(search, isLive);
  const set = (name: string, value: string) => {
    const changed = new URLSearchParams(search);
    if (value) changed.set(name, value);
    else changed.delete(name);
    window.location.replace(`#/queries?${changed}`);
  };
  const tenant = filter.get("tenant");
  return (
    <>
      <div className="title">
        <h1>Queries</h1>
        <button className="live" aria-pressed={isLive} onClick={() => setLive(!isLive)}>
          <i />
          {isLive ? "Live" : "Paused"}
        </button>
      </div>
      <div className="filters">
        {FIELDS.map(([name, label]) => (
          <Field key={name} name={name} label={label} value={filter.get(name) ?? ""} onChange={(value) => set(name, value)} />
        ))}
        <select aria-label="Status" value={filter.get("status") ?? ""} onChange={(event) => set("status", event.target.value)}>
          <option value="">Every status</option>
          {(Object.keys(STATUS) as Status[]).map((status) => <option key={status} value={status}>{STATUS[status]}</option>)}
        </select>
        {tenant && <button onClick={() => set("tenant", "")}>Tenant {tenant} ✕</button>}
        {search && <a href="#/queries">Clear</a>}
      </div>
      <Problem error={error} />
      {lost > 0 && <p className="problem">{count(lost)} queries came too fast to show them.</p>}
      <section className="card log">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Name</th>
              <th>Client</th>
              <th>Status</th>
              <th>Answered by</th>
              <th className="number">Duration</th>
            </tr>
          </thead>
          <tbody>
            {queries?.map((query) => {
              const key = `${query.id} ${query.time}`;
              const toggle = () => setOpen(open === key ? null : key);
              return (
                <Fragment key={key}>
                  <tr className={open === key ? "open row" : "row"} onClick={toggle}>
                    <td className="time">{clock(query.time, true)}</td>
                    <td className="name">
                      <button className="plain" aria-expanded={open === key} title={query.name} onClick={(event) => (event.stopPropagation(), toggle())}>
                        {query.name}
                      </button>
                      <small>{query.type}</small>
                    </td>
                    <td className="client">{query.client}</td>
                    <td><StatusLabel status={query.status} /></td>
                    <td className="muted by">{answeredBy(query)}</td>
                    <td className="number duration">{ms(query.elapsed_ms)}</td>
                  </tr>
                  {open === key && <tr className="details"><td colSpan={6}><Details query={query} /></td></tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {queries?.length === 0 && <p className="empty">No queries {search ? "match these filters" : "yet"}</p>}
        {more && <button className="more" onClick={() => (setLive(false), void more())}>Load older queries</button>}
      </section>
    </>
  );
}

/** Applies what is typed after a short while. */
function Field(props: { name: string; label: string; value: string; onChange: (value: string) => void }) {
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
      className={props.name}
      placeholder={props.label}
      aria-label={props.label}
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}

function answeredBy({ status, rule, cached, upstream }: Query): string {
  if (status === "blocked" && rule) return rule.list ?? rule.group;
  if (upstream) return upstream.id;
  if (cached) return "Cache";
  return status === "error" ? "–" : "This server";
}

/** Why the query got this answer. */
function reason(query: Query): string {
  const { status, rule, cached, upstream, rcode } = query;
  const source = upstream?.id ?? (cached ? "the cache" : null);
  switch (status) {
    case "blocked":
      if (rule) return "A rule of a list blocks this name.";
      if (source) return `The answer from ${source} has no real address, which is how servers block names.`;
      return "The configuration of this server refuses such queries.";
    case "rate_limited":
      return "The client sent more queries than it may.";
    case "error":
      return source && rcode ? `${source} answered with ${rcode}.` : "No upstream server gave an answer.";
    case "allowed":
      if (rcode === "NXDOMAIN") return `The name doesn't exist, according to ${source ?? "this server"}.`;
      if (cached) return "The answer was in the cache.";
      return source ? `${source} answered.` : "This server knows the answer itself.";
  }
}

function Details({ query }: { query: Query }) {
  const { rule, upstream } = query;
  const facts: [string, string | null | undefined][] = [
    ["Rule", rule?.rule],
    ["List", rule?.list],
    ["Group", rule?.group],
    ["Cache", query.cached === null ? null : query.cached ? "Found" : "Not found"],
    ["Upstream server", upstream && `${upstream.id}, ${ms(upstream.elapsed_ms)}`],
    ["Response code", query.rcode],
    ["Tenant", query.tenant],
    ["Listener", query.listener],
    ["Time", `${day(query.time)}, ${clock(query.time, true)}`],
  ];
  return (
    <div className="explanation">
      <p>{reason(query)}</p>
      <dl>
        {facts.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        {query.answers.length > 0 && (
          <div className="answers"><dt>Answers</dt>{query.answers.map((answer, index) => <dd key={index}>{answer}</dd>)}</div>
        )}
      </dl>
      <nav>
        <a href={`#/queries?name=${encodeURIComponent(query.name)}`}>All queries for this name</a>
        <a href={`#/queries?client=${encodeURIComponent(query.client)}`}>All queries of this client</a>
      </nav>
    </div>
  );
}
