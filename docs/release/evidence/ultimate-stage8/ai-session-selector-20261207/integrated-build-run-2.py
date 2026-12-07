"""Record one frozen-input production build without overwriting evidence."""

import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone


ROOT = Path.cwd().resolve()
EVIDENCE = Path(__file__).resolve().parent
TZ = timezone(timedelta(hours=8))
INPUTS = [
    "src/projects/ProjectMemoryPanel.tsx",
    "src/projects/projects.css",
    "src/locales/en.ts",
    "src/locales/zh.ts",
    "src/locales/ja.ts",
    "src/locales/fr.ts",
    "src/locales/es.ts",
    "tests/browser/memory-ai-session-selector.spec.ts",
    "src/projects/ProjectLibrary.tsx",
    "src/projects/store.ts",
    "src/projects/memory-ai.ts",
    "src/projects/evidence-binding.ts",
    "src/core/parser.ts",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "vite.config.ts",
    "scripts/build-cli.mjs",
]


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def snapshot():
    return {
        "recordedAt": datetime.now(TZ).isoformat(),
        "head": git("rev-parse", "HEAD"),
        "branch": git("branch", "--show-current"),
        "scope": "18 selected source/test/build inputs, including unchanged AI request/parser and project consumers; not an exhaustive dependency inventory.",
        "inputs": [
            {
                "path": relative,
                "bytes": (ROOT / relative).stat().st_size,
                "sha256": hashlib.sha256((ROOT / relative).read_bytes()).hexdigest(),
            }
            for relative in INPUTS
        ],
    }


def write_new(name, value):
    with (EVIDENCE / name).open("x", encoding="utf-8", newline="\n") as handle:
        json.dump(value, handle, indent=2, ensure_ascii=False)
        handle.write("\n")


outputs = [
    "build-source-before-run-2.json", "build-source-after-run-2.json",
    "integrated-build-execution-run-2.json", "integrated-build-run-2.stdout.txt",
    "integrated-build-run-2.stderr.txt",
]
if any((EVIDENCE / name).exists() for name in outputs):
    raise SystemExit("Refusing to overwrite an existing build run")
before = snapshot()
if before["branch"] != "release-candidate/stage8-continuation-2026-12-07":
    raise SystemExit("Unexpected candidate branch")
if before["head"] != "0d92e10091509e102d8c8fb7b7a26ca5054fe55e":
    raise SystemExit("Unexpected base HEAD")
write_new("build-source-before-run-2.json", before)
command = [r"E:\node\node.exe", r"E:\node\node_modules\npm\bin\npm-cli.js", "run", "build"]
started = datetime.now(TZ).isoformat()
timer = time.perf_counter()
with (EVIDENCE / outputs[3]).open("xb") as stdout, (EVIDENCE / outputs[4]).open("xb") as stderr:
    completed = subprocess.run(command, cwd=ROOT, stdout=stdout, stderr=stderr, check=False)
elapsed = time.perf_counter() - timer
after = snapshot()
write_new("build-source-after-run-2.json", after)
stable = before["inputs"] == after["inputs"] and before["head"] == after["head"]
record = {
    "command": command,
    "logicalCommand": "npm run build",
    "cwd": str(ROOT),
    "startedAt": started,
    "finishedAt": datetime.now(TZ).isoformat(),
    "elapsedSeconds": elapsed,
    "exitCode": completed.returncode,
    "sourceHeadBefore": before["head"],
    "sourceHeadAfter": after["head"],
    "inputHashesStable": stable,
    "stdout": outputs[3],
    "stderr": outputs[4],
    "scope": "TypeScript --noEmit plus production Web and CLI build on the corrected uncommitted AI-selector and saved-message-ID increment. The base HEAD does not identify these edits. No runtime/product suite or real clients are executed by this command.",
}
write_new("integrated-build-execution-run-2.json", record)
print(json.dumps(record, indent=2))
sys.exit(completed.returncode if completed.returncode else (0 if stable else 2))
