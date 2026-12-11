import type { ProjectDetailsSnapshot } from './store';

export const PROJECT_DETAILS_FIELDS = ['name', 'summary', 'importantNotes'] as const;

export type ProjectDetailsField = typeof PROJECT_DETAILS_FIELDS[number];

export interface ProjectDetailsRebaseResult {
  values: ProjectDetailsSnapshot;
  /** Fields changed by the local draft and therefore kept from that draft. */
  preservedFields: ProjectDetailsField[];
  /** Fields untouched by the local draft and therefore refreshed from storage. */
  adoptedFields: ProjectDetailsField[];
  /** Locally edited fields that also changed in storage since the baseline. */
  conflictFields: ProjectDetailsField[];
}

export interface ProjectDetailsRebaseInput {
  baseline: ProjectDetailsSnapshot;
  draft: ProjectDetailsSnapshot;
  latest: ProjectDetailsSnapshot;
}

/**
 * Rebase a local project-details draft on the latest stored snapshot.
 *
 * A field the user did not edit is safe to refresh from storage. A field the
 * user did edit stays local so a later UI action can explicitly keep it.
 */
export function rebaseProjectDetails({ baseline, draft, latest }: ProjectDetailsRebaseInput): ProjectDetailsRebaseResult {
  const values = { ...latest };
  const preservedFields: ProjectDetailsField[] = [];
  const adoptedFields: ProjectDetailsField[] = [];
  const conflictFields: ProjectDetailsField[] = [];

  for (const field of PROJECT_DETAILS_FIELDS) {
    if (draft[field] === baseline[field]) {
      adoptedFields.push(field);
      continue;
    }
    values[field] = draft[field];
    preservedFields.push(field);
    if (latest[field] !== baseline[field] && latest[field] !== draft[field]) conflictFields.push(field);
  }

  return { values, preservedFields, adoptedFields, conflictFields };
}
