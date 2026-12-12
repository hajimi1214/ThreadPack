import type { TaskClaimExportInput } from './task-claim-export';

function fenceFor(value: string): string {
  let longestRun = 0;
  for (const match of value.matchAll(/`+/g)) longestRun = Math.max(longestRun, match[0].length);
  return '`'.repeat(Math.max(3, longestRun + 1));
}

function inlineLiteral(value: string): string {
  const text = value.replace(/[\r\n\t]+/g, ' ');
  const fence = fenceFor(text);
  const padding = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${padding}${text}${padding}${fence}`;
}

function literalBlock(value: string): string {
  const fence = fenceFor(value);
  return `${fence}text\n${value}\n${fence}`;
}

function timestamp(value: number): string {
  const date = new Date(value);
  return Number.isFinite(value) && !Number.isNaN(date.getTime()) ? date.toISOString() : String(value);
}

export function buildTaskClaimMarkdown({ project, claims, scope, taskFilter, filteredView = false, exportedAt = Date.now() }:
  TaskClaimExportInput & { taskFilter?: string }): string {
  const records = claims.filter(claim => claim.projectId === project.id)
    .sort((first, second) => second.claimedAt - first.claimedAt || first.eventId.localeCompare(second.eventId));
  const lines = [
    '# Task claim history',
    '',
    `Project: ${inlineLiteral(project.name)}`,
    `Export scope: ${inlineLiteral(scope)}`,
    `Filtered view: ${inlineLiteral(String(filteredView))}`,
    ...(taskFilter ? [`Task filter: ${inlineLiteral(taskFilter)}`] : []),
    `Exported: ${inlineLiteral(timestamp(exportedAt))}`,
    '',
    '> Local coordination history. Client labels are unverified metadata; claims and leases do not verify client identity or prove task progress or completion.',
    '',
    `## Claims (${records.length})`,
  ];

  if (records.length === 0) lines.push('', 'No task claims recorded.');

  records.forEach((claim, index) => {
    lines.push(
      '',
      `### ${index + 1}. ${inlineLiteral(claim.taskTopic || `Task ${claim.taskId}`)}`,
      '',
      `- Task ID: ${inlineLiteral(claim.taskId)}`,
      `- Claim ID: ${inlineLiteral(claim.claimId)}`,
      `- Event ID: ${inlineLiteral(claim.eventId)}`,
      `- Client label (unverified): ${inlineLiteral(claim.client)}`,
      `- Action: ${inlineLiteral(claim.action)}`,
      `- State: ${inlineLiteral(claim.state)}`,
      `- Claimed: ${inlineLiteral(timestamp(claim.claimedAt))}`,
    );
    if (claim.leaseSeconds !== undefined) lines.push(`- Lease: ${inlineLiteral(String(claim.leaseSeconds))} seconds`);
    if (claim.expiresAt !== undefined) lines.push(`- Expires: ${inlineLiteral(timestamp(claim.expiresAt))}`);
    if (claim.releasedAt !== undefined) lines.push(`- Released: ${inlineLiteral(timestamp(claim.releasedAt))}`);
    if (claim.releasedBy !== undefined) lines.push(`- Released by: ${inlineLiteral(claim.releasedBy)}`);
    if (claim.taskStatement !== undefined) lines.push('', 'Task statement:', '', literalBlock(claim.taskStatement));
  });

  return `${lines.join('\n')}\n`;
}
