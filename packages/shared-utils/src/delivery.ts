const normalize = (place: string) => place.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Delivery fee for an address. The city decides before the district, and every place without a
 * zone costs the store's own fee. The API and the checkout page both use this.
 */
export function deliveryFeeFor(
  store: { deliveryFee: string; deliveryZones: { fee: string; areas: string[] }[] },
  address: { city: string; region?: string | null },
): string {
  for (const place of [address.city, address.region]) {
    if (!place?.trim()) continue;
    const name = normalize(place);
    const zone = store.deliveryZones.find((z) => z.areas.some((a) => normalize(a) === name));
    if (zone) return zone.fee;
  }
  return store.deliveryFee;
}
