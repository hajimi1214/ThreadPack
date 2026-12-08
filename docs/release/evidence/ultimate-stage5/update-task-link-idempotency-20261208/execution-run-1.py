"""Execute one CLI build, type check and focused source-built MCP test; never overwrite evidence."""
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import time


ROOT = Path(__file__).resolve().parents[5]
OUT = Path(__file__).resolve().parent
NODE = r"E:\node\node.exe"
NPM = r"E:\node\node_modules\npm\bin\npm-cli.js"
INPUTS = [
    "cli/mcp-server.ts", "tests/mcp.test.ts", "cli/index.ts", "scripts/build-cli.mjs",
    "cli/mcp-client-registry.ts",
    "package.json", "package-lock.json", "tsconfig.json",
    Path(__file__).relative_to(ROOT).as_posix(),
]
STEPS = [
    ("build-cli", [NODE, NPM, "run", "build:cli"]),
    ("check", [NODE, NPM, "run", "check"]),
    ("test", [NODE, "node_modules/tsx/dist/cli.mjs", "--test", "--test-concurrency=1",
              "--test-reporter=tap", "--test-name-pattern="
              "^MCP task leases prevent duplicate owners and bind result proposals to an active claim$",
              "tests/mcp.test.ts"]),
]
OUTPUTS = ["execution-run-1.json", "input-before-run-1.json", "input-after-run-1.json"] + [
    f"{name}-run-1.{stream}.txt" for name, _ in STEPS for stream in ["stdout", "stderr"]
]


def write_new(name, value):
    body = value if isinstance(value, bytes) else (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    with (OUT / name).open("xb") as output:
        output.write(body)


def file_identity(path):
    target = ROOT / path
    if not target.is_file():
        return {"path": path, "exists": False}
    data = target.read_bytes()
    return {"path": path, "bytes": len(data), "sha256": sha256(data).hexdigest()}


def identity():
    return {
        "head": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "branch": subprocess.check_output(["git", "branch", "--show-current"], cwd=ROOT, text=True).strip(),
        "inputs": [file_identity(path) for path in INPUTS],
        "productionCli": file_identity("dist-cli/threadpack.mjs"),
    }


if any((OUT / name).exists() for name in OUTPUTS):
    raise SystemExit("Run-1 output already exists; preserve it and do not rerun automatically.")
before = identity()
if any(item.get("exists") is False for item in before["inputs"]):
    raise SystemExit("A selected input is missing; no command was executed.")
write_new("input-before-run-1.json", before)
started = datetime.now(timezone.utc).isoformat()
results = []
for name, command in STEPS:
    step_before = identity()
    step_started = datetime.now(timezone.utc).isoformat()
    clock = time.monotonic()
    error_type = None
    exit_code = None
    try:
        result = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
        stdout, stderr, exit_code = result.stdout, result.stderr, result.returncode
    except subprocess.TimeoutExpired as cause:
        stdout, stderr, error_type = cause.stdout or b"", cause.stderr or b"", "TimeoutExpired"
    except OSError as cause:
        stdout, stderr, error_type = b"", b"", type(cause).__name__
    duration = time.monotonic() - clock
    write_new(f"{name}-run-1.stdout.txt", stdout)
    write_new(f"{name}-run-1.stderr.txt", stderr)
    step_after = identity()
    stable = (step_before["inputs"] == step_after["inputs"] == before["inputs"]
              and step_before["head"] == step_after["head"] == before["head"]
              and step_before["branch"] == step_after["branch"] == before["branch"])
    expected_artifact = results[-1]["after"]["productionCli"] if results else before["productionCli"]
    artifact_ok = (step_after["productionCli"].get("exists") is not False if name == "build-cli"
                   else step_before["productionCli"] == step_after["productionCli"] == expected_artifact)
    counts = {}
    if name == "test":
        for label in ["tests", "pass", "fail", "cancelled", "skipped", "todo"]:
            match = re.search(r"(?m)^# " + label + r" (\d+)\s*$", stdout.decode("utf-8", "replace"))
            if match:
                counts[label] = int(match.group(1))
    passed = (exit_code == 0 and error_type is None and stable and artifact_ok
              and (name != "test" or counts.get("pass") == 1 and counts.get("fail") == 0
                   and counts.get("cancelled") == 0 and counts.get("todo") == 0))
    results.append({"step": name, "command": command, "exitCode": exit_code,
                    "startedAtUtc": step_started, "finishedAtUtc": datetime.now(timezone.utc).isoformat(),
                    "invocationErrorType": error_type, "durationSeconds": duration,
                    "before": step_before, "after": step_after, "selectedInputsHeadBranchStable": stable,
                    "productionCliConditionMet": artifact_ok, "tapCounts": counts,
                    "status": "PASSED" if passed else "FAILED",
                    "logs": [file_identity((OUT / f"{name}-run-1.{stream}.txt").relative_to(ROOT).as_posix())
                             for stream in ["stdout", "stderr"]]})
    if not passed:
        break
after = identity()
write_new("input-after-run-1.json", after)
final_stable = (before["inputs"] == after["inputs"] and before["head"] == after["head"]
                and before["branch"] == after["branch"]
                and after["productionCli"] == results[-1]["after"]["productionCli"])
summary = {
    "scope": "One production CLI build, one type check and one filtered MCP test; stop at the first failed dependency.",
    "startedAtUtc": started, "finishedAtUtc": datetime.now(timezone.utc).isoformat(),
    "workingDirectory": str(ROOT), "before": before, "after": after, "steps": results,
    "selectedInputsHeadBranchAndFinalCliStable": final_stable,
    "commandInvocations": len(results), "status": "PASSED" if final_stable and len(results) == 3 and all(
        item["status"] == "PASSED" for item in results) else "FAILED",
    "boundaries": [
        "The test before hook builds cli/index.ts into a temporary CLI bundle and executes that current-source bundle.",
        "The production dist-cli/threadpack.mjs is built and identified, but is not executed by this test.",
        "The synthetic fixture issues temporary local credentials; no real client or provider participates.",
        "The taskId and claimId changed-key retries must each reject with RPC -32000 and preserve the fixture inbox text.",
        "Nonmatching tests are filtered out, not evidence of regression coverage; this is not the full suite.",
        "Selected input hashes are limited identity records, not complete dependency or host attestation.",
    ],
}
write_new("execution-run-1.json", summary)
print(json.dumps({"status": summary["status"], "steps": [{key: step[key] for key in [
    "step", "exitCode", "durationSeconds", "tapCounts", "status"]} for step in results]}, indent=2))
raise SystemExit(0 if summary["status"] == "PASSED" else 1)
