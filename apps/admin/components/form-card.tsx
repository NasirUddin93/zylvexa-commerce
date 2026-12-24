'use client';

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
} from '@zylvexa/ui';
import { type FormEvent, type ReactNode } from 'react';
import { ApiClientError, errorMessage } from '@/lib/api-client';

/** True when the API refused a value that must be unique, not for other conflicts. */
const isDuplicate = (error: unknown) =>
  error instanceof ApiClientError &&
  error.code === 'CONFLICT' &&
  error.details.some((d) => typeof d === 'object' && d !== null && 'fields' in d);

/** A form in a card with its error, a submit button and Cancel. Fields go in a three-column grid. */
export function FormCard({
  title,
  description,
  error,
  duplicate,
  submitLabel,
  isPending,
  disabled,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  description?: string;
  error: unknown;
  /** Shown when a value that must be unique is taken. */
  duplicate?: string;
  submitLabel: string;
  isPending: boolean;
  disabled?: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => unknown;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 md:grid-cols-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void onSubmit(e);
          }}
        >
          {error ? (
            <div className="md:col-span-3">
              <ErrorState
                message={duplicate && isDuplicate(error) ? duplicate : errorMessage(error)}
              />
            </div>
          ) : null}
          {children}
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={isPending || disabled}>
              {isPending ? 'Saving…' : submitLabel}
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
