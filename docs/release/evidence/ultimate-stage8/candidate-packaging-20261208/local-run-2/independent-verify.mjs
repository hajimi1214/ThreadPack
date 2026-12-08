import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = new URL('.', import.meta.url);
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const expectedCommit = '371435478a371a878a3c15bf2fd31ef5061d1f20';
const branch = execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim();
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root, encoding: 'utf8' }).trim();
const trackedStatus = execFileSync('git', ['status', '--porcelain=v1', '--untracked-files=no'], { cwd: root, encoding: 'utf8' });
const version = '1.7.1';
const relativeCandidate = `release/candidates/ThreadPack-${version}-${expectedCommit.slice(0, 7)}-INCOMPLETE`;
const candidate = join(root, relativeCandidate);
const evidence = fileURLToPath(scriptDirectory);
const findings = [];
const results = [];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (name, passed, detail) => {
  results.push({ name, status: passed ? 'VERIFIED' : 'FAILED', detail });
  if (!passed) findings.push(name);
};
const manifestBytes = readFileSync(join(candidate, 'candidate-manifest.json'));
const manifest = JSON.parse(manifestBytes.toString('utf8'));

check('source identity', commit === expectedCommit && manifest.source.commit === expectedCommit && manifest.source.tree === tree && manifest.source.branch === branch,
  { commit, tree, branch, manifestCommit: manifest.source.commit, manifestTree: manifest.source.tree, manifestBranch: manifest.source.branch });
check('tracked worktree clean', trackedStatus.length === 0, { porcelainBytes: Buffer.byteLength(trackedStatus) });
check('candidate status', manifest.status === 'INCOMPLETE' && manifest.source.packageVersion === version, { status: manifest.status, packageVersion: manifest.source.packageVersion });
check('build record', manifest.build.command === 'npm run build' && manifest.build.exitCode === 0 && manifest.build.node === process.version,
  { command: manifest.build.command, exitCode: manifest.build.exitCode, node: manifest.build.node, npm: manifest.build.npm, dependencies: manifest.build.dependencies });

const trackedPaths = execFileSync('git', ['ls-files', '-z'], { cwd: root }).toString('utf8').split('\0').filter(Boolean).sort();
const inputPaths = manifest.inputs.map(input => input.path).sort();
const samePaths = trackedPaths.length === inputPaths.length && trackedPaths.every((path, index) => path === inputPaths[index]);
let validInputs = 0;
let invalidInputs = 0;
for (const input of manifest.inputs) {
  const safe = typeof input.path === 'string' && !input.path.startsWith('/') && !input.path.split('/').includes('..');
  if (!safe) { invalidInputs++; continue; }
  const bytes = readFileSync(join(root, ...input.path.split('/')));
  if (bytes.length === input.bytes && sha256(bytes) === input.sha256) validInputs++;
  else invalidInputs++;
}
check('tracked input inventory and hashes', samePaths && invalidInputs === 0 && validInputs === trackedPaths.length,
  { trackedInputCount: trackedPaths.length, manifestInputCount: manifest.inputs.length, validInputs, invalidInputs, exactPathSet: samePaths });

const entries = readdirSync(candidate, { withFileTypes: true });
const packageNames = entries.map(entry => entry.name).sort();
const listedArtifacts = manifest.files.map(file => file.name).sort();
const expectedNames = [...listedArtifacts, 'candidate-manifest.json', 'SHA256SUMS.txt'].sort();
const regularFiles = entries.every(entry => entry.isFile() && !lstatSync(join(candidate, entry.name)).isSymbolicLink());
check('package file set', regularFiles && entries.length === 7 && expectedNames.length === 7 && packageNames.every((name, index) => name === expectedNames[index]),
  { fileCount: entries.length, fileNames: packageNames });

let artifactsValid = 0;
for (const file of manifest.files) {
  const safeName = typeof file.name === 'string' && basename(file.name) === file.name;
  if (!safeName) continue;
  const bytes = readFileSync(join(candidate, file.name));
  if (bytes.length === file.bytes && sha256(bytes) === file.sha256) artifactsValid++;
}
check('manifest artifact hashes', artifactsValid === manifest.files.length && manifest.files.length === 5,
  { artifactCount: manifest.files.length, validArtifacts: artifactsValid, files: manifest.files.map(({ name, bytes, sha256: hash }) => ({ name, bytes, sha256: hash })) });

const sumsText = readFileSync(join(candidate, 'SHA256SUMS.txt'), 'utf8');
const sumLines = sumsText.trimEnd().split(/\r?\n/).map(line => {
  const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
  return match ? { sha256: match[1], name: match[2] } : null;
});
const expectedSums = [...manifest.files.map(({ name, sha256: hash }) => ({ name, sha256: hash })),
  { name: 'candidate-manifest.json', sha256: sha256(manifestBytes) }].sort((a, b) => a.name.localeCompare(b.name));
const actualSums = sumLines.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
check('checksum manifest', sumLines.length === 6 && sumLines.every(Boolean) && actualSums.length === expectedSums.length && actualSums.every((item, index) => item.name === expectedSums[index].name && item.sha256 === expectedSums[index].sha256),
  { checksumEntries: sumLines.length, manifestChecksum: sha256(manifestBytes), matches: actualSums.length === expectedSums.length && actualSums.every((item, index) => item.name === expectedSums[index].name && item.sha256 === expectedSums[index].sha256) });

const archiveName = `ThreadPack-${version}-source.zip`;
const archivedBytes = readFileSync(join(candidate, archiveName));
const expectedArchive = execFileSync('git', ['archive', '--format=zip', `--prefix=ThreadPack-${version}/`, expectedCommit], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
check('source archive equality', archivedBytes.equals(expectedArchive),
  { archiveBytes: archivedBytes.length, archiveSha256: sha256(archivedBytes), gitArchiveBytes: expectedArchive.length, gitArchiveSha256: sha256(expectedArchive) });

const cliName = `threadpack-${version}.mjs`;
const cliPath = join(candidate, cliName);
const cli = spawnSync(process.execPath, [cliPath, '--help'], { cwd: candidate, windowsHide: true, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
const stdout = cli.stdout ?? Buffer.alloc(0);
const stderr = cli.stderr ?? Buffer.alloc(0);
writeFileSync(join(evidence, 'packaged-cli-help-run-2.stdout.txt'), stdout);
writeFileSync(join(evidence, 'packaged-cli-help-run-2.stderr.txt'), stderr);
check('packaged CLI help', !cli.error && cli.status === 0 && stdout.length > 0 && stderr.length === 0,
  { command: `node ${cliName} --help`, exitCode: cli.status, spawnError: cli.error?.message ?? null, stdoutBytes: stdout.length, stdoutSha256: sha256(stdout), stderrBytes: stderr.length, stderrSha256: sha256(stderr) });

const summary = {
  status: findings.length === 0 ? 'VERIFIED_LIMITED' : 'FAILED',
  source: { repositoryTop: root, branch, commit, tree },
  candidatePath: relativeCandidate,
  candidateManifestSha256: sha256(manifestBytes),
  checkCount: results.length,
  failedCheckCount: findings.length,
  findings,
  checks: results,
  limitations: ['Uses existing local node_modules; no clean install or dependency provenance verification.', 'Validates local source/package consistency and CLI --help only; no product acceptance, cross-machine reproducibility, deployment, or release publication.'],
};
writeFileSync(join(evidence, 'independent-validation-run-2.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
if (findings.length) process.exitCode = 1;
