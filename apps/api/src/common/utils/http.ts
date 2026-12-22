import { type Request } from 'express';

/** First value of a request header (Express 5 types allow string[]). */
export function headerValue(req: Request, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}
