export interface ProjectInboxLoadTask {
  owner: object;
  canRun: () => boolean;
  operation: () => Promise<void>;
}

export interface ProjectInboxLoadState {
  owner: object;
  promise: Promise<void>;
  pending: ProjectInboxLoadTask | null;
}

export async function syncChangedProjectInbox<T>(changed: boolean, sync: () => Promise<T>): Promise<T | undefined> {
  if (!changed) return undefined;
  return await sync();
}

export async function runProjectScopedInboxLoad(
  inFlight: Map<string, ProjectInboxLoadState>,
  projectId: string,
  owner: object,
  canRun: () => boolean,
  operation: () => Promise<void>,
): Promise<void> {
  const existing = inFlight.get(projectId);
  if (existing) {
    if (existing.owner !== owner && canRun()) existing.pending = { owner, canRun, operation };
    await existing.promise;
    return;
  }

  if (!canRun()) return;
  const state: ProjectInboxLoadState = { owner, promise: Promise.resolve(), pending: null };
  state.promise = (async () => {
    let task: ProjectInboxLoadTask | null = { owner, canRun, operation };
    while (task) {
      state.pending = null;
      state.owner = task.owner;
      try {
        if (task.canRun()) await task.operation();
      } catch (error) {
        if (!state.pending) throw error;
      }
      task = state.pending;
    }
  })();
  inFlight.set(projectId, state);
  try {
    await state.promise;
  } finally {
    if (inFlight.get(projectId) === state) inFlight.delete(projectId);
  }
}
