// Of which time the pages show something.

import { useState } from "react";
import { t } from "./lang";

/** With how many hours one of them has. */
const RANGES = [
  [t("ঘণ্টা", "hours"), 1, [1, 6, 12, 24]],
  [t("দিন", "days"), 24, [3, 7, 15, 30]],
] as const;

/** Stays when somebody looks at another page. */
let last = 1;

export function useHours() {
  const [hours, setHours] = useState(last);
  const choose = (hours: number) => {
    last = hours;
    setHours(hours);
  };
  return [hours, choose] as const;
}

export const Ranges = ({ hours, onChange }: { hours: number; onChange: (hours: number) => void }) => (
  <div className="ranges">
    {RANGES.map(([unit, size, numbers]) => (
      <div key={unit} role="group" aria-label={t(`শেষ কত ${unit}`, `How many ${unit}`)}>
        <span>{unit}</span>
        {numbers.map((number) => (
          <button key={number} aria-label={t(`শেষ ${number} ${unit}`, `Last ${number} ${unit}`)} aria-pressed={number * size === hours} onClick={() => onChange(number * size)}>{number}</button>
        ))}
      </div>
    ))}
  </div>
);
