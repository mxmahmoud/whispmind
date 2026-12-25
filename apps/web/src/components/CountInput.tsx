import { useState } from "react";
import { clampCount } from "./recurrenceChoice";

/**
 * A whole number from 1 to `max`. While it is typed the field holds what is typed, also nothing; a number too large is
 * brought in range, and an empty field gets its last number back, when it is left.
 */
export function CountInput({ value, max, name, label, className, onChange }: { value: number; max: number; name?: string; label?: string; className: string; onChange: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type="number"
      required
      min={1}
      max={max}
      name={name}
      aria-label={label}
      className={className}
      value={typed ?? value}
      onChange={(e) => {
        setTyped(e.target.value);
        const n = clampCount(e.target.value, max);
        if (n !== null) onChange(n);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}
