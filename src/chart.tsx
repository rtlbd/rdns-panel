// Queries over time, and the number of now or of the time that is pointed at.

import { useLayoutEffect, useRef, useState } from "react";
import type { Point, Stats } from "./api";
import { clock, count, day, share } from "./format";

const STATES = { fine: "সব ঠিক আছে", up: "চালু", down: "সাড়া নেই" };

export function Traffic({ stats, state }: { stats: Stats; state: keyof typeof STATES }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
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
  const start = stats.first ? Date.parse(stats.first) : 0;
  const known = stats.series.filter((point) => Date.parse(point.time) + step * 1000 > start);
  // How long each period was. The last one has only begun.
  const seconds = (point: Point) => Math.min(step, (Date.parse(stats.to) - Date.parse(point.time)) / 1000);
  const isWhole = known.length > 0 && seconds(known.at(-1)!) >= step / 4;
  const points = known.length > 1 && !isWhole ? known.slice(0, -1) : known.length ? known : stats.series.slice(-1);
  const rates = points.map((point) => point.queries / Math.max(seconds(point), 1));
  const last = points.length - 1;
  const at = Math.min(active ?? last, last);
  const point = points[at]!;
  const highest = Math.max(...rates);
  const most = highest || 1;
  // Small servers would only have zeros per second.
  const [factor, unit] = highest >= 3 ? [1, "সেকেন্ডে"] : [60, "মিনিটে"];
  const rate = rates[at]! * factor;
  const isLong = Date.parse(stats.to) - Date.parse(points[0]!.time) > 20 * 3600_000;
  const label = (time: string | number) => (isLong ? day(time, step < 86400) : clock(time));

  const { width, height } = size;
  const bottom = height - 24;
  const x = (index: number) => 6 + (index / Math.max(last, 1)) * (width - 12);
  const y = (value: number) => bottom - 2 - (value / most) * (bottom - 12);
  const line = points.map((_, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(rates[index]!).toFixed(1)}`).join("");
  const move = (to: number) => setActive(Math.min(Math.max(to, 0), last));
  const from = Date.parse(point.time);
  return (
    <>
      <div className="now">
        <div>
          <span className="soft">প্রতি {unit} query</span>
          <b>{rate < 10 && rate > 0 ? rate.toFixed(1) : count(Math.round(rate))}</b>
        </div>
        <span className={`pill ${state === "down" ? "error" : "ok"}`}>{STATES[state]}</span>
      </div>
      <div ref={box} className="chart">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            tabIndex={0}
            aria-label={`সময় ধরে query। ${label(from)}-এ প্রতি ${unit} ${rate.toFixed(1)}। তীর চিহ্নের key দিয়ে অন্য সময় দেখুন।`}
            onPointerDown={(event) => move(position(event, width, last))}
            onPointerMove={(event) => move(position(event, width, last))}
            onPointerLeave={() => setActive(null)}
            onPointerCancel={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
              if (!by) return;
              event.preventDefault();
              move(at + by);
            }}
          >
            <path className="area" d={`${line}L${x(last)} ${bottom}L${x(0)} ${bottom}Z`} />
            <path className="line" d={line} />
            {active !== null && <line className="cursor" x1={x(at)} x2={x(at)} y1={4} y2={bottom} />}
            <circle cx={x(at)} cy={y(rates[at]!)} r="5" />
            <text x="4" y={height - 4}>
              {active === null
                ? label(points[0]!.time)
                : `${label(from)} – ${clock(from + step * 1000)}, block ${share(point.blocked, point.queries)}`}
            </text>
            <text x={width - 4} y={height - 4} textAnchor="end">এখন</text>
          </svg>
        )}
      </div>
    </>
  );
}

function position(event: React.PointerEvent<SVGSVGElement>, width: number, last: number): number {
  const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
  return Math.round(((at - 6) / (width - 12)) * last);
}
