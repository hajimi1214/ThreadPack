let registration: ServiceWorkerRegistration | null = null;
let registrationPromise: Promise<ServiceWorkerRegistration> | null = null;
let updateRequested = false;

/** Register the application shell on production HTTP(S), never on file:// or Vite dev. */
export function startPwa(onUpdate: (ready: boolean) => void): () => void {
  if (!import.meta.env.PROD || typeof window === 'undefined'
    || !/^https?:$/.test(window.location.protocol) || !window.isSecureContext
    || !('serviceWorker' in navigator)) return () => {};

  let disposed = false;
  let updateNoticeReported = false;
  let notifyWaiting = () => {};
  const disposers: (() => void)[] = [];
  const onControllerChange = () => {
    // Do not reload other tabs or discard in-memory work unless this tab asked.
    if (updateRequested) { updateRequested = false; window.location.reload(); }
    else notifyWaiting();
  };
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  disposers.push(() => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange));

  const script = new URL('./sw.js', window.location.href);
  script.search = ''; script.hash = '';
  registrationPromise ??= navigator.serviceWorker.register(script.href, { scope: './', updateViaCache: 'none' });
  registrationPromise.then(result => {
    if (disposed) return;
    registration = result;
    notifyWaiting = () => {
      if (disposed) return;
      const ready = !!(result.waiting && navigator.serviceWorker.controller);
      if (ready === updateNoticeReported) return;
      updateNoticeReported = ready;
      onUpdate(ready);
    };
    const watchInstalling = () => {
      const installing = result.installing;
      if (!installing) return;
      const onStateChange = () => {
        if (installing.state === 'installed') notifyWaiting();
      };
      installing.addEventListener('statechange', onStateChange);
      disposers.push(() => installing.removeEventListener('statechange', onStateChange));
    };
    result.addEventListener('updatefound', watchInstalling);
    disposers.push(() => result.removeEventListener('updatefound', watchInstalling));
    const checkForUpdate = () => {
      try { void result.update().catch(() => {}); } catch { /* Offline and policy failures must not interrupt the current app. */ }
    };
    let wasHidden = document.visibilityState === 'hidden';
    const checkForVisibleUpdate = () => {
      const isHidden = document.visibilityState === 'hidden';
      if (wasHidden && document.visibilityState === 'visible') checkForUpdate();
      wasHidden = isHidden;
    };
    document.addEventListener('visibilitychange', checkForVisibleUpdate);
    disposers.push(() => document.removeEventListener('visibilitychange', checkForVisibleUpdate));
    window.addEventListener('online', checkForUpdate);
    disposers.push(() => window.removeEventListener('online', checkForUpdate));
    watchInstalling();
    notifyWaiting();
    // Refresh the worker on startup so a cached older shell can discover a new build
    // without waiting for the next visibility or network recovery event.
    checkForUpdate();
  }).catch(() => {
    // Offline first visits and unsupported browser policies must not break the app.
    registrationPromise = null;
  });

  return () => {
    disposed = true;
    for (const dispose of disposers) dispose();
  };
}

/** Activate a waiting build and reload this tab; the UI must let users save work first. */
export function applyUpdate(): boolean {
  const waiting = registration?.waiting;
  if (!waiting) return false;
  try {
    waiting.postMessage({ type: 'SKIP_WAITING' });
    updateRequested = true;
    return true;
  } catch {
    return false;
  }
}
