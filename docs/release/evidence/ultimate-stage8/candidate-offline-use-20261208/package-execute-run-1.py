"""One authorized source-bound candidate build; preserve all outputs on failure."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import time

ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
EXPECTED_COMMIT = "fd842964d5d81ce76beee2cb27e9b044d3a663ad"
EXPECTED_TREE = "731dc2b6de1346aeee4cb82f8027223063df63bb"
EXPECTED_BRANCH = "release-candidate/stage8-continuation-2026-12-07"
NODE = Path(r"E:\node\node.exe")
NPM = Path(r"E:\node\node_modules\npm\bin\npm-cli.js")
OLD = ROOT / "release/candidates/ThreadPack-1.7.1-80e2f98-INCOMPLETE"
NEW = ROOT / "release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE"
OVERRIDES = re.compile(
    r"^(VITE_|TS_NODE_|TSX_)|^(NODE_OPTIONS|NODE_PATH|NODE_ENV|BABEL_ENV|"
    r"ESBUILD_BINARY_PATH|npm_config_script_shell|npm_config_node_options)$", re.I
)


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def write_record(name, value):
    with (EVIDENCE / name).open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def git(*args):
    result = subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, check=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    return result.stdout


def file_record(path, relative):
    if path.is_symlink() or not stat.S_ISREG(path.lstat().st_mode):
        raise RuntimeError("A recorded input is not a regular, non-symlink file.")
    content = path.read_bytes()
    return {"path": relative, "bytes": len(content), "sha256": hashlib.sha256(content).hexdigest()}


def old_snapshot():
    entries = sorted(OLD.iterdir(), key=lambda item: item.name)
    if len(entries) != 7:
        raise RuntimeError("The protected old candidate does not contain exactly seven entries.")
    return {"directory": str(OLD), "files": [file_record(path, path.name) for path in entries]}


def source_snapshot():
    override_names = sorted(name for name in os.environ if OVERRIDES.search(name))
    if override_names:
        raise RuntimeError("Build environment override names are present; values were not read or recorded.")
    if git("status", "--porcelain=v1", "--untracked-files=no"):
        raise RuntimeError("Tracked source/index is not clean.")
    entries = [item.decode("utf-8") for item in git("ls-files", "-v", "-z").split(b"\0") if item]
    if not entries or any(not item.startswith("H ") for item in entries):
        raise RuntimeError("Unmerged or hidden index flags are present.")
    paths = sorted(item[2:] for item in entries)
    if git("ls-files", "--others", "-z", "--", "src", "cli", "public", "scripts", "tests"):
        raise RuntimeError("An untracked or ignored build-directory input is present.")
    tracked = set(paths)
    for entry in ROOT.iterdir():
        if entry.name.startswith(".env") and entry.name != ".env.example":
            raise RuntimeError("A disallowed root environment file name is present.")
        if entry.name in (".git", ".env.example") or entry.name in tracked:
            continue
        if not entry.is_dir():
            raise RuntimeError("An untracked or ignored root file is present.")
    inputs = []
    for relative in paths:
        path = ROOT / relative
        current = ROOT
        for part in Path(relative).parts:
            current = current / part
            if current.is_symlink():
                raise RuntimeError("A tracked input traverses a symlink.")
        inputs.append(file_record(path, relative))
    identity = {
        "commit": git("rev-parse", "HEAD").decode().strip(),
        "tree": git("rev-parse", "HEAD^{tree}").decode().strip(),
        "branch": git("branch", "--show-current").decode().strip(),
    }
    if identity != {"commit": EXPECTED_COMMIT, "tree": EXPECTED_TREE, "branch": EXPECTED_BRANCH}:
        raise RuntimeError("Frozen commit/tree/branch does not match authorization.")
    return {
        **identity, "trackedIndexClean": True, "buildEnvironmentOverrideNames": override_names,
        "inputCount": len(inputs), "inputs": inputs,
        "scope": "All tracked regular-file raw worktree bytes; excludes untracked docs evidence and local dependencies.",
    }


def main():
    if any((EVIDENCE / name).exists() for name in (
        "package-execution-run-1.json", "package-run-1.stdout.txt", "package-run-1.stderr.txt",
        "package-source-before-run-1.json", "package-old-before-run-1.json",
    )):
        raise RuntimeError("Run-one evidence already exists; no retry or overwrite is authorized.")
    before = source_snapshot()
    old_before = old_snapshot()
    if NEW.exists() or NEW.is_symlink():
        raise RuntimeError("New candidate output already exists and must be preserved.")
    if not NODE.is_file() or not NPM.is_file() or not (ROOT / "node_modules").is_dir():
        raise RuntimeError("Required existing local runtime or dependencies are missing.")
    write_record("package-source-before-run-1.json", {"recordedAt": now(), **before})
    write_record("package-old-before-run-1.json", {"recordedAt": now(), **old_before})
    child_env = os.environ.copy()
    child_env["PATH"] = str(NODE.parent) + os.pathsep + child_env.get("PATH", "")
    child_env.update({
        "npm_config_offline": "true", "npm_config_audit": "false",
        "npm_config_fund": "false", "npm_config_update_notifier": "false",
    })
    command = [str(NODE), str(NPM), "run", "package:candidate"]
    execution = {
        "logicalCommand": "npm run package:candidate", "command": command,
        "cwd": str(ROOT), "sourceCommit": EXPECTED_COMMIT, "sourceTree": EXPECTED_TREE,
        "sourceBranch": EXPECTED_BRANCH, "startedAt": now(),
        "childEnvironmentConfiguredNames": ["PATH", "npm_config_offline", "npm_config_audit", "npm_config_fund", "npm_config_update_notifier"],
        "buildEnvironmentOverrideNames": [], "installInvoked": False,
        "prebuildInvoked": False, "packageInvocations": 1,
        "networkPolicy": "No network/install command; npm offline mode. No OS network sandbox or request tracing claimed.",
        "stdout": "package-run-1.stdout.txt", "stderr": "package-run-1.stderr.txt",
        "newCandidateDirectory": str(NEW), "oldCandidateDirectory": str(OLD),
    }
    started = time.perf_counter()
    failure = None
    try:
        with (EVIDENCE / execution["stdout"]).open("xb") as stdout, (EVIDENCE / execution["stderr"]).open("xb") as stderr:
            result = subprocess.run(
                command, cwd=ROOT, env=child_env, stdout=stdout, stderr=stderr,
                timeout=300, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        execution["exitCode"] = result.returncode
    except Exception as error:
        execution["exitCode"] = None
        execution["runnerFailureType"] = type(error).__name__
        failure = "Package process did not complete normally; preserve all residuals."
    execution["durationSeconds"] = time.perf_counter() - started
    execution["finishedAt"] = now()
    try:
        after = source_snapshot()
        write_record("package-source-after-run-1.json", {"recordedAt": now(), **after})
        execution["sourceIdentityAndAllRawInputsStable"] = before == after
    except Exception as error:
        execution["sourceIdentityAndAllRawInputsStable"] = False
        execution["sourceAfterFailureType"] = type(error).__name__
    try:
        old_after = old_snapshot()
        write_record("package-old-after-run-1.json", {"recordedAt": now(), **old_after})
        execution["oldSevenFilesStable"] = old_before == old_after
    except Exception as error:
        execution["oldSevenFilesStable"] = False
        execution["oldAfterFailureType"] = type(error).__name__
    execution["candidateDirectoryExistsAfter"] = NEW.is_dir()
    execution["status"] = "COMMAND_SUCCEEDED_PENDING_INDEPENDENT_VALIDATION" if (
        execution.get("exitCode") == 0 and execution["sourceIdentityAndAllRawInputsStable"]
        and execution["oldSevenFilesStable"] and NEW.is_dir()
    ) else "FAILED"
    execution["limitations"] = [
        "Existing dependencies only; no clean install or cross-machine reproducibility proof.",
        "No product suites, browser, real client, installation, help or conversion invoked by this runner.",
        "Independent manifest/checksum/archive/copy/conversion checks are separate.",
        "Product remains INCOMPLETE and prior FAILED/NOT VERIFIED/BLOCKED boundaries remain open.",
    ]
    write_record("package-execution-run-1.json", execution)
    print(json.dumps({key: execution[key] for key in (
        "status", "exitCode", "durationSeconds", "sourceCommit", "sourceTree",
        "sourceIdentityAndAllRawInputsStable", "oldSevenFilesStable", "newCandidateDirectory",
    )}, ensure_ascii=False))
    if execution["status"] == "FAILED":
        raise RuntimeError(failure or "Package exit/source/old-package validation failed; no retry performed.")


if __name__ == "__main__":
    main()
