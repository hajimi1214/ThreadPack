"""Run exactly one copied-bundle conversion from a new synthetic working directory."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
NODE = Path(r"E:\node\node.exe")
OVERRIDES = re.compile(r"^(VITE_|TS_NODE_|TSX_)|^(NODE_OPTIONS|NODE_PATH|NODE_ENV|BABEL_ENV|ESBUILD_BINARY_PATH|npm_config_script_shell|npm_config_node_options)$", re.I)
EXPECTED = [
    {"role": "user", "content": "PACKAGE_SMOKE_你好"},
    {"role": "assistant", "content": "PACKAGE_REPLY"},
]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load(name):
    return json.loads((EVIDENCE / name).read_text(encoding="utf-8"))


def write_record(name, value):
    with (EVIDENCE / name).open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def files_match(directory, records, key):
    return all(
        (directory / item[key]).is_file() and not (directory / item[key]).is_symlink()
        and len((directory / item[key]).read_bytes()) == item["bytes"]
        and digest((directory / item[key]).read_bytes()) == item["sha256"]
        for item in records
    )


def main():
    check(not (EVIDENCE / "cli-conversion-execution-run-1.json").exists(), "Conversion execution already recorded; no rerun authorized.")
    validation = load("package-validation-run-1.json")
    check(validation["status"] == "VERIFIED", "Package validation was not successful.")
    copy_root = Path(validation["copyDirectory"])
    cli = Path(validation["cliAbsolutePath"])
    check(cli.parent == copy_root and cli.name == "threadpack-1.7.1.mjs", "Unexpected bundle location.")
    check(files_match(copy_root, validation["copyFiles"], "name"), "Copied package changed before CLI execution.")
    workdir = Path(tempfile.mkdtemp(prefix="threadpack-cli-fd84296-", dir=r"C:\Users\30317\.cache"))
    check(not any(workdir.iterdir()), "Synthetic working directory was not empty.")
    source_bytes = (json.dumps({"messages": EXPECTED}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    input_path = workdir / "synthetic.json"
    output_path = workdir / "converted.jsonl"
    with input_path.open("xb") as stream:
        stream.write(source_bytes)
    child_env = os.environ.copy()
    removed_names = sorted(name for name in child_env if OVERRIDES.search(name))
    for name in removed_names:
        child_env.pop(name)
    child_env["PATH"] = str(NODE.parent) + os.pathsep + str(Path(child_env.get("SystemRoot", r"C:\Windows")) / "System32")
    command = [str(NODE), str(cli), "synthetic.json", "--format", "jsonl", "--out", "converted.jsonl", "--language", "en"]
    record = {
        "startedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "sourceCommit": validation["sourceCommit"], "sourceTree": validation["sourceTree"],
        "command": command, "cwd": str(workdir), "cliAbsolutePath": str(cli),
        "cliSha256": validation["cliSha256"], "copyDirectory": str(copy_root),
        "inputAbsolutePath": str(input_path), "outputAbsolutePath": str(output_path),
        "inputBefore": {"bytes": len(source_bytes), "sha256": digest(source_bytes)},
        "stdout": "cli-conversion-run-1.stdout.txt", "stderr": "cli-conversion-run-1.stderr.txt",
        "removedEnvironmentOverrideNames": removed_names, "configuredEnvironmentNames": ["PATH"],
        "invocations": 1, "helpInvoked": False, "buildInvoked": False, "installInvoked": False,
        "networkPolicy": "No network command or provider request; no OS network sandbox/request trace claimed.",
        "expectedMessages": EXPECTED,
    }
    started = time.perf_counter()
    try:
        with (EVIDENCE / record["stdout"]).open("xb") as stdout, (EVIDENCE / record["stderr"]).open("xb") as stderr:
            result = subprocess.run(
                command, cwd=workdir, env=child_env, stdout=stdout, stderr=stderr, timeout=60,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        record["exitCode"] = result.returncode
    except Exception as error:
        record["exitCode"] = None
        record["runnerFailureType"] = type(error).__name__
    record["durationSeconds"] = time.perf_counter() - started
    record["finishedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    input_after = input_path.read_bytes()
    record["inputAfter"] = {"bytes": len(input_after), "sha256": digest(input_after)}
    record["inputUnchanged"] = input_after == source_bytes
    stdout_bytes = (EVIDENCE / record["stdout"]).read_bytes()
    stderr_bytes = (EVIDENCE / record["stderr"]).read_bytes()
    record["stdoutBytes"] = len(stdout_bytes)
    record["stderrBytes"] = len(stderr_bytes)
    record["stderrHasExportDiagnostic"] = b"Exported" in stderr_bytes
    output_bytes = output_path.read_bytes() if output_path.is_file() else b""
    record["output"] = {"bytes": len(output_bytes), "sha256": digest(output_bytes)}
    parsed = []
    try:
        parsed = [json.loads(line) for line in output_bytes.decode("utf-8").splitlines() if line]
        record["outputJsonlParseable"] = True
    except (UnicodeError, ValueError):
        record["outputJsonlParseable"] = False
    messages = [item.get("message", item) for item in parsed if item.get("type") in (None, "threadpack_message")]
    record["outputRecordCount"] = len(parsed)
    record["outputMessageCount"] = len(messages)
    record["exactRolesOrderAndContentsMatch"] = [
        {"role": item.get("role"), "content": item.get("content")} for item in messages
    ] == EXPECTED
    record["unicodePreserved"] = "你好".encode("utf-8") in output_bytes
    record["copiedPackageSevenFilesUnchanged"] = files_match(copy_root, validation["copyFiles"], "name")
    record["originalPackageSevenFilesUnchanged"] = files_match(Path(validation["packageDirectory"]), validation["copyFiles"], "name")
    old = load("package-old-before-run-1.json")
    record["oldCandidateSevenFilesUnchanged"] = files_match(Path(old["directory"]), old["files"], "path")
    source = load("package-source-before-run-1.json")
    record["all1418TrackedRawInputsUnchanged"] = files_match(ROOT, source["inputs"], "path")
    record["sourceRawInputCount"] = len(source["inputs"])
    record["workingDirectoryAncestorNodeModulesPresent"] = [
        str(parent / "node_modules") for parent in [workdir, *workdir.parents] if (parent / "node_modules").exists()
    ]
    write_record("cli-conversion-synthetic-input.json", {"messages": EXPECTED})
    with (EVIDENCE / "cli-conversion-output-run-1.jsonl").open("xb") as stream:
        stream.write(output_bytes)
    record["status"] = "VERIFIED" if all((
        record["exitCode"] == 0, record["stdoutBytes"] == 0, record["stderrHasExportDiagnostic"],
        record["outputJsonlParseable"], record["exactRolesOrderAndContentsMatch"], record["unicodePreserved"],
        record["inputUnchanged"], record["copiedPackageSevenFilesUnchanged"], record["originalPackageSevenFilesUnchanged"],
        record["oldCandidateSevenFilesUnchanged"], record["all1418TrackedRawInputsUnchanged"],
        not record["workingDirectoryAncestorNodeModulesPresent"],
    )) else "FAILED"
    record["sourceDependencyBoundary"] = {
        "cwdOutsideSourceTree": True, "copiedBundleAbsolutePath": True, "sourceArchiveUnextracted": True,
        "noNodePathOrNodeOptions": True, "noNodeModulesInRuntimeAncestry": True,
        "result": "Observed real conversion uses copied bundle from a separate empty working directory; no source checkout path is a command input.",
        "limitation": "Source checkout access was not blocked or traced by the OS; this is not hostile-process isolation.",
    }
    record["limitations"] = [
        "One small synthetic JSON-to-JSONL conversion only; no help, other formats, MCP, real client, browser or product-suite acceptance.",
        "Local Node runtime remains required; no global install, dependency install, source archive extraction, tag or publication.",
        "Product and both candidate packages remain INCOMPLETE; historic failures and WorkBuddy P1 remain open.",
    ]
    write_record("cli-conversion-execution-run-1.json", record)
    print(json.dumps({key: record[key] for key in (
        "status", "exitCode", "durationSeconds", "cwd", "stdoutBytes", "stderrBytes", "outputMessageCount",
        "exactRolesOrderAndContentsMatch", "unicodePreserved", "inputUnchanged", "copiedPackageSevenFilesUnchanged",
        "oldCandidateSevenFilesUnchanged", "all1418TrackedRawInputsUnchanged",
    )}, ensure_ascii=False))
    check(record["status"] == "VERIFIED", "Single CLI conversion failed; evidence retained, no rerun performed.")


if __name__ == "__main__":
    main()
