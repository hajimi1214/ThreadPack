import { backupFilenameProjectName } from './backup-filename';

type RegisterKind = 'tasks' | 'decisions';
type RegisterFormat = 'json' | 'md';

export function projectRegisterFilename(projectId: string, projectName: string, kind: RegisterKind, format: RegisterFormat): string {
  const projectPrefix = projectId.slice(0, 8).replace(/[^a-z0-9_-]/gi, '') || 'project';
  return `threadpack-${backupFilenameProjectName(projectName)}-${projectPrefix}-${kind}.${format}`;
}
