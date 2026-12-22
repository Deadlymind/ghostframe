"use client";
import { useId, useState } from "react";
import { clamp } from "@/engine/geometry";

type Props = {
  label: string;
  value: number;
  /** What the number may be. */
  min: number;
  max: number;
  /** What the slider covers, if that is less. */
  from?: number;
  to?: number;
  step: number;
  /** Digits after the point. */
  digits?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
};

/** A name, a number to type and a slider to pull, all for the same value. */
export function Value({ label, value, min, max, from = min, to = max, step, digits = 0, unit, disabled, onChange }: Props) {
  const id = useId();
  // While somebody types, the field keeps what they typed, even half a number.
  const [text, setText] = useState<string | null>(null);
  const shown = value.toFixed(digits).replace(/^-(0(\.0+)?)$/, "$1");
  const give = (next: number) => {
    if (Number.isFinite(next)) onChange(clamp(next, min, max));
  };
  return (
    <div className="value">
      <label htmlFor={id}>{label}</label>
      <span className="value-number">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={text ?? shown}
          onChange={(event) => {
            setText(event.target.value);
            if (event.target.value !== "") give(event.target.valueAsNumber);
          }}
          onBlur={() => setText(null)}
        />
        {unit && <span aria-hidden="true">{unit}</span>}
      </span>
      <input type="range" aria-label={label} min={from} max={to} step={step} disabled={disabled} value={clamp(value, from, to)} onChange={(event) => give(event.target.valueAsNumber)} />
    </div>
  );
}
