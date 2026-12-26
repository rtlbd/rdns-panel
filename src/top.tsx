import type { Row, Stats } from "./api";
import { count, ms, share, short } from "./format";
import { t } from "./lang";
import { STATUS } from "./parts";
import { useKept } from "./way";

type Table = keyof Stats["top"] | "status";
/** What each value is a part of, and the page about it, up to the value. */
export type Tables = [Table, string, ("queries" | "blocked")?, string?][];
const SHOWN = 6;

function rowsOf(table: Table, { total, top }: Stats): Row[] {
  if (table !== "status") return top[table];
  const { queries, blocked, rate_limited, errors } = total;
  const results = { allowed: queries - blocked - rate_limited - errors, blocked, rate_limited, error: errors };
  return Object.entries(results).filter(([, count]) => count > 0).map(([value, count]) => ({ value, count, average_ms: null }));
}

/** Where most of the queries are, by one thing at a time. */
export function Top({ stats, tables }: { stats: Stats; tables: Tables }) {
  const [chosen, setChosen] = useKept(`${tables[0]![0]} table`, 0);
  const [isOpen, setOpen] = useKept(`${tables[0]![0]} open`, false);
  const [table, , whole = "queries", page] = tables[chosen]!;
  const rows = rowsOf(table, stats);
  const most = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="panel">
      <div className="pick" role="group" aria-label={t("কীসের তালিকা", "What to list")}>
        {tables.map(([one, name], index) => <button key={one} aria-pressed={index === chosen} onClick={() => setChosen(index)}>{name}</button>)}
      </div>
      {rows.length === 0 && <p className="empty">{t("এই সময়ে কিছু নেই", "Nothing in this time")}</p>}
      <ul className="bars">
        {rows.slice(0, isOpen ? undefined : SHOWN).map((row) => {
          const name = table === "status" ? STATUS[row.value as keyof typeof STATUS] : row.value;
          const content = (
            <>
              <i style={{ width: `${(100 * row.count) / most}%` }} />
              <span title={name}>{name}</span>
              {table === "upstreams" && <small>{ms(row.average_ms)}</small>}
              <b>{short(row.count)}</b>
              <small>{share(row.count, stats.total[whole])}</small>
            </>
          );
          return <li key={row.value}>{page ? <a href={`#/${page}=${encodeURIComponent(row.value)}`}>{content}</a> : <div>{content}</div>}</li>;
        })}
      </ul>
      {rows.length > SHOWN && <button className="link" onClick={() => setOpen(!isOpen)}>{isOpen ? t("কম দেখুন", "Show less") : t(`আরও ${count(rows.length - SHOWN)}টা`, `${count(rows.length - SHOWN)} more`)}</button>}
    </section>
  );
}
