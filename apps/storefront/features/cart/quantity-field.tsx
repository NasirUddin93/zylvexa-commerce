'use client';

import { Button, Input } from '@zylvexa/ui';
import { useEffect, useState } from 'react';

/** The buttons apply at once; a typed number applies when the shopper leaves the field or presses Enter. */
export function QuantityField({
  label,
  value,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  disabled?: boolean;
  onChange: (quantity: number) => void;
}) {
  const [typed, setTyped] = useState(String(value));
  useEffect(() => setTyped(String(value)), [value]);
  const apply = (quantity: number) => {
    // Anything that is not a number goes back to the current quantity.
    const next = Number.isFinite(quantity)
      ? Math.max(1, Math.min(Math.trunc(quantity), max))
      : value;
    setTyped(String(next));
    if (next !== value) onChange(next);
  };
  return (
    <div role="group" aria-label={`Quantity of ${label}`} className="flex items-center gap-1">
      <Button
        size="icon"
        variant="outline"
        aria-label="One less"
        disabled={disabled || value <= 1}
        onClick={() => apply(value - 1)}
      >
        −
      </Button>
      <Input
        aria-label={`Quantity of ${label}`}
        inputMode="numeric"
        className="w-14 text-center"
        value={typed}
        disabled={disabled}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={() => apply(typed.trim() === '' ? NaN : Number(typed))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <Button
        size="icon"
        variant="outline"
        aria-label="One more"
        disabled={disabled || value >= max}
        onClick={() => apply(value + 1)}
      >
        +
      </Button>
    </div>
  );
}
