import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSupportReport } from '../src/projects/support-report';
import type { CreateSupportReportInput, ProjectDiagnosticReport } from '../src/projects/support-report';

const diagnosticReport: ProjectDiagnosticReport = {
  format: 'threadpack.support-diagnostics.v2',
  generatedAt: '2026-12-11T01:02:03.000Z',
  language: 'en',
  activeProjectCount: 2,
  archivedProjectCount: 1,
  checks: {
    indexedDb: 'available', webCrypto: 'available', secureContext: 'available',
    sharedFileAccess: 'unsupported', inboxFileAccess: 'unavailable', storageEstimate: 'available',
  },
  originStorageEstimate: { usageBytes: 2048, quotaBytes: 8192, persistent: false },
  runtimeEvents: [{ occurredAt: '2026-12-11T01:01:00.000Z', code: 'runtime.javascript_error' }],
  includesUserContent: false,
};

function input(overrides: Partial<CreateSupportReportInput> = {}): CreateSupportReportInput {
  return {
    diagnostics: diagnosticReport,
    issueSummary: '  Cannot restore backup  ',
    reproductionSteps: '  Select the file, then restore.  ',
    threadpackVersion: '1.7.1',
    userAgent: 'Synthetic Browser/1.0',
    secureContext: true,
    generatedAt: '2026-12-11T01:03:00.000Z',
    ...overrides,
  };
}

test('support report trims required text and contains only explicitly allowed diagnostic fields', () => {
  const taintedDiagnostics = {
    ...diagnosticReport,
    projectName: 'PRIVATE PROJECT',
    projectContent: 'PRIVATE CONVERSATION',
    filePath: 'C:\\private\\backup.jsonl',
    token: 'PRIVATE TOKEN',
    stack: 'PRIVATE STACK',
    runtimeEvents: [{ ...diagnosticReport.runtimeEvents[0], message: 'PRIVATE ERROR', stack: 'PRIVATE EVENT STACK' }],
  } as unknown as ProjectDiagnosticReport;
  const report = createSupportReport(input({ diagnostics: taintedDiagnostics }));

  assert.deepEqual(report, {
    format: 'threadpack.support-report.v2',
    generatedAt: '2026-12-11T01:03:00.000Z',
    threadpackVersion: '1.7.1',
    language: 'en',
    browser: { userAgent: 'Synthetic Browser/1.0', secureContext: true },
    issue: { summary: 'Cannot restore backup', reproductionSteps: 'Select the file, then restore.' },
    diagnostics: {
      format: 'threadpack.support-diagnostics.v2',
      generatedAt: '2026-12-11T01:02:03.000Z',
      language: 'en',
      activeProjectCount: 2,
      archivedProjectCount: 1,
      checks: {
        indexedDb: 'available', webCrypto: 'available', secureContext: 'available',
        sharedFileAccess: 'unsupported', inboxFileAccess: 'unavailable', storageEstimate: 'available',
      },
      originStorageEstimate: { usageBytes: 2048, quotaBytes: 8192, persistent: false },
      runtimeEvents: [{ occurredAt: '2026-12-11T01:01:00.000Z', code: 'runtime.javascript_error' }],
      includesUserContent: false,
    },
    includesProjectContent: false,
    includesUserProvidedText: true,
    includesRuntimeEventMessages: false,
    includesStackTraces: false,
  });

  const serialized = JSON.stringify(report);
  for (const privateValue of [
    'PRIVATE PROJECT', 'PRIVATE CONVERSATION', 'C:\\private\\backup.jsonl', 'PRIVATE TOKEN',
    'PRIVATE STACK', 'PRIVATE ERROR', 'PRIVATE EVENT STACK',
  ]) assert.equal(serialized.includes(privateValue), false);
});

test('support report is unavailable until both user-provided fields contain text', () => {
  assert.equal(createSupportReport(input({ issueSummary: '   ' })), null);
  assert.equal(createSupportReport(input({ reproductionSteps: '\n\t ' })), null);
});
