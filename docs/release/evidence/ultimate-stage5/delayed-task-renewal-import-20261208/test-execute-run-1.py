"""After root TEST GO only: one test harness build and one targeted browser run."""
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
REL = EVIDENCE.relative_to(ROOT).as_posix()
NODE = r"E:\node\node.exe"
CLI_COMPARISON_COMMIT = "238c5a06242f8ea325a7f84206b2e3e661b4d361"
CLI_BUILD_EXECUTION_HEAD = "d18bde236da96c2390464fee040cfa3d1b71bbf2"
CLI_BUILD_RECORD = "docs/release/evidence/ultimate-stage7/mcp-output-backpressure-20261208/build-cli-execution-run-1.json"
CLI_HASH = "0a41919c10ad498d96011beb38b6c4dd8e45a3e087192cc70ee53fae3bfdf1f3"
names = ["tests/browser/delayed-task-renewal-import.spec.ts", "tests/browser/helpers/mcp-client-registry.ts",
         "scripts/build-cli.mjs", "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts",
         "scripts/pwa-plugin.ts", "dist/index.html", "dist-cli/threadpack.mjs"]
names += [f"{REL}/{name}" for name in ["test-browser-harness.ts", "test-playwright.config.ts",
          "test-build-harness.mjs", "test-execute-run-1.py", "build-web-execute-run-1.py",
          "build-web-execution-run-1.json", "build-web-run-1.stdout.txt", "build-web-run-1.stderr.txt"]]
names += [path.relative_to(ROOT).as_posix() for directory in ["src", "cli"]
          for path in (ROOT / directory).rglob("*") if path.is_file() and path.suffix in {".ts", ".tsx", ".css"}]
names += [(Path("node_modules") / package / "package.json").as_posix()
          for package in ["esbuild", "@playwright/test", "playwright-core"]]
names += ["node_modules/playwright-core/browsers.json", CLI_BUILD_RECORD]
names = sorted(set(names))

def info(name):
    data = (ROOT / name).read_bytes()
    return {"path": name, "bytes": len(data), "sha256": sha256(data).hexdigest()}

def head():
    return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()

def write(name, data):
    with (EVIDENCE / name).open("xb") as output:
        output.write(data if isinstance(data, bytes) else (json.dumps(data, indent=2) + "\n").encode())

def invoke(command, timeout):
    started = datetime.now(timezone.utc).isoformat()
    clock = time.monotonic()
    try:
        result = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL, capture_output=True,
                                timeout=timeout, env=os.environ.copy())
        out, err, code, failure = result.stdout, result.stderr, result.returncode, None
    except subprocess.TimeoutExpired as cause:
        out, err, code, failure = cause.stdout or b"", cause.stderr or b"", None, "TimeoutExpired"
    except OSError as cause:
        out, err, code, failure = b"", b"", None, type(cause).__name__
    return {"command": command, "startedAtUtc": started, "exitCode": code,
            "invocationError": failure, "seconds": time.monotonic() - clock}, out, err

if any((EVIDENCE / name).exists() for name in ["local-run-1", "test-execution-run-1.json",
       "test-playwright-report-run-1.json", "test-browser-observations-run-1.json", "test-run-1.stdout.txt"]):
    raise SystemExit("Preserve existing run-1 evidence; no overwrite or automatic retry.")
if os.environ.get("THREADPACK_TEST_PORT") != "4367" or os.environ.get("THREADPACK_BROWSER_CHANNEL") or os.environ.get("THREADPACK_BROWSER_EXECUTABLE"):
    raise SystemExit("Use existing port 4367 and bundled Chromium without overrides.")
if info("dist-cli/threadpack.mjs")["sha256"] != CLI_HASH:
    raise SystemExit("Frozen reusable CLI identity changed; coordinate before executing.")
original_cli_build = json.loads((ROOT / CLI_BUILD_RECORD).read_text())
cli_inputs_current = [info(item["path"]) for item in original_cli_build["after"]]
if (original_cli_build["head"] != CLI_BUILD_EXECUTION_HEAD or original_cli_build["exitCode"] != 0
        or original_cli_build["before"] != original_cli_build["after"]
        or cli_inputs_current != original_cli_build["after"]
        or original_cli_build["artifact"] != info("dist-cli/threadpack.mjs")):
    raise SystemExit("Original CLI execution/input/artifact identity changed; coordinate before executing.")
changed = subprocess.check_output(["git", "diff", "--name-only", CLI_COMPARISON_COMMIT, "--", "cli", "src",
          "scripts/build-cli.mjs", "package.json", "package-lock.json"], cwd=ROOT, text=True).splitlines()
if changed != ["src/projects/store.ts"]:
    raise SystemExit("CLI reuse source boundary changed; coordinate before executing.")
before_head = head()
before = [info(name) for name in names]
build, out, err = invoke([NODE, f"{REL}/test-build-harness.mjs"], 30)
write("test-harness-build-run-1.stdout.txt", out)
write("test-harness-build-run-1.stderr.txt", err)
runtime = None
bundle_before = None
if build["exitCode"] == 0:
    bundle_before = info(f"{REL}/local-run-1/test-browser-harness.js")
    runtime, out, err = invoke([NODE, "node_modules/@playwright/test/cli.js", "test", "--config",
                              f"{REL}/test-playwright.config.ts", "--project=chromium", "--workers=1", "--retries=0"], 100)
else:
    out, err = b"", b""
write("test-run-1.stdout.txt", out)
write("test-run-1.stderr.txt", err)
after = [info(name) for name in names]
bundle_after = info(f"{REL}/local-run-1/test-browser-harness.js") if bundle_before else None
report_path = EVIDENCE / "test-playwright-report-run-1.json"
observation_path = EVIDENCE / "test-browser-observations-run-1.json"
report = json.loads(report_path.read_text()) if report_path.exists() else {}
observation = json.loads(observation_path.read_text()) if observation_path.exists() else {}
stats = report.get("stats", {})
result = {"scope": "One real-source browser harness run, real IDB/OPFS/WebCrypto and three actual tools on the reused built CLI.",
          "sourceCommit": before_head, "harnessBuild": build, "browserTest": runtime,
          "productBoundary": "Built HTML is associated with the separate Web build only; browser business operations use the test source-store bundle.",
          "cliReuse": {"reuseComparisonCommit": CLI_COMPARISON_COMMIT,
                       "actualBuildExecutionHead": CLI_BUILD_EXECUTION_HEAD, "originalBuildRecord": info(CLI_BUILD_RECORD),
                       "originalSelectedInputsMatchCurrent": cli_inputs_current == original_cli_build["after"],
                       "artifact": info("dist-cli/threadpack.mjs"), "changedCodePathsSinceComparison": changed,
                       "boundary": "Original CLI build occurred with then-uncommitted output-gate sources at its recorded execution HEAD. The separate comparison commit contains the finalized sources. Only store.ts changed since that comparison; the inspected CLI import graph has no runtime store dependency. No CLI rebuild or historical test rerun."},
          "stats": stats, "completedCases": observation.get("completedCases", 0), "expectedCases": 2,
          "inputs": before, "inputsStable": before == after, "headStable": before_head == head(),
          "runtimeBundle": bundle_after, "runtimeBundleStable": bundle_before == bundle_after,
          "evidence": [info(f"{REL}/{name}") for name in ["test-harness-build-run-1.stdout.txt",
                       "test-harness-build-run-1.stderr.txt", "test-run-1.stdout.txt", "test-run-1.stderr.txt"]],
          "boundaries": ["Only browser observation Date.now advances; A CLI timestamps/hashes are actual, B boundary envelopes are synthetic.",
                         "No full backup, registry credential, recovery kit or private key is saved in top-level evidence.",
                         "Local configured test identity and history integrity do not authenticate external authors.",
                         "No built UI button journey, full suite, retry or additional product build."]}
result["status"] = "PASSED" if (build["exitCode"] == 0 and runtime and runtime["exitCode"] == 0
    and stats.get("expected") == 1 and stats.get("unexpected") == 0 and stats.get("skipped") == 0
    and stats.get("flaky") == 0 and result["completedCases"] == 2
    and result["inputsStable"] and result["headStable"] and result["runtimeBundleStable"]) else "FAILED"
write("test-execution-run-1.json", result)
print(json.dumps({key: value for key, value in result.items() if key not in {"inputs", "evidence"}}, indent=2))
raise SystemExit(0 if result["status"] == "PASSED" else 1)
