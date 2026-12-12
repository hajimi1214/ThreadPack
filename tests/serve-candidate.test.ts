import assert from 'node:assert/strict';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import type { Server } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';

const launcherUrl = new URL('../scripts/serve-candidate.mjs', import.meta.url);
const staticFiles = [
  ['/index.html', '<!doctype html><title>candidate index</title>'],
  ['/ThreadPack-1.2.3.html', '<!doctype html><title>versioned candidate</title>'],
  ['/sw.js', 'self.addEventListener("fetch", () => {});'],
  ['/import-guide.html', '<!doctype html><title>candidate import guide</title>'],
  ['/manifest.webmanifest', '{"name":"ThreadPack candidate"}'],
  ['/icons/icon-192.png', 'fixture-icon-192'],
  ['/icons/icon-512.png', 'fixture-icon-512'],
  ['/third-party-licenses.txt', 'Synthetic third-party notices.'],
] as const;

let root: string | undefined;
let server: Server | undefined;
let origin: string;

before(async () => {
  const candidateRoot = await mkdtemp(join(tmpdir(), 'threadpack-candidate-server-'));
  root = candidateRoot;
  await mkdir(join(candidateRoot, 'icons'));
  await Promise.all([
    ...staticFiles.map(([path, content]) => writeFile(join(candidateRoot, path.replace(/^\//, '')), content)),
    writeFile(join(candidateRoot, 'package.json'), 'must never be served'),
    writeFile(join(candidateRoot, 'candidate-manifest.json'), JSON.stringify({
      status: 'INCOMPLETE', source: { packageVersion: '1.2.3' }, files: [{ name: 'ThreadPack-1.2.3.html' }],
    })),
  ]);
  const launcher = await import(launcherUrl.href) as {
    startCandidateServer: (directory: string, port?: number) => Promise<{ server: Server; url: string }>;
  };
  const started = await launcher.startCandidateServer(candidateRoot, 0);
  server = started.server;
  const address = server.address();
  assert.ok(address && typeof address !== 'string', 'The launcher must expose its listening TCP address.');
  origin = new URL(started.url).origin;
  assert.equal(new URL(started.url).hostname, '127.0.0.1');
  assert.equal(new URL(started.url).port, String(address.port));
});

after(async () => {
  if (server?.listening) {
    await new Promise<void>((resolveClose, rejectClose) => {
      server!.close(error => error ? rejectClose(error) : resolveClose());
    });
  }
  if (root) {
    const target = resolve(root);
    assert.equal(dirname(target), resolve(tmpdir()), 'Fixture cleanup must stay directly under the OS temporary directory.');
    assert.ok(basename(target).startsWith('threadpack-candidate-server-'), 'Fixture cleanup must target only this test prefix.');
    await rm(target, { recursive: true, force: true });
  }
});

test('candidate server binds only to IPv4 loopback', () => {
  const address = server?.address();
  assert.ok(address && typeof address !== 'string');
  assert.equal(address.address, '127.0.0.1');
});

test('candidate browser launch only accepts local HTTP loopback URLs', async () => {
  const launcher = await import(launcherUrl.href) as {
    candidateBrowserLaunch: (url: string, platform?: string) => { command: string; args: string[] };
  };
  const url = 'http://127.0.0.1:4173/';
  assert.deepEqual(launcher.candidateBrowserLaunch(url, 'win32'), {
    command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url],
  });
  assert.deepEqual(launcher.candidateBrowserLaunch(url, 'darwin'), { command: 'open', args: [url] });
  assert.deepEqual(launcher.candidateBrowserLaunch(url, 'linux'), { command: 'xdg-open', args: [url] });
  for (const unsafe of ['https://127.0.0.1:4173/', 'http://localhost:4173/', 'http://127.0.0.1:4173/?x=1',
    'http://user@127.0.0.1:4173/']) {
    assert.throws(() => launcher.candidateBrowserLaunch(unsafe, 'win32'));
  }
});

test('candidate server maps the root request to the packaged index', async () => {
  const response = await fetch(`${origin}/`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), staticFiles[0][1]);
});

for (const [pathname, expected] of staticFiles) {
  if (pathname === '/index.html') continue;
  test(`candidate server serves allowlisted ${pathname}`, async () => {
    const response = await fetch(`${origin}${pathname}`);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), expected);
  });
}

test('candidate server refuses an encoded path traversal without exposing files outside the candidate root', async () => {
  const response = await fetch(`${origin}/%2e%2e%2fpackage.json`);
  const body = await response.text();
  assert.ok(response.status >= 400 && response.status < 500, `Unexpected traversal response: ${response.status}`);
  assert.ok(!body.includes('must never be served'));
});

test('candidate server refuses unlisted files', async () => {
  const response = await fetch(`${origin}/package.json`);
  assert.ok(response.status >= 400 && response.status < 500, `Unexpected unlisted-file response: ${response.status}`);
});

for (const method of ['POST', 'PUT', 'DELETE']) {
  test(`candidate server refuses ${method} requests`, async () => {
    const response = await fetch(`${origin}/`, { method });
    assert.ok(response.status >= 400 && response.status < 500, `Unexpected ${method} response: ${response.status}`);
  });
}

test('candidate server accepts HEAD without returning a body', async () => {
  const response = await fetch(`${origin}/index.html`, { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
});

test('candidate CLI requests the stable loopback port without binding a real socket', async () => {
  assert.ok(root);
  const source = await readFile(launcherUrl, 'utf8');
  const httpImport = "import { createServer } from 'node:http';";
  assert.ok(source.includes(httpImport), 'The synthetic CLI must replace the actual HTTP server import.');
  const cli = join(root, 'serve-candidate-cli.mjs');
  await writeFile(cli, source.replace(httpImport, `const createServer = () => ({
    once() {}, off() {}, close() {},
    listen(port, host, onListening) {
      if (port !== 4173 || host !== '127.0.0.1') throw new Error('Unexpected CLI bind request.');
      onListening();
    },
    address() { return { port: 4173 }; },
  });`));
  const result = spawnSync(process.execPath, [cli], {
    cwd: root, encoding: 'utf8', timeout: 5_000, windowsHide: true,
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /ThreadPack candidate: http:\/\/127\.0\.0\.1:4173\//);
});

test('candidate launchers open only after listening and report browser failures without stopping the server', async () => {
  assert.ok(root);
  for (const launcher of ['start-threadpack.cmd', 'start-threadpack-portable.cmd']) {
    assert.match(await readFile(new URL(`../scripts/${launcher}`, import.meta.url), 'utf8'), /serve-candidate\.mjs" --open/);
  }
  const source = await readFile(launcherUrl, 'utf8');
  const httpImport = "import { createServer } from 'node:http';";
  const spawnImport = "import { spawn } from 'node:child_process';";
  assert.ok(source.includes(httpImport) && source.includes(spawnImport));
  for (const mode of ['manual', 'opened', 'error', 'exit-failure']) {
    const cli = join(root, `serve-candidate-open-${mode}.mjs`);
    await writeFile(cli, source.replace(httpImport, `let listening = false;
      const createServer = () => ({
        once() {}, off() {}, close() {},
        listen(port, host, ready) {
          if (port !== 4173 || host !== '127.0.0.1') throw new Error('Unexpected bind.');
          listening = true; ready();
        },
        address() { return { port: 4173 }; },
      });`).replace(spawnImport, `const spawn = (command, args, options) => {
        if (!listening || ${JSON.stringify(mode)} === 'manual') throw new Error('Unexpected browser launch.');
        const expected = candidateBrowserLaunch('http://127.0.0.1:4173/');
        if (command !== expected.command || JSON.stringify(args) !== JSON.stringify(expected.args)
          || options.windowsHide !== true || options.stdio !== 'ignore' || options.shell) throw new Error('Unexpected browser command.');
        console.log('Synthetic browser launch requested.');
        return {
          once(event, callback) {
            if (event === 'error' && ${JSON.stringify(mode)} === 'error') setImmediate(() => callback(new Error('Synthetic failure.')));
            if (event === 'exit' && ${JSON.stringify(mode)} === 'exit-failure') setImmediate(() => callback(1));
          },
          unref() {},
        };
      };`));
    const result: SpawnSyncReturns<string> = spawnSync(process.execPath, [cli, ...(mode === 'manual' ? [] : ['--open'])], {
      cwd: root, encoding: 'utf8', timeout: 5_000, windowsHide: true,
    });
    assert.equal(result.status, 0, `${mode}: ${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /ThreadPack candidate: http:\/\/127\.0\.0\.1:4173\//);
    if (mode === 'manual') assert.doesNotMatch(result.stdout, /Synthetic browser launch requested/);
    else assert.match(result.stdout, /Synthetic browser launch requested/);
    if (mode === 'error' || mode === 'exit-failure') {
      assert.match(result.stderr, /Open this address manually: http:\/\/127\.0\.0\.1:4173\//);
    } else assert.equal(result.stderr, '');
  }
});
