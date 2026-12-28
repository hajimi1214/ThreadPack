const path = require('node:path');

function resolvePortableProfilePath({ isPackaged, env = process.env, args = process.argv, executablePath = process.execPath }) {
  const portableExecutableFile = typeof env.PORTABLE_EXECUTABLE_FILE === 'string' && env.PORTABLE_EXECUTABLE_FILE.trim()
    ? env.PORTABLE_EXECUTABLE_FILE : '';
  if (portableExecutableFile) {
    if (!isPackaged) throw new Error('The single-file portable profile is available only in packaged builds.');
    const portableExecutableDirectory = typeof env.PORTABLE_EXECUTABLE_DIR === 'string'
      ? env.PORTABLE_EXECUTABLE_DIR : '';
    if (!path.isAbsolute(portableExecutableFile) || !path.isAbsolute(portableExecutableDirectory)) {
      throw new Error('The single-file portable executable paths must be absolute.');
    }
    const resolvedFile = path.resolve(portableExecutableFile);
    const resolvedDirectory = path.resolve(portableExecutableDirectory);
    if (path.relative(path.dirname(resolvedFile), resolvedDirectory) !== '') {
      throw new Error('The single-file portable executable directory does not match its path.');
    }
    return path.join(resolvedDirectory, 'data');
  }

  const explicitlyRequested = env.THREADPACK_PORTABLE_PROFILE === '1' || args.includes('--threadpack-portable-profile');
  if (!explicitlyRequested) return null;
  if (!isPackaged) throw new Error('The portable profile is available only in packaged builds.');
  return path.join(path.dirname(executablePath), 'data');
}

module.exports = { resolvePortableProfilePath };
