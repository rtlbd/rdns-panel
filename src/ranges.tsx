// Of which time the pages show something.

import { useState } from "react";

/** With how many hours one of them has. */
const RANGES = [
  ["ঘণ্টা", 1, [1, 6, 12, 24]],
  ["দিন", 24, [3, 7, 15, 30]],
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
      <div key={unit} role="group" aria-label={`শেষ কত ${unit}`}>
        <span>{unit}</span>
        {numbers.map((number) => (
          <button key={number} aria-label={`শেষ ${number} ${unit}`} aria-pressed={number * size === hours} onClick={() => onChange(number * size)}>{number}</button>
        ))}
      </div>
    ))}
  </div>
);
