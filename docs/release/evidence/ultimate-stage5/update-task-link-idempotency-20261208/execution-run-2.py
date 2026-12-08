"""Run exactly one timeout-only retry of the focused MCP test; preserve RUN1 evidence."""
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
TEST_PATTERN = (
    "^MCP task leases prevent duplicate owners and bind result proposals to an active claim$"
)
TEST_COMMAND = [
    NODE, "node_modules/tsx/dist/cli.mjs", "--test", "--test-concurrency=1",
    "--test-reporter=tap", f"--test-name-pattern={TEST_PATTERN}", "tests/mcp.test.ts",
]
RUN1_JSON = "execution-run-1.json"
RUN1_RUNNER = (
    "docs/release/evidence/ultimate-stage5/"
    "update-task-link-idempotency-20261208/execution-run-1.py"
)
RUN2_RUNNER = Path(__file__).resolve().relative_to(ROOT).as_posix()
SOURCE_PATHS = [
    "cli/mcp-server.ts", "tests/mcp.test.ts", "cli/index.ts", "scripts/build-cli.mjs",
    "cli/mcp-client-registry.ts", "package.json", "package-lock.json", "tsconfig.json",
]
INPUTS = SOURCE_PATHS + [RUN1_RUNNER, RUN2_RUNNER]
OUTPUTS = [
    "execution-run-2.json", "input-before-run-2.json", "input-after-run-2.json",
    "test-run-2.stdout.txt", "test-run-2.stderr.txt",
]
TIMEOUT_SECONDS = 480


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def write_new(name, value):
    body = value if isinstance(value, bytes) else (
        json.dumps(value, indent=2, ensure_ascii=False) + "\n"
    ).encode("utf-8")
    with (OUT / name).open("xb") as output:
        output.write(body)


def file_identity(path):
    target = ROOT / path
    if not target.is_file():
        return {"path": path, "exists": False}
    data = target.read_bytes()
    return {"path": path, "bytes": len(data), "sha256": sha256(data).hexdigest()}


def same_git_state_and_sources(left, right):
    return (
        left["head"] == right["head"]
        and left["branch"] == right["branch"]
        and left["inputs"] == right["inputs"]
        and left["productionCli"] == right["productionCli"]
    )


def identity():
    return {
        "head": subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
        ).strip(),
        "branch": subprocess.check_output(
            ["git", "branch", "--show-current"], cwd=ROOT, text=True
        ).strip(),
        "inputs": [file_identity(path) for path in INPUTS],
        "productionCli": file_identity("dist-cli/threadpack.mjs"),
    }


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def check_log_identity(step, stream):
    expected_path = f"{step['step']}-run-1.{stream}.txt"
    expected = next((item for item in step.get("logs", [])
                     if item.get("path") == (OUT / expected_path).relative_to(ROOT).as_posix()), None)
    require(expected is not None, f"RUN1 lacks the recorded {expected_path} identity.")
    actual = file_identity(expected_path_relative_to_root(expected_path))
    require(actual == expected, f"RUN1 {expected_path} differs from its recorded identity.")


def expected_path_relative_to_root(name):
    return (OUT / name).relative_to(ROOT).as_posix()


def validate_run1(run1):
    require(run1.get("status") == "FAILED", "RUN1 must remain pinned as FAILED.")
    require(run1.get("commandInvocations") == 3, "RUN1 must contain exactly its original three invocations.")
    require(run1.get("selectedInputsHeadBranchAndFinalCliStable") is True,
            "RUN1 did not record stable selected inputs, HEAD, branch, and final CLI.")
    steps = run1.get("steps", [])
    require([step.get("step") for step in steps] == ["build-cli", "check", "test"],
            "RUN1 step sequence is not the frozen build/check/test sequence.")
    build, check, failed_test = steps
    for step in (build, check):
        require(step.get("status") == "PASSED" and step.get("exitCode") == 0
                and step.get("invocationErrorType") is None,
                f"RUN1 {step.get('step')} was not a recorded successful invocation.")
        require(step.get("selectedInputsHeadBranchStable") is True
                and step.get("productionCliConditionMet") is True,
                f"RUN1 {step.get('step')} identity checks did not pass.")
        require(step.get("before", {}).get("head") == run1["before"].get("head")
                and step.get("after", {}).get("head") == run1["before"].get("head")
                and step.get("before", {}).get("branch") == run1["before"].get("branch")
                and step.get("after", {}).get("branch") == run1["before"].get("branch")
                and step.get("before", {}).get("inputs") == run1["before"].get("inputs")
                and step.get("after", {}).get("inputs") == run1["before"].get("inputs"),
                f"RUN1 {step.get('step')} source/HEAD/branch identity is inconsistent.")
        for stream in ("stdout", "stderr"):
            check_log_identity(step, stream)

    built_cli = build["after"].get("productionCli")
    require(built_cli and built_cli.get("exists") is not False,
            "RUN1 build did not produce an identified production CLI.")
    require(check.get("before", {}).get("productionCli") == built_cli
            and check.get("after", {}).get("productionCli") == built_cli
            and run1.get("after", {}).get("productionCli") == built_cli,
            "RUN1 build/check/final production CLI identities do not agree.")

    require(failed_test.get("status") == "FAILED"
            and failed_test.get("invocationErrorType") == "TimeoutExpired"
            and failed_test.get("exitCode") is None,
            "RUN1 test did not fail specifically by timeout; RUN2 is only authorized for that case.")
    require(failed_test.get("selectedInputsHeadBranchStable") is True
            and failed_test.get("productionCliConditionMet") is True
            and failed_test.get("before", {}).get("head") == run1["before"].get("head")
            and failed_test.get("after", {}).get("head") == run1["before"].get("head")
            and failed_test.get("before", {}).get("branch") == run1["before"].get("branch")
            and failed_test.get("after", {}).get("branch") == run1["before"].get("branch")
            and failed_test.get("before", {}).get("inputs") == run1["before"].get("inputs")
            and failed_test.get("after", {}).get("inputs") == run1["before"].get("inputs"),
            "RUN1 timeout step did not preserve its recorded source/HEAD/branch identities.")
    require(failed_test.get("command") == TEST_COMMAND,
            "RUN1 test argv differs from the one authorized for this retry.")
    require(failed_test.get("before", {}).get("productionCli") == built_cli
            and failed_test.get("after", {}).get("productionCli") == built_cli,
            "RUN1 test did not preserve the production CLI identity.")
    check_log_identity(failed_test, "stdout")
    check_log_identity(failed_test, "stderr")
    failed_stdout = (OUT / "test-run-1.stdout.txt").read_bytes()
    require(failed_stdout == b"TAP version 13\n",
            "RUN1 timeout output is no longer the reviewed no-assertion TAP output.")

    for name, recorded in (("input-before-run-1.json", run1["before"]),
                           ("input-after-run-1.json", run1["after"])):
        evidence = read_json(OUT / name)
        require(evidence == recorded, f"RUN1 {name} disagrees with the frozen execution record.")

    run1_inputs = {item["path"]: item for item in run1["before"].get("inputs", [])}
    current_run1_runner = file_identity(RUN1_RUNNER)
    require(current_run1_runner == run1_inputs.get(RUN1_RUNNER),
            "RUN1 runner no longer matches its recorded source identity.")
    expected_sources = [run1_inputs.get(path) for path in SOURCE_PATHS]
    require(all(item is not None for item in expected_sources), "RUN1 lacks one or more source identities.")
    return {
        "head": run1["before"]["head"],
        "branch": run1["before"]["branch"],
        "sources": expected_sources,
        "productionCli": built_cli,
        "buildDurationSeconds": build.get("durationSeconds"),
        "checkDurationSeconds": check.get("durationSeconds"),
        "run1TimeoutSeconds": failed_test.get("durationSeconds"),
    }


def validate_current(current, pinned):
    require(current.get("head") == pinned["head"], "HEAD changed from the RUN1 candidate.")
    require(current.get("branch") == pinned["branch"], "Branch changed from the RUN1 candidate.")
    current_sources = [item for item in current.get("inputs", [])
                       if item.get("path") in SOURCE_PATHS]
    require(current_sources == pinned["sources"], "One or more source inputs changed since RUN1.")
    run1_runner = next((item for item in current.get("inputs", [])
                        if item.get("path") == RUN1_RUNNER), None)
    require(run1_runner is not None and run1_runner.get("exists") is not False,
            "RUN1 runner identity is missing from the current state.")
    require(current.get("productionCli") == pinned["productionCli"],
            "Production CLI differs from the successfully built RUN1 artifact.")


def parse_tap_counts(stdout):
    text = stdout.decode("utf-8", "replace")
    counts = {}
    for label in ["tests", "pass", "fail", "cancelled", "skipped", "todo"]:
        match = re.search(r"(?m)^# " + label + r" (\d+)\s*$", text)
        if match:
            counts[label] = int(match.group(1))
    return counts


for name in OUTPUTS:
    require(not (OUT / name).exists(),
            f"RUN2 output already exists ({name}); preserve it and do not rerun or overwrite.")

run1 = read_json(OUT / RUN1_JSON)
pinned = validate_run1(run1)
before = identity()
require(not any(item.get("exists") is False for item in before["inputs"]),
        "A selected run input is missing; no test was executed.")
validate_current(before, pinned)

# The first run reached repeated lease-cycle subprocess activity (19 inbox lines,
# 26 client-registry files and one lock at cancellation) but emitted no assertion.
# Its 180.062-second timeout is therefore insufficient evidence of test failure.
# 480 seconds is 2.67x that observed duration, allowing the same single test to
# finish its ten claim/renew/release cycles while keeping the retry finite.
write_new("input-before-run-2.json", before)
started = datetime.now(timezone.utc).isoformat()
step_before = identity()
clock = time.monotonic()
exit_code = None
error_type = None
try:
    result = subprocess.run(
        TEST_COMMAND, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, timeout=TIMEOUT_SECONDS,
    )
    stdout, stderr, exit_code = result.stdout, result.stderr, result.returncode
except subprocess.TimeoutExpired as cause:
    stdout, stderr, error_type = cause.stdout or b"", cause.stderr or b"", "TimeoutExpired"
except OSError as cause:
    stdout, stderr, error_type = b"", b"", type(cause).__name__
duration = time.monotonic() - clock
if isinstance(stdout, str):
    stdout = stdout.encode("utf-8", "replace")
if isinstance(stderr, str):
    stderr = stderr.encode("utf-8", "replace")
write_new("test-run-2.stdout.txt", stdout)
write_new("test-run-2.stderr.txt", stderr)
step_after = identity()
after = identity()
write_new("input-after-run-2.json", after)
counts = parse_tap_counts(stdout)
identity_stable = (same_git_state_and_sources(step_before, step_after)
                   and same_git_state_and_sources(before, step_before)
                   and same_git_state_and_sources(before, step_after)
                   and same_git_state_and_sources(before, after))
try:
    validate_current(after, pinned)
    pinned_cli_stable = True
except SystemExit:
    pinned_cli_stable = False

counts_complete = all(key in counts for key in ["pass", "fail", "cancelled", "skipped", "todo"])
test_passed = (
    exit_code == 0 and error_type is None and counts_complete
    and counts.get("pass") == 1 and counts.get("fail") == 0
    and counts.get("cancelled") == 0 and counts.get("todo") == 0
)
status = "PASSED" if identity_stable and pinned_cli_stable and test_passed else "FAILED"
summary = {
    "scope": "One RUN2 invocation of the same focused test after the RUN1 timeout; no build/check repeat.",
    "status": status,
    "startedAtUtc": started,
    "finishedAtUtc": datetime.now(timezone.utc).isoformat(),
    "workingDirectory": str(ROOT),
    "command": TEST_COMMAND,
    "timeoutSeconds": TIMEOUT_SECONDS,
    "timeoutBasis": {
        "run1TimedOutAfterSeconds": pinned["run1TimeoutSeconds"],
        "run1ObservedFixtureAtCancellation": {
            "inboxLines": 19, "clientRegistryFiles": 26, "registryLockFiles": 1,
        },
        "testContainsTenLeaseCycles": True,
        "reason": "RUN1 reached repeated lease-cycle subprocess activity but emitted no assertion; 480 seconds is 2.67x the observed 180.062-second timeout to permit this same bounded test to finish.",
    },
    "run1Prerequisites": {
        "run1ExecutionStatus": run1.get("status"),
        "buildCliStatus": "PASSED",
        "checkStatus": "PASSED",
        "buildDurationSeconds": pinned["buildDurationSeconds"],
        "checkDurationSeconds": pinned["checkDurationSeconds"],
        "productionCli": pinned["productionCli"],
        "failedTestStatusPreserved": "FAILED_TIMEOUT",
    },
    "before": before,
    "test": {
        "exitCode": exit_code,
        "invocationErrorType": error_type,
        "durationSeconds": duration,
        "tapCounts": counts,
        "tapCountsComplete": counts_complete,
        "expectedCounts": {"pass": 1, "fail": 0, "cancelled": 0, "todo": 0},
        "skippedCountRecorded": counts.get("skipped"),
        "status": "PASSED" if test_passed else "FAILED",
        "logs": [
            file_identity(expected_path_relative_to_root("test-run-2.stdout.txt")),
            file_identity(expected_path_relative_to_root("test-run-2.stderr.txt")),
        ],
    },
    "after": after,
    "sourceHeadBranchAndProductionCliStable": identity_stable and pinned_cli_stable,
    "commandInvocations": 1,
    "boundaries": [
        "The test before hook builds cli/index.ts into a temporary CLI bundle and the test executes that current-source bundle.",
        "The production dist-cli/threadpack.mjs was built in RUN1, is identity-pinned here, and is not executed by this test.",
        "The fixture is synthetic; no real client, provider, or signed identity participates.",
        "A passing TAP result covers this single filtered case only; nonmatching tests are skipped and are not regression evidence.",
        "RUN1 remains FAILED due to timeout even if this separate RUN2 invocation passes.",
    ],
}
write_new("execution-run-2.json", summary)
print(json.dumps({
    "status": status,
    "timeoutSeconds": TIMEOUT_SECONDS,
    "test": {key: summary["test"][key] for key in [
        "exitCode", "invocationErrorType", "durationSeconds", "tapCounts", "status"]},
    "sourceHeadBranchAndProductionCliStable": summary["sourceHeadBranchAndProductionCliStable"],
}, indent=2))
raise SystemExit(0 if status == "PASSED" else 1)
