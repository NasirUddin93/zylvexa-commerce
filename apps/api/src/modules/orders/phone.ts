/** National numbers differ from international ones only in front, e.g. 01712… and +880 1712…. */
const SIGNIFICANT_DIGITS = 10;

const significant = (phone: string) => phone.replace(/\D/g, '').slice(-SIGNIFICANT_DIGITS);

/** Whether two phone numbers are the same apart from formatting and country code. */
export function samePhone(a: string, b: string): boolean {
  return significant(a) === significant(b);
}
