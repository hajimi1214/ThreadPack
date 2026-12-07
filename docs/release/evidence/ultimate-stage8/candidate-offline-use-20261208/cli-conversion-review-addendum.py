"""Read-only correction of one diagnostic-case assertion; never invokes Node/CLI."""
import datetime
import hashlib
import json
from pathlib import Path

EVIDENCE = Path(__file__).resolve().parent
ROOT = Path(__file__).resolve().parents[5]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def metadata(path):
    data = path.read_bytes()
    return {"bytes": len(data), "sha256": digest(data)}


def main():
    execution_path = EVIDENCE / "cli-conversion-execution-run-1.json"
    runner_path = EVIDENCE / "cli-conversion-execute-run-1.py"
    stdout_path = EVIDENCE / "cli-conversion-run-1.stdout.txt"
    stderr_path = EVIDENCE / "cli-conversion-run-1.stderr.txt"
    output_path = EVIDENCE / "cli-conversion-output-run-1.jsonl"
    original_execution_bytes = execution_path.read_bytes()
    execution = json.loads(original_execution_bytes)
    stderr = stderr_path.read_bytes()
    output = output_path.read_bytes()
    parsed = [json.loads(line) for line in output.decode("utf-8").splitlines() if line]
    messages = [item.get("message", item) for item in parsed if item.get("type") in (None, "threadpack_message")]
    expected = [{"role": "user", "content": "PACKAGE_SMOKE_你好"}, {"role": "assistant", "content": "PACKAGE_REPLY"}]
    current_input = Path(execution["inputAbsolutePath"]).read_bytes()
    validation = json.loads((EVIDENCE / "package-validation-run-1.json").read_text(encoding="utf-8"))
    package_checks = []
    for directory_name in ("packageDirectory", "copyDirectory"):
        directory = Path(validation[directory_name])
        package_checks.append(all(metadata(directory / item["name"]) == {"bytes": item["bytes"], "sha256": item["sha256"]} for item in validation["copyFiles"]))
    checks = {
        "onlyOneCliInvocationRecorded": execution["invocations"] == 1,
        "cliExitZero": execution["exitCode"] == 0,
        "stdoutEmpty": stdout_path.stat().st_size == 0,
        "stderrHasExactLowercaseExportDiagnostic": stderr.startswith("ThreadPack: exported 2 messages; 33 → 33 bytes of message text.\n".encode("utf-8")),
        "stderrOnlyStandardExportChangesRedactionAndKnownWarning": stderr.decode("utf-8").splitlines() == [
            "ThreadPack: exported 2 messages; 33 → 33 bytes of message text.",
            "Changes: 0 images, 0 trimmed outputs, 0 duplicates, 0 secrets, 0 emails, 0 custom replacements.",
            "Redaction: 0 custom rule matches; 0 replacement spans in total (overlapping matches are merged).",
            "Review needed: 1 parser/cleaner warnings.",
            "Warning: Redaction uses local patterns and exact custom values and can miss secrets or personal information. Review the export before sharing.",
        ],
        "outputExactlyTwoMessages": len(messages) == 2,
        "roleOrderContentExact": [{"role": item.get("role"), "content": item.get("content")} for item in messages] == expected,
        "unicodeExact": "你好".encode("utf-8") in output,
        "inputBytesUnchanged": metadata(Path(execution["inputAbsolutePath"])) == execution["inputBefore"],
        "actualOutputMatchesPreservedEvidence": Path(execution["outputAbsolutePath"]).read_bytes() == output,
        "copiedAndOriginalSevenFilePackagesRemainStable": all(package_checks),
        "oldSevenFilesAndAllTrackedInputsStableAtExecution": execution["oldCandidateSevenFilesUnchanged"] and execution["all1418TrackedRawInputsUnchanged"],
        "diagnosticCaseIsOnlyOriginalFailedCriterion": execution["status"] == "FAILED" and not execution["stderrHasExportDiagnostic"] and all((
            execution["outputJsonlParseable"], execution["exactRolesOrderAndContentsMatch"], execution["unicodePreserved"],
            execution["inputUnchanged"], execution["copiedPackageSevenFilesUnchanged"], execution["originalPackageSevenFilesUnchanged"],
            execution["oldCandidateSevenFilesUnchanged"], execution["all1418TrackedRawInputsUnchanged"],
            not execution["workingDirectoryAncestorNodeModulesPresent"],
        )),
    }
    record = {
        "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "kind": "read-only-cli-diagnostic-case-assertion-addendum",
        "originalExecutionStatus": "FAILED; retained without modification",
        "originalFailure": "Runner searched for uppercase byte literal Exported, while the legitimate English diagnostic is lowercase exported.",
        "correctedAssessment": "VERIFIED" if all(checks.values()) else "FAILED",
        "cliInvokedByThisAddendum": False, "rerunPerformed": False,
        "sourceCommit": execution["sourceCommit"], "sourceTree": execution["sourceTree"],
        "checks": checks,
        "boundEvidence": {path.name: metadata(path) for path in (execution_path, runner_path, stdout_path, stderr_path, output_path)},
        "inputAfter": {"bytes": len(current_input), "sha256": digest(current_input)},
        "output": metadata(output_path),
        "limitations": [
            "One successful small synthetic copied-bundle conversion; original wrapper FAILED status is not rewritten.",
            "This operator addendum does not replace the separate independent reviewer.",
            "No OS block or trace of source checkout/network access, no full suite, browser, installation, global install, publication or real-client acceptance.",
            "Package and product remain INCOMPLETE with historic failures and WorkBuddy P1 open.",
        ],
    }
    assert execution_path.read_bytes() == original_execution_bytes
    with (EVIDENCE / "cli-conversion-addendum-run-1.json").open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(record, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps({"correctedAssessment": record["correctedAssessment"], "originalStatusPreserved": execution["status"], "cliInvoked": False, "checkCount": len(checks), "failedChecks": [name for name, ok in checks.items() if not ok]}, ensure_ascii=False))
    if not all(checks.values()):
        raise RuntimeError("Read-only review found an unresolved check; no rerun performed.")


if __name__ == "__main__":
    main()
