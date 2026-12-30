export function projectUpdatesForProject<T extends { projectId: string }>(
  updates: readonly T[], projectId: string | null,
): T[] {
  return projectId ? updates.filter(update => update.projectId === projectId) : [];
}

export function projectScopedValue<T>(
  entry: { projectId: string; value: T },
  selectedProjectId: string,
  fallback: T,
): T {
  return entry.projectId === selectedProjectId ? entry.value : fallback;
}
