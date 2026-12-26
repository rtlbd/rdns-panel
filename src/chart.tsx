// Figures over time, as bars from zero.

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { clock, day } from "./format";
import { t } from "./lang";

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
function marks(bins: { time: string }[], isLong: boolean, most: number): { index: number; time: number }[] {
  const at = bins.map(({ time }) => Date.parse(time) - new Date(time).getTimezoneOffset() * MINUTE);
  const span = at.at(-1)! - at[0]!;
  const unit = UNITS.find((unit) => span / unit <= most && (!isLong || unit >= DAY)) ?? UNITS.at(-1)!;
  const nth = (index: number) => Math.floor(at[index]! / unit);
  return at.flatMap((local, index) => (index > 0 && nth(index) !== nth(index - 1) ? [{ index, time: Date.parse(bins[index]!.time) - (local % (isLong ? 1 : unit)) }] : []));
}

export const number = (value: number) => value.toLocaleString("en", { maximumFractionDigits: value < 10 ? 1 : 0 });
const LEFT = 34;
const BELOW = 24;

/** What is known of each period, the latest at the end. */
export interface Series<P> {
  step_seconds: number;
  series: P[];
  to: string;
  /** Nothing is known about the time before it. */
  first: string | null;
}
type Timed<P> = P & { time: string; seconds: number };

interface PlotProps<P> {
  data: Series<P>;
  /** Several periods as one, if there is no room for each. */
  join: (points: Timed<P>[]) => Omit<P, "time">;
  value: (point: Timed<P>) => number;
  /** How much of it is in the other colour, from below. */
  part?: ((point: Timed<P>) => number) | undefined;
  names?: [string, string] | undefined;
  isOrange?: boolean;
  /** Where the scale ends, if that doesn't depend on the values. */
  highest?: number | undefined;
  tick: (value: number) => string;
  tell: (point: Timed<P>) => string;
  more?: ((point: Timed<P>) => string) | undefined;
  /** For the time when nothing is pointed at, in place of the latest value. */
  about?: ReactNode;
}

export function Plot<P extends { time: string }>(props: PlotProps<P>) {
  const { data, value, part, tell } = props;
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

  const step = data.step_seconds;
  const end = Date.parse(data.to);
  const start = data.first ? Date.parse(data.first) : 0;
  const known: Timed<P>[] = data.series
    .filter((point) => Date.parse(point.time) + step * 1000 > start)
    // The last one has only begun.
    .map((point) => ({ ...point, seconds: Math.max(Math.min(step, (end - Date.parse(point.time)) / 1000), 1) }));
  if (known.length > 1 && known.at(-1)!.seconds < step / 4) known.pop();
  const together = Math.max(1, Math.ceil((known.length * 5) / Math.max(width - LEFT, 200)));
  // Over weeks, day and night would only be noise.
  const isDaily = step * data.series.length > 14 * 86_400;
  const date = (point: { time: string }) => new Date(point.time).toDateString();
  const groups: Timed<P>[][] = [];
  known.forEach((point, index) => {
    const isNew = isDaily ? !index || date(point) !== date(known[index - 1]!) : (known.length - index) % together === 0;
    if (isNew || !index) groups.push([]);
    groups.at(-1)!.push(point);
  });
  const bins = groups.map((points) => {
    const seconds = points.reduce((all, point) => all + point.seconds, 0);
    return { ...props.join(points), time: points[0]!.time, seconds } as Timed<P>;
  });

  const lines = ticks(props.highest ?? Math.max(0, ...bins.map(value)));
  const top = lines.at(-1)!;
  const room = width - LEFT;
  const bottom = height - BELOW;
  const pitch = room / Math.max(bins.length, 1);
  const gap = pitch > 7 ? 2 : 1;
  const x = (index: number) => LEFT + index * pitch;
  const y = (amount: number) => bottom - (Math.min(amount, top) / top) * (bottom - 10);
  const last = bins.length - 1;
  const move = (to: number) => setActive(Math.min(Math.max(to, 0), last));
  const at = active === null ? null : Math.min(active, last);
  const bin = at === null ? undefined : bins[at];
  const isLong = step * data.series.length > 90_000;
  const from = bin && Date.parse(bin.time);
  const when = from && isDaily ? day(from) : from && `${isLong ? `${day(from)}, ` : ""}${clock(from)} – ${clock(from + Math.round(bin!.seconds / 60) * 60_000)}`;
  return (
    <>
      <p className="read">
        {bin ? (
          <><b>{tell(bin)}</b><span>{when}{props.more && `, ${props.more(bin)}`}</span></>
        ) : props.about ? (
          <span>{props.about}</span>
        ) : bins.length > 0 && (
          <><span>{isDaily ? t("আজ", "Today") : t("এখন", "Now")}</span><b>{tell(bins[last]!)}</b></>
        )}
        {props.names && <span className="key"><i />{props.names[0]} <i className="block" />{props.names[1]}</span>}
      </p>
      <div ref={box} className="chart">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            tabIndex={0}
            aria-label={t(`সময় ধরে হিসাব। ${bin ? `${when}: ${tell(bin)}` : "তীর চিহ্নের key দিয়ে একেকটা সময় দেখুন।"}`, `Values over time. ${bin ? `${when}: ${tell(bin)}` : "Use the arrow keys to go through them."}`)}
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
                <text x={LEFT - 8} y={y(tick) + 4} textAnchor="end">{props.tick(tick)}</text>
              </g>
            ))}
            {at !== null && <rect className="at" x={x(at)} y={0} width={pitch} height={bottom} />}
            {bins.map((one, index) => {
              const [high, low] = [y(value(one)), part ? y(part(one)) : bottom];
              const bar = { x: x(index) + gap / 2, width: Math.max(pitch - gap, 1) };
              return (
                <g key={one.time}>
                  <rect className={props.isOrange ? "block" : "bar"} {...bar} y={high} height={Math.max(low - high - (part && bottom - low > 1 ? 1 : 0), 0)} />
                  {part && <rect className="block" {...bar} y={low} height={bottom - low} />}
                </g>
              );
            })}
            {bins.length > 1 && marks(bins, isLong, room / 70).filter(({ index }) => x(index) < width - 74).map(({ index, time }) => (
              <text key={index} x={x(index)} y={height - 4}>{isLong ? day(time) : clock(time)}</text>
            ))}
            <text x={width} y={height - 4} textAnchor="end">{t("এখন", "Now")}</text>
          </svg>
        )}
      </div>
    </>
  );
}

const position = (event: React.PointerEvent<SVGSVGElement>, pitch: number) =>
  Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - LEFT) / pitch);
