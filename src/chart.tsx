// Queries over time, as columns that are split by what became of them.

import { useLayoutEffect, useRef, useState } from "react";
import type { Point, Status } from "./api";
import { clock, count, day, short } from "./format";
import { STATUS } from "./parts";

/** From the bottom up. */
const SERIES: Status[] = ["allowed", "blocked", "rate_limited", "error"];
const HEIGHT = 240;
const MARGIN = { top: 10, right: 4, bottom: 24, left: 44 };
/** A narrower column with its gap can't be seen well. */
const MIN_SLOT = 7;

interface Column {
  from: number;
  to: number;
  values: Record<Status, number>;
  all: number;
}

function columns(points: Point[], step: number, most: number): Column[] {
  const size = [1, 2, 3, 6, 12, 24].find((size) => points.length / size <= most) ?? 24;
  const groups = new Map<number, Column>();
  for (const point of points) {
    const time = Date.parse(point.time);
    const length = size * step * 1000;
    // At round times, whatever the first point is.
    const from = Math.floor(time / length) * length;
    const column = groups.get(from) ?? {
      from,
      to: from + length,
      values: { allowed: 0, blocked: 0, rate_limited: 0, error: 0 },
      all: 0,
    };
    const { queries, blocked, rate_limited, errors } = point;
    column.values.allowed += queries - blocked - rate_limited - errors;
    column.values.blocked += blocked;
    column.values.rate_limited += rate_limited;
    column.values.error += errors;
    column.all += queries;
    groups.set(from, column);
  }
  return [...groups.values()];
}

/** Round numbers up to at least `most`. */
function ticks(most: number): number[] {
  const rough = Math.max(most, 4) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough && Number.isInteger(n)) ?? 10 * power;
  const result = [0];
  while (result.at(-1)! < most) result.push(result.length * step);
  return result;
}

/** The columns that start at a round local time, at most `most` of them. */
function labelled(data: Column[], most: number): number[] {
  const minutes = data.map(({ from }) => new Date(from).getHours() * 60 + new Date(from).getMinutes());
  for (const every of [5, 10, 15, 30, 60, 120, 180, 240, 360, 720]) {
    const found = minutes.flatMap((minute, index) => (minute % every === 0 ? [index] : []));
    // The first and last have no room for half of a label.
    const fitting = found.filter((index) => index > 0 && index < data.length * 0.98);
    if (fitting.length <= most) return fitting;
  }
  return [];
}

export function QueryChart({ points, step }: { points: Point[]; step: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [isTable, setTable] = useState(false);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const inner = Math.max(width - MARGIN.left - MARGIN.right, 1);
  const data = columns(points, step, inner / MIN_SLOT);
  const scale = ticks(Math.max(...data.map((column) => column.all)));
  const top = scale.at(-1)!;
  const plot = HEIGHT - MARGIN.top - MARGIN.bottom;
  const y = (value: number) => MARGIN.top + plot * (1 - value / top);
  const slot = inner / data.length;
  const bar = Math.min(slot - 2, 24);
  const x = (index: number) => MARGIN.left + slot * index + (slot - bar) / 2;
  const labels = labelled(data, inner / 64);
  const selected = active === null ? undefined : data[active];
  const period = (column: Column) => `${clock(column.from)} – ${clock(column.to)}`;

  return (
    <>
      <div className="legend">
        {SERIES.map((status) => (
          <span key={status}>
            <i className={`swatch ${status}`} />
            {STATUS[status]}
          </span>
        ))}
        <button className="plain" onClick={() => setTable(!isTable)}>
          {isTable ? "Show chart" : "Show table"}
        </button>
      </div>
      <div ref={box} className="chart">
        {isTable ? (
          <div className="scroll tall">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  {SERIES.map((status) => <th key={status} className="number">{STATUS[status]}</th>)}
                  <th className="number">All</th>
                </tr>
              </thead>
              <tbody>
                {data.toReversed().map((column) => (
                  <tr key={column.from}>
                    <td>{period(column)}</td>
                    {SERIES.map((status) => <td key={status} className="number">{count(column.values[status])}</td>)}
                    <td className="number">{count(column.all)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          width > 0 && (
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              aria-label="Queries over time. Use the arrow keys to read the values."
              tabIndex={0}
              onPointerMove={(event) => {
                const at = event.clientX - event.currentTarget.getBoundingClientRect().left - MARGIN.left;
                setActive(Math.min(Math.max(Math.floor(at / slot), 0), data.length - 1));
              }}
              onPointerLeave={() => setActive(null)}
              onBlur={() => setActive(null)}
              onKeyDown={(event) => {
                const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
                if (!move) return;
                event.preventDefault();
                setActive((old) => Math.min(Math.max((old ?? data.length) + move, 0), data.length - 1));
              }}
            >
              {scale.map((value) => (
                <g key={value}>
                  <line className={value ? "grid" : "axis"} x1={MARGIN.left} x2={width - MARGIN.right} y1={y(value)} y2={y(value)} />
                  <text x={MARGIN.left - 8} y={y(value) + 4} textAnchor="end">{top < 10_000 ? count(value) : short(value)}</text>
                </g>
              ))}
              {selected && <rect className="cursor" x={MARGIN.left + slot * active!} y={MARGIN.top} width={slot} height={plot} />}
              {data.map((column, index) => <Stack key={column.from} column={column} x={x(index)} width={bar} y={y} />)}
              {labels.map((index) => (
                <text key={index} x={MARGIN.left + slot * index} y={HEIGHT - 6} textAnchor="middle">
                  {clock(data[index]!.from)}
                </text>
              ))}
            </svg>
          )
        )}
        {selected && !isTable && (
          <div
            className="tooltip"
            role="status"
            style={{ left: Math.min(Math.max(x(active!) + bar / 2, 90), width - 90) }}
          >
            <p>{day(new Date(selected.from).toISOString())}, {period(selected)}</p>
            {SERIES.toReversed().map((status) => (
              <div key={status}>
                <i className={`key ${status}`} />
                <b>{count(selected.values[status])}</b> {STATUS[status].toLowerCase()}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function Stack(props: { column: Column; x: number; width: number; y: (value: number) => number }) {
  const { column, x, width, y } = props;
  const parts = SERIES.filter((status) => column.values[status] > 0);
  let sum = 0;
  return parts.map((status, index) => {
    const bottom = y(sum) - (index ? 2 : 0);
    sum += column.values[status];
    // Even a few should be seen.
    const height = Math.max(bottom - y(sum), 1);
    const radius = index === parts.length - 1 ? Math.min(4, width / 2, height) : 0;
    const path =
      `M${x},${bottom}v${radius - height}q0,${-radius} ${radius},${-radius}` +
      `h${width - 2 * radius}q${radius},0 ${radius},${radius}v${height - radius}z`;
    return <path key={status} className={status} d={path} />;
  });
}
