import type { AddressDto } from '@zylvexa/contracts';

export function AddressText({
  address: a,
  countries,
}: {
  address: AddressDto;
  countries: Record<string, string>;
}) {
  const place = [a.city, a.region, a.postalCode].filter(Boolean).join(', ');
  return (
    <span className="block text-sm not-italic">
      <strong className="block font-medium">{a.recipientName}</strong>
      <span className="block">{[a.line1, a.line2].filter(Boolean).join(', ')}</span>
      <span className="block">
        {place}, {countries[a.countryCode] ?? a.countryCode}
      </span>
      <span className="block text-slate-500">{a.phone}</span>
    </span>
  );
}
