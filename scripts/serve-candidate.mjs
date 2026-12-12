import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const versionPattern = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9][A-Za-z0-9.-]*)?$/;
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

function candidateFiles(root) {
  const manifestPath = join(root, 'candidate-manifest.json');
  const manifestStat = lstatSync(manifestPath);
  if (!manifestStat.isFile() || manifestStat.isSymbolicLink()) throw new Error('Candidate manifest is unavailable.');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const version = manifest?.source?.packageVersion;
  const versionedHtml = `ThreadPack-${version}.html`;
  if (manifest?.status !== 'INCOMPLETE' || typeof version !== 'string' || !versionPattern.test(version)
    || !manifest.files?.some(file => file.name === versionedHtml)) {
    throw new Error('Candidate manifest is invalid.');
  }

  return new Map([
    ['/', 'index.html'],
    ['/index.html', 'index.html'],
    [`/${versionedHtml}`, versionedHtml],
    ['/sw.js', 'sw.js'],
    ['/import-guide.html', 'import-guide.html'],
    ['/manifest.webmanifest', 'manifest.webmanifest'],
    ['/icons/icon-192.png', 'icons/icon-192.png'],
    ['/icons/icon-512.png', 'icons/icon-512.png'],
    ['/third-party-licenses.txt', 'third-party-licenses.txt'],
  ]);
}

function readCandidateFile(root, relative) {
  let current = root;
  for (const [index, part] of relative.split('/').entries()) {
    current = join(current, part);
    const info = lstatSync(current);
    if (info.isSymbolicLink() || (index < relative.split('/').length - 1 && !info.isDirectory())
      || (index === relative.split('/').length - 1 && !info.isFile())) return null;
  }
  return readFileSync(current);
}

function respond(response, status, message, headers = {}) {
  const body = Buffer.from(message);
  response.writeHead(status, {
    'Content-Length': body.length,
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  response.end(response.req.method === 'HEAD' ? undefined : body);
}

function requestPath(target) {
  if (typeof target !== 'string' || !target.startsWith('/') || target.startsWith('//')) return null;
  const pathname = target.split(/[?#]/, 1)[0];
  if (pathname.includes('%') || pathname.includes('\\') || pathname.includes('\0')
    || pathname.split('/').some(part => part === '.' || part === '..')) return null;
  return pathname;
}

export function startCandidateServer(root, port = 0) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('Port must be an integer from 0 to 65535.');
  const candidateRoot = resolve(root);
  const rootStat = lstatSync(candidateRoot);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Candidate directory is unavailable.');
  const files = candidateFiles(candidateRoot);
  const server = createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      respond(response, 405, 'Method not allowed.\n', { Allow: 'GET, HEAD' });
      return;
    }
    const pathname = requestPath(request.url);
    const relative = pathname && files.get(pathname);
    if (!relative) {
      respond(response, 404, 'Not found.\n');
      return;
    }
    try {
      const body = readCandidateFile(candidateRoot, relative);
      if (!body) {
        respond(response, 404, 'Not found.\n');
        return;
      }
      response.writeHead(200, {
        'Cache-Control': 'no-cache',
        'Content-Length': body.length,
        'Content-Type': contentTypes[relative.slice(relative.lastIndexOf('.'))] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      respond(response, 404, 'Not found.\n');
    }
  });

  return new Promise((resolveServer, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Candidate server did not receive a TCP port.'));
        return;
      }
      resolveServer({ server, url: `http://127.0.0.1:${address.port}/` });
    });
  });
}

export function candidateBrowserLaunch(url, platform = process.platform) {
  const target = new URL(url);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || !target.port
    || target.username || target.password || target.pathname !== '/' || target.search || target.hash) {
    throw new Error('Candidate browser launch must use its local loopback address.');
  }
  if (platform === 'win32') return { command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', target.href] };
  if (platform === 'darwin') return { command: 'open', args: [target.href] };
  if (platform === 'linux') return { command: 'xdg-open', args: [target.href] };
  throw new Error('Automatic browser launch is unavailable on this platform.');
}

function openCandidateBrowser(url) {
  const reportFailure = () => console.error(`Could not open a browser automatically. Open this address manually: ${url}`);
  try {
    const { command, args } = candidateBrowserLaunch(url);
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reportFailure);
    child.once('exit', code => { if (code !== 0) reportFailure(); });
    child.unref();
  } catch {
    reportFailure();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const openBrowser = process.argv.slice(2).includes('--open');
  if (process.argv.slice(2).some(argument => argument !== '--open')) {
    console.error('Usage: node serve-candidate.mjs [--open]');
    process.exitCode = 2;
  } else {
    try {
      const root = new URL('.', import.meta.url);
      const { url } = await startCandidateServer(fileURLToPath(root), 4173);
      console.log(`ThreadPack candidate: ${url}`);
      if (openBrowser) openCandidateBrowser(url);
      console.log('Press Ctrl+C to stop.');
    } catch (error) {
      console.error(error?.code === 'EADDRINUSE'
        ? 'Port 4173 is already in use. Close the existing ThreadPack server, then rerun this command and use the same address: http://127.0.0.1:4173/.'
        : 'Could not start the local candidate server. Run it from a complete candidate package.');
      process.exitCode = 1;
    }
  }
}
