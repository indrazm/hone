export function isDebugEnabled(): boolean {
  const raw = process.env.REPHRASE_DEBUG?.trim().toLowerCase();
  return raw === "1" || raw === "true";
}

export function debugLog(scope: string, message: string, details?: Record<string, unknown>): void {
  if (!isDebugEnabled()) return;

  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(),
    scope,
    message,
  };

  if (details !== undefined) {
    entry.details = details;
  }

  process.stderr.write(`${JSON.stringify(entry)}\n`);
}
