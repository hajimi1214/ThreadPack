import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectRegisterFilename } from '../src/projects/register-filename';

test('register filenames identify each project and preserve the requested register format', () => {
  const first = projectRegisterFilename('12345678-aaaa', 'Checkout / API', 'tasks', 'json');
  const second = projectRegisterFilename('87654321-bbbb', 'Checkout / API', 'tasks', 'json');

  assert.equal(first, 'threadpack-Checkout  API-12345678-tasks.json');
  assert.notEqual(first, second);
  assert.equal(projectRegisterFilename('12345678-aaaa', 'Checkout / API', 'decisions', 'md'),
    'threadpack-Checkout  API-12345678-decisions.md');
});

test('register filenames sanitize project identifiers and reserved names', () => {
  assert.equal(projectRegisterFilename('../bad/name', 'CON.txt', 'decisions', 'json'),
    'threadpack-project-badn-decisions.json');
  assert.equal(projectRegisterFilename('////////', '...', 'tasks', 'md'), 'threadpack-project-project-tasks.md');
});
