// Queries over time, and the number of now or of the time that is pointed at.

import { useLayoutEffect, useRef, useState } from "react";
import type { Stats } from "./api";
import { clock, count, share } from "./format";

export function Traffic({ stats, isUp }: { stats: Stats; isUp: boolean }) {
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

  // The current period has only begun, so it would always look like a fall.
  const points = stats.series.length > 1 ? stats.series.slice(0, -1) : stats.series;
  const last = points.length - 1;
  const at = Math.min(active ?? last, last);
  const point = points[at]!;
  const most = Math.max(...points.map((point) => point.queries), 1);
  // Small servers would only have zeros per second.
  const [seconds, unit] = most / stats.step_seconds >= 3 ? [1, "সেকেন্ডে"] : [60, "মিনিটে"];
  const rate = (point.queries * seconds) / stats.step_seconds;

  const { width, height } = size;
  const bottom = height - 24;
  const x = (index: number) => 6 + (index / Math.max(last, 1)) * (width - 12);
  const y = (value: number) => bottom - 2 - (value / most) * (bottom - 12);
  const line = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(point.queries).toFixed(1)}`).join("");
  const move = (to: number) => setActive(Math.min(Math.max(to, 0), last));
  const from = Date.parse(point.time);
  return (
    <>
      <div className="now">
        <div>
          <span className="soft">প্রতি {unit} query</span>
          <b>{rate < 10 && rate > 0 ? rate.toFixed(1) : count(Math.round(rate))}</b>
        </div>
        <span className={`pill ${isUp ? "ok" : "error"}`}>{isUp ? "চালু" : "সাড়া নেই"}</span>
      </div>
      <div ref={box} className="chart">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            tabIndex={0}
            aria-label={`সময় ধরে query। ${clock(from)}-এ প্রতি ${unit} ${rate.toFixed(1)}। তীর চিহ্নের key দিয়ে অন্য সময় দেখুন।`}
            onPointerDown={(event) => move(position(event, width, last))}
            onPointerMove={(event) => move(position(event, width, last))}
            onPointerLeave={() => setActive(null)}
            onPointerCancel={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
              if (!step) return;
              event.preventDefault();
              move(at + step);
            }}
          >
            <path className="area" d={`${line}L${x(last)} ${bottom}L${x(0)} ${bottom}Z`} />
            <path className="line" d={line} />
            {active !== null && <line className="cursor" x1={x(at)} x2={x(at)} y1={4} y2={bottom} />}
            <circle cx={x(at)} cy={y(point.queries)} r="5" />
            <text x="4" y={height - 4}>
              {active === null
                ? clock(points[0]!.time)
                : `${clock(from)} – ${clock(from + stats.step_seconds * 1000)}, block ${share(point.blocked, point.queries)}`}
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
