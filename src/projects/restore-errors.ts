export function isQuotaExceededRestoreError(value: unknown, seen = new Set<unknown>()): boolean {
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  const error = value as { name?: unknown; cause?: unknown; errors?: unknown };
  return error.name === 'QuotaExceededError'
    || Array.isArray(error.errors) && error.errors.some(item => isQuotaExceededRestoreError(item, seen))
    || isQuotaExceededRestoreError(error.cause, seen);
}
