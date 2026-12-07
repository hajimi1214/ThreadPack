"""After root TEST GO, build one test harness and run one Chromium case once."""
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import time


ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
NODE = Path(r"E:\node\node.exe")
RELATIVE = EVIDENCE.relative_to(ROOT).as_posix()
SOURCE_INPUTS = [
    "src/projects/store.ts", "tests/browser/shared-connection-generation.spec.ts",
    f"{RELATIVE}/test-browser-harness.ts", f"{RELATIVE}/test-playwright.config.ts",
    f"{RELATIVE}/test-build-harness.mjs", f"{RELATIVE}/test-execute-run-1.py",
    "package.json", "package-lock.json", "tsconfig.json", "dist/index.html",
    Path("node_modules", "esbuild", "package.json").as_posix(),
    Path("node_modules", "@playwright", "test", "package.json").as_posix(),
    Path("node_modules", "playwright-core", "package.json").as_posix(),
    "node_modules/playwright-core/browsers.json",
]
# Bind every source file before the harness build, then identify the actually
# bundled subset from esbuild's metafile. Only hashes, never user data, are saved.
SOURCE_INPUTS += sorted(path.relative_to(ROOT).as_posix() for path in (ROOT / "src").rglob("*")
                        if path.is_file() and path.suffix in {".ts", ".tsx", ".css"}
                        and path.relative_to(ROOT).as_posix() not in SOURCE_INPUTS)
GENERATED = ["local-run-1/test-browser-harness.js", "test-browser-harness-metafile-run-1.json"]
OUTPUTS = [
    "test-input-before-run-1.json", "test-input-after-run-1.json",
    "test-harness-build-run-1.stdout.txt", "test-harness-build-run-1.stderr.txt",
    "test-run-1.stdout.txt", "test-run-1.stderr.txt", "test-execution-run-1.json",
    "test-playwright-report-run-1.json", "test-browser-observations-run-1.json",
    "test-playwright-output-run-1", "local-run-1",
] + GENERATED


def write_exclusive(name, value):
    body = value if isinstance(value, bytes) else (json.dumps(value, indent=2) + "\n").encode("utf-8")
    with (EVIDENCE / name).open("xb") as output:
        output.write(body)


def file_identity(path):
    return {"path": path, "bytes": (ROOT / path).stat().st_size,
            "sha256": sha256((ROOT / path).read_bytes()).hexdigest()}


def identity():
    return {
        "head": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "files": [file_identity(name) for name in SOURCE_INPUTS],
    }


def invoke(command, timeout):
    started = datetime.now(timezone.utc).isoformat()
    clock = time.monotonic()
    exit_code = None
    invocation_error = None
    try:
        result = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=timeout, env=os.environ.copy())
        stdout, stderr, exit_code = result.stdout, result.stderr, result.returncode
    except subprocess.TimeoutExpired as cause:
        stdout, stderr = cause.stdout or b"", cause.stderr or b""
        invocation_error = "TimeoutExpired"
    except OSError as cause:
        stdout, stderr = b"", b""
        invocation_error = type(cause).__name__
    return {"command": command, "exitCode": exit_code, "invocationErrorType": invocation_error,
            "startedAtUtc": started, "finishedAtUtc": datetime.now(timezone.utc).isoformat(),
            "wrapperDurationSeconds": time.monotonic() - clock}, stdout, stderr


if any((EVIDENCE / name).exists() for name in OUTPUTS):
    raise SystemExit("Run-1 evidence already exists; do not overwrite or rerun.")
if os.environ.get("THREADPACK_TEST_PORT") != "4367":
    raise SystemExit("Root must set THREADPACK_TEST_PORT=4367 for the existing preview.")
if os.environ.get("THREADPACK_BROWSER_CHANNEL") or os.environ.get("THREADPACK_BROWSER_EXECUTABLE"):
    raise SystemExit("This authorized run uses bundled Chromium without a channel/executable override.")

before = identity()
write_exclusive("test-input-before-run-1.json", before)
build_command = [str(NODE), f"{RELATIVE}/test-build-harness.mjs"]
build_result, build_stdout, build_stderr = invoke(build_command, 30)
write_exclusive("test-harness-build-run-1.stdout.txt", build_stdout)
write_exclusive("test-harness-build-run-1.stderr.txt", build_stderr)

test_result = None
test_stdout, test_stderr = b"", b""
artifact_before = []
if build_result["exitCode"] == 0:
    artifact_before = [file_identity(f"{RELATIVE}/{name}") for name in GENERATED]
    command = [str(NODE), "node_modules/@playwright/test/cli.js", "test", "--config",
               f"{RELATIVE}/test-playwright.config.ts", "--project=chromium", "--workers=1", "--retries=0"]
    test_result, test_stdout, test_stderr = invoke(command, 100)
write_exclusive("test-run-1.stdout.txt", test_stdout)
write_exclusive("test-run-1.stderr.txt", test_stderr)
after = identity()
write_exclusive("test-input-after-run-1.json", after)
artifact_after = [file_identity(f"{RELATIVE}/{name}") for name in GENERATED if (EVIDENCE / name).is_file()]

report_path = EVIDENCE / "test-playwright-report-run-1.json"
observations_path = EVIDENCE / "test-browser-observations-run-1.json"
report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.exists() else {}
observations = json.loads(observations_path.read_text(encoding="utf-8")) if observations_path.exists() else {}
metafile_path = EVIDENCE / "test-browser-harness-metafile-run-1.json"
metafile = json.loads(metafile_path.read_text(encoding="utf-8")) if metafile_path.exists() else {}
bundled_inputs = [file_identity(name) for name in metafile.get("inputs", {})]
counts = report.get("stats", {})
result = {
    "scope": "One test-only actual-store browser bundle and one Chromium test, four sequential cross-page generation cases; real IDB and OPFS.",
    "productRuntimeBoundary": "dist/index.html is bound only to the separate shared Web build/check; built UI code was not used for these business operations.",
    "workingDirectory": str(ROOT), "sourceCommit": before["head"],
    "harnessBuildInvocations": 1, "browserTestInvocations": 1 if test_result else 0,
    "harnessBuild": build_result, "browserTest": test_result, "playwrightStats": counts,
    "completedCases": observations.get("completedCases", 0), "expectedCases": 4,
    "caseResults": observations.get("caseResults", []),
    "allRecordedFilesUnchanged": before["files"] == after["files"],
    "gitHeadUnchanged": before["head"] == after["head"],
    "harnessArtifactsUnchangedDuringBrowserTest": artifact_before == artifact_after,
    "harnessArtifacts": artifact_after, "actuallyBundledInputs": bundled_inputs,
    "boundaries": [
        "No production command/build/check invoked by this runner; one test-owned esbuild invocation is recorded separately.",
        "No retry, native picker, external disk handle, permission revocation, screenshot, trace, real client or real user data.",
        "D compares guarded project/shared/update/claim rows; initial expiry is independent and not an all-database zero-write claim.",
        "Claims remain empty: no nonempty eligible task claim fixture was executed.",
        "An old already-started external close may finish; no rollback of its old bytes is asserted.",
    ],
    "logs": {name: {"bytes": len(data), "sha256": sha256(data).hexdigest()} for name, data in [
        ("test-harness-build-run-1.stdout.txt", build_stdout), ("test-harness-build-run-1.stderr.txt", build_stderr),
        ("test-run-1.stdout.txt", test_stdout), ("test-run-1.stderr.txt", test_stderr)]},
}
result["status"] = "PASSED" if (build_result["exitCode"] == 0 and test_result
    and test_result["exitCode"] == 0 and counts.get("expected") == 1 and counts.get("unexpected") == 0
    and counts.get("flaky") == 0 and counts.get("skipped") == 0 and result["completedCases"] == 4
    and result["allRecordedFilesUnchanged"] and result["gitHeadUnchanged"]
    and result["harnessArtifactsUnchangedDuringBrowserTest"]) else "FAILED"
write_exclusive("test-execution-run-1.json", result)
print(json.dumps({key: value for key, value in result.items() if key != "actuallyBundledInputs"}, indent=2))
raise SystemExit(0 if result["status"] == "PASSED" else 1)
