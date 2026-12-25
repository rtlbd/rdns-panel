// One of the figures over time, as bars from zero.

import { useLayoutEffect, useRef, useState } from "react";
import type { Point, Stats } from "./api";
import { clock, day, ms, share } from "./format";

export type Metric = "queries" | "blocked" | "cached" | "average_ms";

type Bin = Point & { seconds: number };

/** Several periods as one, if there is no room for each. */
function join(bins: Bin[]): Bin {
  const sum = (field: "queries" | "blocked" | "rate_limited" | "errors" | "cached" | "seconds") => bins.reduce((all, bin) => all + bin[field], 0);
  const timed = bins.filter((bin) => bin.average_ms !== null);
  const weight = timed.reduce((all, bin) => all + bin.queries, 0);
  return {
    time: bins[0]!.time,
    seconds: sum("seconds"),
    queries: sum("queries"),
    blocked: sum("blocked"),
    rate_limited: sum("rate_limited"),
    errors: sum("errors"),
    cached: sum("cached"),
    average_ms: weight ? timed.reduce((all, bin) => all + bin.average_ms! * bin.queries, 0) / weight : null,
  };
}

/** Round numbers from zero to at least `highest`. */
function ticks(highest: number): number[] {
  const rough = (highest || 1) / 3;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((times) => times * size >= rough)! * size;
  return Array.from({ length: Math.ceil((highest || 1) / step - 1e-9) + 1 }, (_, index) => index * step);
}

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const UNITS = [5, 10, 15, 20, 30, 60, 120, 180, 240, 360, 720].map((minutes) => minutes * MINUTE).concat([1, 2, 3, 5, 7].map((days) => days * DAY));

/** Round times, such as 14:00 or a day, with the first bar of each. */
function marks(bins: Bin[], isLong: boolean, most: number): { index: number; time: number }[] {
  const at = bins.map(({ time }) => Date.parse(time) - new Date(time).getTimezoneOffset() * MINUTE);
  const span = at.at(-1)! - at[0]!;
  const unit = UNITS.find((unit) => span / unit <= most && (!isLong || unit >= DAY)) ?? UNITS.at(-1)!;
  const nth = (index: number) => Math.floor(at[index]! / unit);
  return at.flatMap((local, index) => (index > 0 && nth(index) !== nth(index - 1) ? [{ index, time: Date.parse(bins[index]!.time) - (local % (isLong ? 1 : unit)) }] : []));
}

const number = (value: number) => value.toLocaleString("en", { maximumFractionDigits: value < 10 ? 1 : 0 });
const LEFT = 34;
const BELOW = 24;

export function Chart({ stats, metric }: { stats: Stats; metric: Metric }) {
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState<number | null>(null);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      setSize({ width, height });
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const step = stats.step_seconds;
  const end = Date.parse(stats.to);
  const start = stats.first ? Date.parse(stats.first) : 0;
  const known: Bin[] = stats.series
    .filter((point) => Date.parse(point.time) + step * 1000 > start)
    // The last one has only begun.
    .map((point) => ({ ...point, seconds: Math.max(Math.min(step, (end - Date.parse(point.time)) / 1000), 1) }));
  if (known.length > 1 && known.at(-1)!.seconds < step / 4) known.pop();
  const together = Math.max(1, Math.ceil((known.length * 5) / Math.max(width - LEFT, 200)));
  // Over weeks, day and night would only be noise.
  const isDaily = step * stats.series.length > 14 * 86_400;
  const date = (bin: Bin) => new Date(bin.time).toDateString();
  const groups: Bin[][] = [];
  known.forEach((bin, index) => {
    const isNew = isDaily ? !index || date(bin) !== date(known[index - 1]!) : (known.length - index) % together === 0;
    if (isNew || !index) groups.push([]);
    groups.at(-1)!.push(bin);
  });
  const bins = groups.map(join);

  const isRate = metric === "queries";
  // Small servers would only have zeros per second.
  const isBusy = Math.max(0, ...bins.map((bin) => bin.queries / bin.seconds)) >= 3;
  const [factor, unit] = isBusy ? [1, "সেকেন্ডে"] : [60, "মিনিটে"];
  const rate = (bin: Bin, queries = bin.queries) => (factor * queries) / bin.seconds;
  const value = (bin: Bin) =>
    isRate ? rate(bin) : metric === "average_ms" ? (bin.average_ms ?? 0) : (100 * bin[metric]) / Math.max(bin.queries, 1);
  const lines = ticks(Math.max(0, ...bins.map(value)));
  const top = lines.at(-1)!;
  const name = (tick: number) => `${number(tick)}${metric === "blocked" || metric === "cached" ? "%" : ""}`;

  const room = width - LEFT;
  const bottom = height - BELOW;
  const pitch = room / Math.max(bins.length, 1);
  const gap = pitch > 7 ? 2 : 1;
  const x = (index: number) => LEFT + index * pitch;
  const y = (amount: number) => bottom - (amount / top) * (bottom - 10);
  const last = bins.length - 1;
  const move = (to: number) => setActive(Math.min(Math.max(to, 0), last));
  const at = active === null ? null : Math.min(active, last);
  const bin = at === null ? undefined : bins[at];
  const isLong = step * stats.series.length > 90_000;

  const told = (one: Bin) =>
    metric === "average_ms" ? ms(one.average_ms) : isRate ? `${unit} ${number(rate(one))}` : share(one[metric], one.queries);
  const from = bin && Date.parse(bin.time);
  const when = from && isDaily ? day(from) : from && `${isLong ? `${day(from)}, ` : ""}${clock(from)} – ${clock(from + Math.round(bin!.seconds / 60) * 60_000)}`;
  return (
    <>
      <p className="read">
        {bin ? (
          <><b>{told(bin)}</b><span>{when}{isRate && `, block ${share(bin.blocked, bin.queries)}`}</span></>
        ) : isRate && bins.length > 0 ? (
          <><span>{isDaily ? "আজ" : "এখন"}</span><b>{told(bins[last]!)}</b></>
        ) : (
          <span>{metric === "average_ms" ? "উত্তর দিতে গড়ে কত সময়" : "মোট query-র কত ভাগ"}</span>
        )}
        {isRate && <span className="key"><i />চলেছে <i className="block" />Block</span>}
      </p>
      <div ref={box} className="chart">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            tabIndex={0}
            aria-label={`সময় ধরে হিসাব। ${bin ? `${when}: ${told(bin)}` : "তীর চিহ্নের key দিয়ে একেকটা সময় দেখুন।"}`}
            onPointerDown={(event) => move(position(event, pitch))}
            onPointerMove={(event) => move(position(event, pitch))}
            onPointerLeave={() => setActive(null)}
            onPointerCancel={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
              if (!by) return;
              event.preventDefault();
              move((at ?? last + (by < 0 ? 1 : 0)) + by);
            }}
          >
            {lines.map((tick) => (
              <g key={tick}>
                <line x1={LEFT} x2={width} y1={y(tick)} y2={y(tick)} />
                <text x={LEFT - 8} y={y(tick) + 4} textAnchor="end">{name(tick)}</text>
              </g>
            ))}
            {at !== null && <rect className="at" x={x(at)} y={0} width={pitch} height={bottom} />}
            {bins.map((one, index) => {
              const [high, low] = [y(value(one)), isRate ? y(rate(one, one.blocked)) : bottom];
              const bar = { x: x(index) + gap / 2, width: Math.max(pitch - gap, 1) };
              return (
                <g key={one.time}>
                  <rect className={metric === "blocked" ? "block" : "bar"} {...bar} y={high} height={Math.max(low - high - (isRate && bottom - low > 1 ? 1 : 0), 0)} />
                  {isRate && <rect className="block" {...bar} y={low} height={bottom - low} />}
                </g>
              );
            })}
            {bins.length > 1 && marks(bins, isLong, room / 70).filter(({ index }) => x(index) < width - 74).map(({ index, time }) => (
              <text key={index} x={x(index)} y={height - 4}>{isLong ? day(time) : clock(time)}</text>
            ))}
            <text x={width} y={height - 4} textAnchor="end">এখন</text>
          </svg>
        )}
      </div>
    </>
  );
}

const position = (event: React.PointerEvent<SVGSVGElement>, pitch: number) =>
  Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - LEFT) / pitch);
