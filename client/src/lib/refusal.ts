import { TimedOut } from './time-limit';

/** The save function's own refusals say what to fix (42501: not this client's coach; 22023: input refused). null for anything else: a dropped connection is only noise. */
export function refusal(error: unknown): string | null {
  const { code, message } = error as { code?: string; message?: string };
  return code === '42501' || code === '22023' ? message ?? null : null;
}

/** The database gave an answer, so its transaction is over and nothing was saved. Not so for a lost connection, on either side of the API. */
export const answered = (error: unknown): boolean => /^(?!08|57P|PGRST0)(?:[0-9A-Z]{5}|PGRST\d+)$/.test(String((error as { code?: unknown } | null)?.code ?? ''));

/** Nothing came back: the request didn't get there, or its answer got lost. */
function noAnswer(error: unknown): boolean {
  if (error instanceof TimedOut) return true;
  const { code, name, originalError } = (error ?? {}) as { code?: unknown; name?: unknown; originalError?: unknown };
  // The store's client says "unknown" also for an answer that it can't read.
  if (name === 'StorageUnknownError') return !(originalError instanceof SyntaxError);
  return code === '';   // what the database's client makes of a failed request; every refusal has a code
}

/** What to do about something that couldn't be saved. The connection is blamed only when it is the reason. */
export const tryAgain = (error: unknown): string => (noAnswer(error) ? 'Check your connection and try again.' : 'Try again in a moment.');
