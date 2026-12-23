import type { FormResult } from '@/lib/form-result';

/** The outcome of a form, read out by screen readers. */
export function FormMessage({ result, success }: { result: FormResult; success?: string }) {
  if (result.error) {
    return (
      <p
        role="alert"
        className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
      >
        {result.error}
      </p>
    );
  }
  if (result.ok && success) {
    return (
      <p role="status" className="text-sm text-emerald-700">
        {success}
      </p>
    );
  }
  return null;
}
