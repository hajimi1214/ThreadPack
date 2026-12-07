"""One production Web build (including TypeScript) with limited input identity records."""
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
INPUTS = [
    "src/projects/store.ts",
    "tests/browser/shared-connection-generation.spec.ts",
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "scripts/pwa-plugin.ts",
    str(Path(__file__).relative_to(ROOT)).replace("\\", "/"),
]


def identity(relative):
    data = (ROOT / relative).read_bytes()
    return {"path": relative, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def head():
    return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()


def main():
    execution_path = EVIDENCE / "build-web-execution-run-1.json"
    stdout_path = EVIDENCE / "build-web-run-1.stdout.txt"
    stderr_path = EVIDENCE / "build-web-run-1.stderr.txt"
    for output in [execution_path, stdout_path, stderr_path]:
        if output.exists():
            raise RuntimeError("Run-1 evidence already exists; no automatic rerun is allowed.")
    before = [identity(relative) for relative in INPUTS]
    before_head = head()
    command = [r"E:\node\node.exe", r"E:\node\node_modules\npm\bin\npm-cli.js", "run", "build:web"]
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    clock = time.perf_counter()
    with stdout_path.open("xb") as stdout, stderr_path.open("xb") as stderr:
        result = subprocess.run(command, cwd=ROOT, stdout=stdout, stderr=stderr, check=False)
    elapsed = time.perf_counter() - clock
    finished = datetime.datetime.now(datetime.timezone.utc).isoformat()
    after = [identity(relative) for relative in INPUTS]
    after_head = head()
    report = {
        "scope": "One production Web build, including its existing TypeScript check; no CLI build or product test.",
        "command": command,
        "workingDirectory": str(ROOT),
        "invocations": 1,
        "startedAtUtc": started,
        "finishedAtUtc": finished,
        "durationSeconds": elapsed,
        "exitCode": result.returncode,
        "headBefore": before_head,
        "headAfter": after_head,
        "before": before,
        "after": after,
        "inputHashesStable": before == after,
        "gitHeadUnchanged": before_head == after_head,
        "artifact": identity("dist/index.html") if (ROOT / "dist/index.html").exists() else None,
        "logs": [identity(str(path.relative_to(ROOT)).replace("\\", "/")) for path in [stdout_path, stderr_path]],
        "boundaries": [
            "Selected input hashes are a limited record, not a complete dependency or host attestation.",
            "A successful build is not browser or whole-product acceptance.",
            "The separate browser test uses a test-only bundle of the real store, not this built UI artifact.",
        ],
    }
    with execution_path.open("x", encoding="utf-8", newline="\n") as output:
        json.dump(report, output, indent=2, ensure_ascii=False)
        output.write("\n")
    print(json.dumps({"exitCode": result.returncode, "durationSeconds": elapsed,
                      "inputHashesStable": before == after, "gitHeadUnchanged": before_head == after_head,
                      "artifact": report["artifact"]}, ensure_ascii=False))
    raise SystemExit(result.returncode if result.returncode else (0 if before == after and before_head == after_head else 2))


if __name__ == "__main__":
    main()
