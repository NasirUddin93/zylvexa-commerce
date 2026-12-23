'use client';

import { unstable_rethrow } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import type { FormResult } from '@/lib/form-result';

/**
 * Runs a server action when a form is submitted. It uses onSubmit because React empties a form after
 * its `action`, also when the server refuses the input.
 */
export function useSubmit<R extends FormResult>(
  run: (form: FormData, element: HTMLFormElement) => Promise<R>,
) {
  const [result, setResult] = useState<R | FormResult>({});
  const [pending, start] = useTransition();
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    start(async () => {
      try {
        setResult(await run(form, element));
      } catch (error) {
        // Redirects of a server action arrive as errors, and Next.js handles them.
        unstable_rethrow(error);
        setResult({ error: 'Something went wrong. Check your connection and try again.' });
      }
    });
  };
  return { result, pending, onSubmit };
}

/** A form value without surrounding spaces. */
export const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
