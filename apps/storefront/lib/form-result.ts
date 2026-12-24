import type { ApiResult } from './api';

/** What a server action tells its form. */
export interface FormResult {
  ok?: boolean;
  error?: string;
  /** Messages by field name. */
  fields?: Record<string, string>;
  /**
   * Another site to go to, such as a payment page. The browser goes there itself: `redirect()` in a
   * server action leaves the form without a result when it leads to another site.
   */
  goTo?: string;
}

const PASSWORD = 'Use 10 to 128 characters with at least one letter and one number';

/** The API describes invalid fields for developers; these texts are for shoppers. */
const FIELD_MESSAGES: Record<string, string> = {
  email: 'Enter a valid email address',
  password: PASSWORD,
  newPassword: PASSWORD,
  name: 'Enter your name',
  recipientName: 'Enter the name of the recipient',
  phone: 'Enter a valid phone number',
  line1: 'Enter the street and house number',
  city: 'Enter the city',
  countryCode: 'Choose a country',
  number: 'Enter the order number as in your email, for example ORD-000123',
};

/** Null means that the session has ended. */
export function toFormResult(result: ApiResult<unknown> | null): FormResult {
  if (!result) return { error: 'You are no longer signed in. Sign in and try again.' };
  if (result.ok) return { ok: true };
  const { message, error } = result.error;
  switch (error.code) {
    case 'VALIDATION_ERROR': {
      const names = (error.details as { field: string }[]).map((d) => d.field.split('.').pop()!);
      return {
        error: 'Check the marked fields',
        fields: Object.fromEntries(names.map((n) => [n, FIELD_MESSAGES[n] ?? 'Check this field'])),
      };
    }
    case 'RATE_LIMITED':
      return { error: 'Too many attempts. Wait a minute and try again.' };
    default:
      return { error: message };
  }
}
