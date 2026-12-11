import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupFilenameProjectName } from '../src/projects/backup-filename';

test('backup filename project name removes unsafe characters and trailing dots', () => {
  assert.equal(backupFilenameProjectName('  Alpha/β:*?  '), 'Alphaβ');
  assert.equal(backupFilenameProjectName('Notes...  '), 'Notes');
});

test('backup filename project name falls back for empty and reserved Windows names', () => {
  assert.equal(backupFilenameProjectName(' \u0000<> '), 'project');
  assert.equal(backupFilenameProjectName('con.txt'), 'project');
  assert.equal(backupFilenameProjectName('LPT²'), 'project');
});

test('backup filename project name limits by Unicode characters', () => {
  assert.equal(Array.from(backupFilenameProjectName('界'.repeat(80))).length, 64);
});
