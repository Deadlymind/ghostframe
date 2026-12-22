"use client";
import type { LucideIcon } from "lucide-react";
import { useId } from "react";

type Option<T> = { value: T; label: string; icon?: LucideIcon };
type Props<T> = { label: string; value: T; options: readonly Option<T>[]; onChange: (value: T) => void; className?: string; bare?: boolean };

/** One of a few, all in view. `bare` keeps the name of the group for screen readers only. */
export function Choice<T extends string>({ label, value, options, onChange, className = "", bare = false }: Props<T>) {
  const name = useId();
  return (
    <fieldset className={`choice ${className}`}>
      <legend className={bare ? "unseen" : undefined}>{label}</legend>
      <div className="choice-row">
        {options.map(({ value: own, label: text, icon: Icon }) => (
          <label key={own} title={text}>
            <input type="radio" name={name} value={own} checked={own === value} onChange={() => onChange(own)} />
            {Icon && <Icon size={18} strokeWidth={1.9} aria-hidden="true" />}
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
