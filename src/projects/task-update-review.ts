export function projectTaskRevisionChanged(submittedRevision?: number, currentRevision?: number): boolean {
  return Number.isSafeInteger(submittedRevision) && (submittedRevision ?? 0) >= 1
    && Number.isSafeInteger(currentRevision) && (currentRevision ?? 0) >= 1
    && submittedRevision !== currentRevision;
}
