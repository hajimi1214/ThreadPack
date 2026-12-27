import { spawn } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = join(root, 'desktop', 'electron-builder.json');
const builderPath = join(root, 'node_modules', 'electron-builder', 'cli.js');

function expandArtifactName(template, version) {
  if (typeof template !== 'string' || template.length === 0) throw new Error('Windows artifact name is not configured.');
  const name = template.replaceAll('${version}', version).replaceAll('${arch}', 'x64').replaceAll('${ext}', 'exe');
  if (name.includes('${') || basename(name) !== name || name === '.' || name === '..') {
    throw new Error('Windows artifact name contains an unsupported path or template.');
  }
  return name;
}

export function resolveWindowsArtifactPaths(projectRoot, version, config) {
  if (typeof version !== 'string' || !version || typeof config?.directories?.output !== 'string') {
    throw new Error('Windows package version or output directory is not configured.');
  }
  const outputDirectory = resolve(projectRoot, config.directories.output);
  return [
    join(outputDirectory, expandArtifactName(config.nsis?.artifactName, version)),
    join(outputDirectory, expandArtifactName(config.portable?.artifactName, version)),
  ];
}

export function validateWindowsArtifacts(paths, buildStartedAt) {
  const failures = [];
  for (const path of paths) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat?.isFile()) {
      failures.push(`${basename(path)} is missing or is not a regular file`);
    } else if (stat.size === 0) {
      failures.push(`${basename(path)} is empty`);
    } else if (stat.mtimeMs < buildStartedAt) {
      failures.push(`${basename(path)} was not produced by this build`);
    }
  }
  if (failures.length) throw new Error(`Windows package artifact validation failed: ${failures.join('; ')}`);
  return paths;
}

async function runBuilder() {
  if (process.platform !== 'win32') throw new Error('Windows desktop packaging must run on Windows.');
  const packageMetadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const artifacts = resolveWindowsArtifactPaths(root, packageMetadata.version, config);
  const buildStartedAt = Date.now();
  const child = spawn(process.execPath, [builderPath, '--config', configPath, '--win', 'nsis', 'portable', '--x64', '--publish', 'never'], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  const exitCode = await new Promise((resolveExit, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolveExit(code ?? (signal ? 1 : 0)));
  });
  if (exitCode !== 0) {
    process.exitCode = exitCode;
    return;
  }
  validateWindowsArtifacts(artifacts, buildStartedAt);
  process.stdout.write(`Verified newly generated Windows desktop artifacts: ${artifacts.map(basename).join(', ')}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runBuilder().catch(error => {
    process.stderr.write(`Windows desktop packaging failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
    process.exitCode = 1;
  });
}
