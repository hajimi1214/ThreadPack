export function backupFilenameProjectName(name: string): string {
  const sanitized = Array.from(name.replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/g, '').trim())
    .slice(0, 64).join('').replace(/[. ]+$/g, '');
  return sanitized && !/^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:\..*)?$/i.test(sanitized)
    ? sanitized : 'project';
}
