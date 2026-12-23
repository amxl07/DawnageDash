/** The save function's own refusals say what to fix (42501: not this client's coach; 22023: input refused). null for anything else: a dropped connection is only noise. */
export function refusal(error: unknown): string | null {
  const { code, message } = error as { code?: string; message?: string };
  return code === '42501' || code === '22023' ? message ?? null : null;
}

/** The database gave an answer, so its transaction is over and nothing was saved. Not so for a lost connection, on either side of the API. */
export const answered = (error: unknown): boolean => /^(?!08|57P|PGRST0)(?:[0-9A-Z]{5}|PGRST\d+)$/.test(String((error as { code?: unknown } | null)?.code ?? ''));
