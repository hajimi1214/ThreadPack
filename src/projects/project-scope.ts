export function projectUpdatesForProject<T extends { projectId: string }>(
  updates: readonly T[], projectId: string | null,
): T[] {
  return projectId ? updates.filter(update => update.projectId === projectId) : [];
}

export function projectScopedValue<T>(
  entry: { projectId: string; value: T } | null,
  selectedProjectId: string,
  fallback: T,
): T {
  return entry?.projectId === selectedProjectId ? entry.value : fallback;
}

export function projectSessionScopedValue<T>(
  entry: { projectId: string; sessionId: string; value: T } | null,
  selectedProjectId: string,
  selectedSessionId: string,
  fallback: T,
): T {
  return entry?.projectId === selectedProjectId && entry.sessionId === selectedSessionId ? entry.value : fallback;
}
