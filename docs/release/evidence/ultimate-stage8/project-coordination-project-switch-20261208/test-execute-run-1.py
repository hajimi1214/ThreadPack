"""After root RUN GO, execute one production-UI Chromium case exactly once."""
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import time
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
NODE = Path(r"E:\node\node.exe")
RELATIVE = EVIDENCE.relative_to(ROOT).as_posix()
PREVIEW = "http://127.0.0.1:4367/"
SOURCE_INPUTS = [
    "src/projects/ProjectLibrary.tsx", "src/projects/store.ts", "src/projects/memory-types.ts",
    "src/locales/en.ts", "src/locales/zh.ts", "src/locales/ja.ts", "src/locales/fr.ts", "src/locales/es.ts",
    "tests/browser/project-coordination-project-switch.spec.ts", "playwright.config.ts",
    f"{RELATIVE}/test-browser-harness.ts", f"{RELATIVE}/test-playwright.config.ts",
    f"{RELATIVE}/test-execute-run-1.py", f"{RELATIVE}/independent-source-review.json",
    f"{RELATIVE}/build-web-execute-run-1.py", f"{RELATIVE}/build-web-execution-run-1.json",
    f"{RELATIVE}/build-web-run-1.stdout.txt", f"{RELATIVE}/build-web-run-1.stderr.txt",
    "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts", "scripts/pwa-plugin.ts",
    Path("node_modules", "@playwright", "test", "package.json").as_posix(),
    Path("node_modules", "playwright-core", "package.json").as_posix(),
    "node_modules/playwright-core/browsers.json", "dist/index.html",
]
OUTPUTS = [
    "test-input-before-run-1.json", "test-input-after-run-1.json",
    "test-run-1.stdout.txt", "test-run-1.stderr.txt", "test-execution-run-1.json",
    "test-playwright-report-run-1.json", "test-browser-observations-run-1.json", "local-run-1",
]


def write_exclusive(name, value):
    body = value if isinstance(value, bytes) else (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    with (EVIDENCE / name).open("xb") as output:
        output.write(body)


def file_identity(path):
    data = (ROOT / path).read_bytes()
    return {"path": path, "bytes": len(data), "sha256": sha256(data).hexdigest()}


def identity():
    with urlopen(PREVIEW, timeout=10) as response:
        served = response.read()
    return {
        "head": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "branch": subprocess.check_output(["git", "branch", "--show-current"], cwd=ROOT, text=True).strip(),
        "files": [file_identity(name) for name in SOURCE_INPUTS],
        "preview": {"url": PREVIEW, "bytes": len(served), "sha256": sha256(served).hexdigest()},
    }


if any((EVIDENCE / name).exists() for name in OUTPUTS):
    raise SystemExit("Run-1 evidence already exists; preserve it and do not rerun automatically.")
if os.environ.get("THREADPACK_BROWSER_CHANNEL") or os.environ.get("THREADPACK_BROWSER_EXECUTABLE"):
    raise SystemExit("The authorized run uses bundled Chromium without channel/executable overrides.")
build_report = json.loads((EVIDENCE / "build-web-execution-run-1.json").read_text(encoding="utf-8"))
if build_report.get("exitCode") != 0 or not build_report.get("inputHashesStable") or not build_report.get("gitHeadUnchanged"):
    raise SystemExit("Root's successful stable Web build record is required before this browser run.")

before = identity()
html = next(item for item in before["files"] if item["path"] == "dist/index.html")
if before["preview"]["sha256"] != html["sha256"] or before["preview"]["bytes"] != html["bytes"]:
    raise SystemExit("The served preview bytes do not match dist/index.html.")
if build_report.get("headAfter") != before["head"] or build_report.get("artifact") != html:
    raise SystemExit("The candidate HEAD/HTML differs from root's verified Web build.")
for expected in build_report.get("after", []):
    if file_identity(expected["path"]) != expected:
        raise SystemExit("A recorded production build input drifted: " + expected["path"])
write_exclusive("test-input-before-run-1.json", before)

environment = os.environ.copy()
environment["THREADPACK_TEST_PORT"] = "4367"
environment["THREADPACK_BROWSER"] = "chromium"
environment["PLAYWRIGHT_NO_COPY_PROMPT"] = "1"
command = [str(NODE), "node_modules/@playwright/test/cli.js", "test", "--config",
           f"{RELATIVE}/test-playwright.config.ts", "--project=chromium", "--workers=1", "--retries=0"]
started = datetime.now(timezone.utc).isoformat()
clock = time.monotonic()
exit_code = None
invocation_error = None
try:
    result = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=150, env=environment)
    stdout, stderr, exit_code = result.stdout, result.stderr, result.returncode
except subprocess.TimeoutExpired as cause:
    stdout, stderr = cause.stdout or b"", cause.stderr or b""
    invocation_error = "TimeoutExpired"
except OSError as cause:
    stdout, stderr = b"", b""
    invocation_error = type(cause).__name__
write_exclusive("test-run-1.stdout.txt", stdout)
write_exclusive("test-run-1.stderr.txt", stderr)
after = identity()
write_exclusive("test-input-after-run-1.json", after)
report_path = EVIDENCE / "test-playwright-report-run-1.json"
observations_path = EVIDENCE / "test-browser-observations-run-1.json"
report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.exists() else {}
observations = json.loads(observations_path.read_text(encoding="utf-8")) if observations_path.exists() else {}
counts = report.get("stats", {})
execution = {
    "scope": "One Chromium case against root's production UI, with four sequential coordination read assertions; real IDB and OPFS.",
    "command": command, "workingDirectory": str(ROOT), "sourceCommit": before["head"],
    "startedAtUtc": started, "finishedAtUtc": datetime.now(timezone.utc).isoformat(),
    "durationSeconds": time.monotonic() - clock, "exitCode": exit_code, "invocationErrorType": invocation_error,
    "browserTestInvocations": 1, "productBuildInvocations": 0, "testHarnessBuildInvocations": 0,
    "playwrightStats": counts, "completedCases": observations.get("completedCases", 0), "expectedCases": 4,
    "caseResults": observations.get("caseResults", []),
    "allRecordedFilesUnchanged": before["files"] == after["files"],
    "gitHeadUnchanged": before["head"] == after["head"], "gitBranchUnchanged": before["branch"] == after["branch"],
    "productionPreviewUnchanged": before["preview"] == after["preview"],
    "recordedFileCount": len(before["files"]), "preview": before["preview"],
    "boundaries": [
        "Synthetic task/claim fixture records are not proof of real-client identity, trust signatures or task eligibility enforcement.",
        "Real OPFS handles replace native picker interaction; external disk handles, permission revocation, Firefox and WebKit are not covered.",
        "Only selected source/dependency identities are recorded; this is not a complete dependency or host attestation.",
        "No Web/CLI build, provider call, real client, screenshot, video, trace or automatic failure page snapshot is invoked by this runner.",
        "This focused case is not whole-product or ten-stage acceptance.",
    ],
    "logs": {name: {"bytes": len(data), "sha256": sha256(data).hexdigest()} for name, data in [
        ("test-run-1.stdout.txt", stdout), ("test-run-1.stderr.txt", stderr)]},
}
execution["status"] = "PASSED" if (exit_code == 0 and counts.get("expected") == 1
    and counts.get("unexpected") == 0 and counts.get("flaky") == 0 and counts.get("skipped") == 0
    and execution["completedCases"] == 4 and execution["allRecordedFilesUnchanged"]
    and execution["gitHeadUnchanged"] and execution["gitBranchUnchanged"] and execution["productionPreviewUnchanged"]) else "FAILED"
write_exclusive("test-execution-run-1.json", execution)
print(json.dumps(execution, indent=2, ensure_ascii=False))
raise SystemExit(0 if execution["status"] == "PASSED" else 1)
