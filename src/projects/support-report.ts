import type { Lang } from '../i18n';
import type { SupportRuntimeEvent } from '../support-event-log';

export type DiagnosticStatus = 'available' | 'unavailable' | 'unsupported';

export type DiagnosticCheckId =
  | 'indexedDb'
  | 'webCrypto'
  | 'secureContext'
  | 'sharedFileAccess'
  | 'inboxFileAccess'
  | 'storageEstimate';

export interface ProjectDiagnosticReport {
  format: 'threadpack.support-diagnostics.v2';
  generatedAt: string;
  language: Lang;
  activeProjectCount: number | null;
  archivedProjectCount: number | null;
  checks: Record<DiagnosticCheckId, DiagnosticStatus>;
  originStorageEstimate: { usageBytes: number | null; quotaBytes: number | null; persistent: boolean | null };
  runtimeEvents: SupportRuntimeEvent[];
  includesUserContent: false;
}

export interface CreateSupportReportInput {
  diagnostics: ProjectDiagnosticReport;
  issueSummary: string;
  reproductionSteps: string;
  threadpackVersion: string;
  userAgent: string;
  secureContext: boolean;
  generatedAt: string;
}

export interface SupportReport {
  format: 'threadpack.support-report.v2';
  generatedAt: string;
  threadpackVersion: string;
  language: Lang;
  browser: { userAgent: string; secureContext: boolean };
  issue: { summary: string; reproductionSteps: string };
  diagnostics: ProjectDiagnosticReport;
  includesProjectContent: false;
  includesUserProvidedText: true;
  includesRuntimeEventMessages: false;
  includesStackTraces: false;
}

export function createSupportReport(input: CreateSupportReportInput): SupportReport | null {
  const summary = input.issueSummary.trim();
  const reproductionSteps = input.reproductionSteps.trim();
  if (!summary || !reproductionSteps) return null;

  const diagnostics: ProjectDiagnosticReport = {
    format: input.diagnostics.format,
    generatedAt: input.diagnostics.generatedAt,
    language: input.diagnostics.language,
    activeProjectCount: input.diagnostics.activeProjectCount,
    archivedProjectCount: input.diagnostics.archivedProjectCount,
    checks: {
      indexedDb: input.diagnostics.checks.indexedDb,
      webCrypto: input.diagnostics.checks.webCrypto,
      secureContext: input.diagnostics.checks.secureContext,
      sharedFileAccess: input.diagnostics.checks.sharedFileAccess,
      inboxFileAccess: input.diagnostics.checks.inboxFileAccess,
      storageEstimate: input.diagnostics.checks.storageEstimate,
    },
    originStorageEstimate: {
      usageBytes: input.diagnostics.originStorageEstimate.usageBytes,
      quotaBytes: input.diagnostics.originStorageEstimate.quotaBytes,
      persistent: input.diagnostics.originStorageEstimate.persistent,
    },
    runtimeEvents: input.diagnostics.runtimeEvents.map(event => ({ occurredAt: event.occurredAt, code: event.code })),
    includesUserContent: false,
  };

  return {
    format: 'threadpack.support-report.v2',
    generatedAt: input.generatedAt,
    threadpackVersion: input.threadpackVersion,
    language: input.diagnostics.language,
    browser: { userAgent: input.userAgent, secureContext: input.secureContext },
    issue: { summary, reproductionSteps },
    diagnostics,
    includesProjectContent: false,
    includesUserProvidedText: true,
    includesRuntimeEventMessages: false,
    includesStackTraces: false,
  };
}
