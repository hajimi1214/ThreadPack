"""Run the authorized three-case output gate spec once against the existing CLI."""
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import time


ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
NODE = Path(r"E:\node\node.exe")
INPUTS = [
    "cli/mcp-output-gate.ts",
    "cli/mcp-input-framer.ts",
    "cli/mcp-server.ts",
    "tests/mcp-output-gate.test.ts",
    "scripts/build-cli.mjs",
    "dist-cli/threadpack.mjs",
    "package.json",
    "tsconfig.json",
    str(Path(__file__).resolve().relative_to(ROOT)).replace("\\", "/"),
]
OUTPUTS = [
    "test-input-before-run-1.json", "test-input-after-run-1.json",
    "test-run-1.stdout.txt", "test-run-1.stderr.txt", "test-execution-run-1.json",
]


def write_exclusive(name, value):
    body = value if isinstance(value, bytes) else (json.dumps(value, indent=2) + "\n").encode("utf-8")
    with (EVIDENCE / name).open("xb") as output:
        output.write(body)


def identity():
    return {
        "head": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "files": [{"path": name, "bytes": (ROOT / name).stat().st_size,
                   "sha256": sha256((ROOT / name).read_bytes()).hexdigest()} for name in INPUTS],
    }


if any((EVIDENCE / name).exists() for name in OUTPUTS):
    raise SystemExit("Run-1 evidence already exists; do not overwrite or rerun.")

command = [str(NODE), "node_modules/tsx/dist/cli.mjs", "--test", "--test-concurrency=1",
           "--test-reporter=tap", "tests/mcp-output-gate.test.ts"]
before = identity()
write_exclusive(OUTPUTS[0], before)
started = datetime.now(timezone.utc).isoformat()
clock = time.monotonic()
exit_code = None
invocation_error = None
try:
    process = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=55)
    stdout, stderr, exit_code = process.stdout, process.stderr, process.returncode
except subprocess.TimeoutExpired as cause:
    stdout, stderr = cause.stdout or b"", cause.stderr or b""
    invocation_error = "TimeoutExpired"
except OSError as cause:
    stdout, stderr = b"", b""
    invocation_error = type(cause).__name__
duration = time.monotonic() - clock
finished = datetime.now(timezone.utc).isoformat()
after = identity()
write_exclusive(OUTPUTS[1], after)
write_exclusive(OUTPUTS[2], stdout)
write_exclusive(OUTPUTS[3], stderr)
tap = stdout.decode("utf-8", errors="replace")
counts = {name: int(match.group(1)) if (match := re.search(rf"^# {name} (\d+)$", tap, re.M)) else None
          for name in ["tests", "pass", "fail", "cancelled", "skipped", "todo"]}
test_duration = re.search(r"^# duration_ms ([\d.]+)$", tap, re.M)
result = {
    "scope": "One targeted three-case source-helper and real built-CLI stdio run; synthetic isolated fixtures only.",
    "command": command, "workingDirectory": str(ROOT), "invocations": 1,
    "startedAtUtc": started, "finishedAtUtc": finished, "wrapperDurationSeconds": duration,
    "exitCode": exit_code, "invocationErrorType": invocation_error, "counts": counts,
    "testReporterDurationMs": float(test_duration.group(1)) if test_duration else None,
    "recordedFileCount": len(INPUTS), "allRecordedFilesUnchanged": before["files"] == after["files"],
    "gitHeadUnchanged": before["head"] == after["head"], "sourceCommit": before["head"],
    "testData": "One temporary version-7 synthetic backup, an existing whitespace inbox, and real controlled Writable streams; no credentials or real client configuration.",
    "boundaries": [
        "No memory/RSS threshold or total-process memory claim.",
        "No full suite, other OS, browser, provider, client registry, account, package or build command.",
        "Temporary fixture bytes and no-extra-files assertions execute inside the real built-stdio case.",
        "No environment variable modifications, retries, snapshots, traces or product-network commands.",
    ],
    "logs": {name: {"bytes": len(data), "sha256": sha256(data).hexdigest()}
             for name, data in [(OUTPUTS[2], stdout), (OUTPUTS[3], stderr)]},
}
result["status"] = "PASSED" if (exit_code == 0 and counts["tests"] == 3 and counts["pass"] == 3
    and counts["fail"] == 0 and counts["cancelled"] == 0 and counts["skipped"] == 0
    and result["allRecordedFilesUnchanged"] and result["gitHeadUnchanged"]) else "FAILED"
write_exclusive(OUTPUTS[4], result)
print(json.dumps(result, indent=2))
raise SystemExit(0 if result["status"] == "PASSED" else 1)
