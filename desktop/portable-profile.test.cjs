const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { resolvePortableProfilePath } = require('./portable-profile.cjs');

test('single-file portable profile follows the packaged executable directory', () => {
  const executableDirectory = path.resolve(process.cwd(), 'portable-smoke');
  const portableExecutableFile = path.join(executableDirectory, 'ThreadPack.exe');
  assert.equal(resolvePortableProfilePath({
    isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: portableExecutableFile, PORTABLE_EXECUTABLE_DIR: executableDirectory }, args: [],
  }), path.join(executableDirectory, 'data'));
});

test('portable profile environment must be absolute and match the executable directory', () => {
  const executableDirectory = path.resolve(process.cwd(), 'portable-smoke');
  const portableExecutableFile = path.join(executableDirectory, 'ThreadPack.exe');
  assert.throws(() => resolvePortableProfilePath({
    isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: 'ThreadPack.exe', PORTABLE_EXECUTABLE_DIR: executableDirectory }, args: [],
  }), /must be absolute/);
  assert.throws(() => resolvePortableProfilePath({
    isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: portableExecutableFile, PORTABLE_EXECUTABLE_DIR: path.dirname(executableDirectory) }, args: [],
  }), /does not match/);
});

test('directory portable launcher profile and standard app profile remain unchanged', () => {
  const executablePath = path.resolve(process.cwd(), 'bundle', 'ThreadPack.exe');
  assert.equal(resolvePortableProfilePath({
    isPackaged: true, env: { THREADPACK_PORTABLE_PROFILE: '1' }, args: [], executablePath,
  }), path.join(path.dirname(executablePath), 'data'));
  assert.equal(resolvePortableProfilePath({ isPackaged: true, env: {}, args: [], executablePath }), null);
  assert.throws(() => resolvePortableProfilePath({
    isPackaged: false, env: {}, args: ['--threadpack-portable-profile'], executablePath,
  }), /only in packaged builds/);
});
