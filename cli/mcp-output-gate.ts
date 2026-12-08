import type { Writable } from 'node:stream';

export interface McpOutputGate {
  assertOpen(): void;
  ready(): Promise<void>;
  finish(): Promise<void>;
  dispose(): void;
}

/** Observe output failure and pause dispatch while its stream requests a drain. */
export function createMcpOutputGate(output: Writable, onTerminal: () => void,
  waitTimeoutMs = 60_000): McpOutputGate {
  let terminal = false;
  let terminalEventObserved = false;
  let disposed = false;
  let detached = false;
  let cleanupScheduled = false;
  let fencePending = false;
  let finishSettled = false;
  let finishPromise: Promise<void> | undefined;
  const waiters = new Set<() => void>();
  const transportError = () => new Error('MCP output transport closed.');
  const timeoutOutput = () => {
    markTerminal();
    if (!output.destroyed) {
      try { output.destroy(); } catch { /* Keep timeout failures behind the safe transport error. */ }
    }
  };

  const markTerminal = () => {
    if (terminal) return;
    terminal = true;
    // Event listeners must not throw or expose the stream's original error.
    try { onTerminal(); } catch { /* The transport is already terminal. */ }
    for (const wake of [...waiters]) wake();
  };
  const observeState = () => {
    if (output.errored || output.closed || output.destroyed || output.writableEnded) markTerminal();
  };
  const assertOpen = () => {
    observeState();
    if (terminal) throw transportError();
  };
  const scheduleCleanup = () => {
    if (!disposed || detached || cleanupScheduled || (finishPromise && !finishSettled)) return;
    observeState();
    // A failed write's callback precedes its error event, and _destroy may
    // complete asynchronously. Keep the observer until that event or close.
    if ((fencePending || terminal) && !terminalEventObserved && !output.closed) return;
    cleanupScheduled = true;
    setImmediate(() => {
      cleanupScheduled = false;
      observeState();
      if ((finishPromise && !finishSettled)
        || ((fencePending || terminal) && !terminalEventObserved && !output.closed)) return;
      detached = true;
      output.off('error', onError);
      output.off('close', onClose);
    });
  };
  const onError = () => {
    terminalEventObserved = true;
    markTerminal();
    scheduleCleanup();
  };
  const onClose = () => {
    terminalEventObserved = true;
    markTerminal();
    scheduleCleanup();
  };
  output.on('error', onError);
  output.on('close', onClose);

  const ready = async (): Promise<void> => {
    assertOpen();
    if (!output.writableNeedDrain) return;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const check = () => {
        if (settled) return;
        let failure: Error | undefined;
        try { assertOpen(); } catch { failure = transportError(); }
        if (!failure && output.writableNeedDrain) return;
        settled = true;
        if (timer) clearTimeout(timer);
        output.off('drain', check);
        waiters.delete(check);
        if (failure) reject(failure);
        else resolve();
      };
      output.on('drain', check);
      waiters.add(check);
      timer = setTimeout(timeoutOutput, waitTimeoutMs);
      // Drain can precede registration; the flag, rather than a past event,
      // decides whether there is still backpressure to wait for.
      check();
    });
  };
  const finish = (): Promise<void> => {
    if (finishPromise) return finishPromise;
    finishPromise = (async () => {
      await ready();
      await new Promise<void>((resolve, reject) => {
        assertOpen();
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const settle = () => {
          if (settled) return;
          let failure: Error | undefined;
          try { assertOpen(); } catch { failure = transportError(); }
          if (!failure && fencePending) return;
          settled = true;
          if (timer) clearTimeout(timer);
          waiters.delete(settle);
          if (failure) reject(failure);
          else resolve();
        };
        waiters.add(settle);
        fencePending = true;
        timer = setTimeout(timeoutOutput, waitTimeoutMs);
        try {
          // The zero-byte callback runs after our preceding writes, including
          // writes below the high-water mark that never requested a drain.
          output.write('', cause => {
            fencePending = false;
            if (cause) markTerminal();
            settle();
            scheduleCleanup();
          });
        } catch {
          fencePending = false;
          markTerminal();
          settle();
          scheduleCleanup();
        }
        settle();
      });
    })().finally(() => {
      finishSettled = true;
      scheduleCleanup();
    });
    return finishPromise;
  };

  observeState();
  return {
    assertOpen,
    ready,
    finish,
    dispose() {
      if (disposed) return;
      disposed = true;
      // Exceptional input shutdown may leave an output write below the drain
      // threshold. Fence it before removing its error observer as well.
      if (!terminal && !finishPromise && output.writableLength > 0) {
        void finish().finally(scheduleCleanup).catch(() => {});
      }
      scheduleCleanup();
    },
  };
}
