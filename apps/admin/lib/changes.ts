/** The fields that differ from what is saved, so an edit never overwrites someone else's. */
export function changesFrom<T extends object>(saved: T, edited: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(edited).filter(([key, value]) => value !== saved[key as keyof T]),
  ) as Partial<T>;
}
