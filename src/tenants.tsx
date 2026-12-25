import { useState } from "react";
import { useData, type Query, type Row, type Stats } from "./api";
import { ago, count, ms } from "./format";
import { Icon } from "./icons";
import { Go, Problem, Sheet } from "./parts";

const MOST = 100;

export function Tenants() {
  const { data, error } = useData<Stats>(`stats?hours=24&top=${MOST}`, 30);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const all = data?.top.tenants ?? [];
  const found = all.filter(({ value }) => value.toLowerCase().includes(text.trim().toLowerCase()));
  return (
    <>
      <div className="top">
        <div>
          <h1>Tenant</h1>
          <small className="soft">
            {all.length === MOST ? `গত 24 ঘণ্টায় সবচেয়ে সচল ${MOST}টা` : `গত 24 ঘণ্টায় ${all.length}টা সচল`}
          </small>
        </div>
      </div>
      <Problem error={error} />
      <input className="f" type="search" placeholder="কোড দিয়ে খুঁজুন" aria-label="খুঁজুন" autoCapitalize="off" value={text} onChange={(event) => setText(event.target.value)} />
      {found.length > 0 && (
        <ul className="list below">
          {found.map((row) => (
            <li key={row.value}>
              <Go title={row.value} note={`${count(row.count)}টা query`} onClick={() => setOpen(row)} />
            </li>
          ))}
        </ul>
      )}
      {data && found.length === 0 && (
        <p className="empty">{all.length ? "এমন কোনো tenant নেই।" : "গত 24 ঘণ্টায় কোনো tenant query পাঠায়নি।"}</p>
      )}
      {open && <Tenant row={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Tenant({ row, onClose }: { row: Row; onClose: () => void }) {
  const code = encodeURIComponent(row.value);
  const { data, error } = useData<{ queries: Query[] }>(`queries?limit=1000&tenant=${code}`, 10);
  // The latest first, so the first one of each is the last that it sent.
  const devices = new Map<string, { last: Query; count: number }>();
  for (const query of data?.queries ?? []) {
    const device = devices.get(query.client);
    if (device) device.count++;
    else devices.set(query.client, { last: query, count: 1 });
  }
  return (
    <Sheet over="Tenant code" title={row.value} onClose={onClose}>
      <dl className="kv">
        <div><dt>Query (24 ঘণ্টা)</dt><dd>{count(row.count)}</dd></div>
        <div><dt>গড় সময়</dt><dd>{ms(row.average_ms)}</dd></div>
      </dl>
      <h2 className="sub">কোন কোন IP থেকে</h2>
      <Problem error={error} />
      <ul className="rows">
        {[...devices].slice(0, 20).map(([client, { last, count: queries }]) => (
          <li key={client} className="row">
            <i className="ico"><Icon name="device" /></i>
            <span className="text">
              <b>{client}</b>
              <small>{last.listener}, {count(queries)}টা query, শেষটা {ago(last.time)}</small>
            </span>
          </li>
        ))}
        {data && devices.size === 0 && <li className="empty">মনে রাখা query-গুলোর মধ্যে এর কিছু নেই</li>}
      </ul>
      <div className="acts">
        <a className="btn go" href={`#/queries?tenant=${code}`}>এর সব query</a>
      </div>
    </Sheet>
  );
}
