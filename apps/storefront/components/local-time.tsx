'use client';

import { useEffect, useState } from 'react';

/** A time in the shopper's own time zone, which the server does not know. */
export function LocalTime({ iso }: { iso: string }) {
  const [label, setLabel] = useState(iso.slice(0, 10));
  useEffect(
    () => setLabel(new Date(iso).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })),
    [iso],
  );
  return <time dateTime={iso}>{label}</time>;
}
