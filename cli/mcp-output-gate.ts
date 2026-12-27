import type { Writable } from 'node:stream';

export interface McpOutputGate {
  assertOpen(): void;
  ready(): Promise<void>;
  finish(): Promise<void>;
  dispose(): void;
}

const transportError = () => new Error('MCP output transport closed.');

export function createMcpOutputGate(
  output: Writable,
  onTerminal: () => void,
  waitTimeoutMs = 60_000,
): McpOutputGate {
  let terminal = false;
  let terminalEventObserved = false;
  let disposed = false;
  let detached = false;
  let cleanupScheduled = false;
  let finishPromise: Promise<void> | undefined;
  let finishSettled = false;
  const waiters = new Set<() => void>();

  function markTerminal() {
    if (terminal) return;
    terminal = true;
    try { onTerminal(); } catch {}
    for (const wake of [...waiters]) wake();
  }

  function observeState() {
    if (output.errored || output.closed || output.destroyed || output.writableEnded) markTerminal();
  }

  function assertOpen() {
    observeState();
    if (terminal) throw transportError();
  }

  function scheduleCleanup() {
    if (!disposed || detached || cleanupScheduled || (finishPromise && !finishSettled)) return;
    observeState();
    if (terminal && !terminalEventObserved && !output.closed) return;
    cleanupScheduled = true;
    setImmediate(() => {
      cleanupScheduled = false;
      observeState();
      if ((finishPromise && !finishSettled)
        || (terminal && !terminalEventObserved && !output.closed)) return;
      detached = true;
      output.off('error', onError);
      output.off('close', onClose);
    });
  }

  function onError() {
    terminalEventObserved = true;
    markTerminal();
    scheduleCleanup();
  }

  function onClose() {
    terminalEventObserved = true;
    markTerminal();
    scheduleCleanup();
  }

  output.on('error', onError);
  output.on('close', onClose);

  function timeoutOutput() {
    markTerminal();
    if (!output.destroyed) {
      try { output.destroy(); } catch {}
    }
  }

  async function ready(): Promise<void> {
    assertOpen();
    if (!output.writableNeedDrain) return;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const check = () => {
        if (settled) return;
        let failed = false;
        try { assertOpen(); } catch { failed = true; }
        if (!failed && output.writableNeedDrain) return;
        settled = true;
        if (timer) clearTimeout(timer);
        output.off('drain', check);
        waiters.delete(check);
        if (failed) reject(transportError());
        else resolve();
      };
      output.on('drain', check);
      waiters.add(check);
      timer = setTimeout(() => {
        timeoutOutput();
        check();
      }, waitTimeoutMs);
      check();
    });
  }

  function finish(): Promise<void> {
    if (finishPromise) return finishPromise;
    finishPromise = (async () => {
      await ready();
      await new Promise<void>((resolve, reject) => {
        assertOpen();
        let settled = false;
        let fenceComplete = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const settle = () => {
          if (settled) return;
          let failed = false;
          try { assertOpen(); } catch { failed = true; }
          if (!failed && !fenceComplete) return;
          settled = true;
          if (timer) clearTimeout(timer);
          waiters.delete(settle);
          if (failed) reject(transportError());
          else resolve();
        };
        waiters.add(settle);
        timer = setTimeout(() => {
          timeoutOutput();
          settle();
        }, waitTimeoutMs);
        try {
          output.write('', cause => {
            fenceComplete = true;
            if (cause) markTerminal();
            settle();
            scheduleCleanup();
          });
        } catch {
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
  }

  observeState();
  return {
    assertOpen,
    ready,
    finish,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (!terminal && !finishPromise && output.writableLength > 0) {
        void finish().catch(() => {});
      }
      scheduleCleanup();
    },
  };
}
