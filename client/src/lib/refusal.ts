/** The save function's own refusals say what to fix (42501: not this client's coach; 22023: input refused). null for anything else: a dropped connection is only noise. */
export function refusal(error: unknown): string | null {
  const { code, message } = error as { code?: string; message?: string };
  return code === '42501' || code === '22023' ? message ?? null : null;
}
