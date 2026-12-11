export type BrowserStorageEstimateStatus = 'available' | 'unavailable' | 'unsupported';

export interface BrowserStorageDiagnostics {
  status: BrowserStorageEstimateStatus;
  usageBytes: number | null;
  quotaBytes: number | null;
  persistent: boolean | null;
}

export async function readBrowserStorageDiagnostics(
  getStorageManager: () => Pick<StorageManager, 'estimate'> & Partial<Pick<StorageManager, 'persisted'>> | undefined,
): Promise<BrowserStorageDiagnostics> {
  let storage: ReturnType<typeof getStorageManager>;
  try { storage = getStorageManager(); }
  catch { return { status: 'unavailable', usageBytes: null, quotaBytes: null, persistent: null }; }

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let status: BrowserStorageEstimateStatus = 'unsupported';
  if (typeof storage?.estimate === 'function') {
    status = 'unavailable';
    try {
      const estimate = await storage.estimate();
      usageBytes = Number.isFinite(estimate.usage) ? estimate.usage! : null;
      quotaBytes = Number.isFinite(estimate.quota) ? estimate.quota! : null;
      if (usageBytes !== null || quotaBytes !== null) status = 'available';
    } catch { /* Keep storage estimate unavailable while continuing other checks. */ }
  }

  let persistent: boolean | null = null;
  if (typeof storage?.persisted === 'function') {
    try {
      const value: unknown = await storage.persisted();
      persistent = typeof value === 'boolean' ? value : null;
    } catch { persistent = null; }
  }

  return { status, usageBytes, quotaBytes, persistent };
}
