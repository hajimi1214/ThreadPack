"""Record one production Web build, including its TypeScript check."""
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parents[5]
OUT = Path(__file__).resolve().parent
INPUTS = ["src/projects/store.ts", "package.json", "package-lock.json",
          "tsconfig.json", "vite.config.ts", "scripts/pwa-plugin.ts",
          str(Path(__file__).relative_to(ROOT)).replace("\\", "/")]


def identity(path):
    data = (ROOT / path).read_bytes()
    return {"path": path, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def head():
    return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()


def main():
    report = OUT / "build-web-execution-run-1.json"
    stdout = OUT / "build-web-run-1.stdout.txt"
    stderr = OUT / "build-web-run-1.stderr.txt"
    if any(path.exists() for path in [report, stdout, stderr]):
        raise RuntimeError("Existing run-1 evidence; no automatic rerun.")
    before, before_head = [identity(path) for path in INPUTS], head()
    command = [r"E:\node\node.exe", r"E:\node\node_modules\npm\bin\npm-cli.js", "run", "build:web"]
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    clock = time.perf_counter()
    with stdout.open("xb") as output, stderr.open("xb") as errors:
        result = subprocess.run(command, cwd=ROOT, stdout=output, stderr=errors, check=False)
    elapsed = time.perf_counter() - clock
    after, after_head = [identity(path) for path in INPUTS], head()
    record = {
        "scope": "One production Web build including tsc; no CLI build or product test.",
        "command": command, "startedAtUtc": started, "durationSeconds": elapsed,
        "exitCode": result.returncode, "headBefore": before_head, "headAfter": after_head,
        "before": before, "after": after, "inputHashesStable": before == after,
        "gitHeadUnchanged": before_head == after_head,
        "artifact": identity("dist/index.html") if (ROOT / "dist/index.html").exists() else None,
        "logs": [identity(str(path.relative_to(ROOT)).replace("\\", "/")) for path in [stdout, stderr]],
        "boundaries": ["Limited input identities, not a complete dependency or host attestation.",
                       "Build success does not establish UI or whole-product acceptance."]}
    with report.open("x", encoding="utf-8", newline="\n") as output:
        json.dump(record, output, indent=2, ensure_ascii=False)
        output.write("\n")
    print(json.dumps({key: record[key] for key in ["exitCode", "durationSeconds", "inputHashesStable", "gitHeadUnchanged", "artifact"]}))
    raise SystemExit(result.returncode or (0 if before == after and before_head == after_head else 2))


if __name__ == "__main__":
    main()
