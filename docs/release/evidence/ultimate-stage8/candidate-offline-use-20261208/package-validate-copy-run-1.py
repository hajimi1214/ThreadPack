"""Read and validate the completed package, then copy seven verified files once."""
import datetime
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[5]
EVIDENCE = Path(__file__).resolve().parent
PACKAGE = ROOT / "release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE"
COMMIT = "fd842964d5d81ce76beee2cb27e9b044d3a663ad"
TREE = "731dc2b6de1346aeee4cb82f8027223063df63bb"
BRANCH = "release-candidate/stage8-continuation-2026-12-07"
EXPECTED_NAMES = {
    "ThreadPack-1.7.1.html", "threadpack-1.7.1.mjs", "LICENSE.txt",
    "third-party-licenses.txt", "ThreadPack-1.7.1-source.zip",
    "candidate-manifest.json", "SHA256SUMS.txt",
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load(name):
    return json.loads((EVIDENCE / name).read_text(encoding="utf-8"))


def record(name, value):
    with (EVIDENCE / name).open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    check(not (EVIDENCE / "package-validation-run-1.json").exists(), "Validation evidence already exists.")
    execution = load("package-execution-run-1.json")
    check(execution["exitCode"] == 0 and execution["status"] == "COMMAND_SUCCEEDED_PENDING_INDEPENDENT_VALIDATION", "Package command was not successful.")
    entries = sorted(PACKAGE.iterdir(), key=lambda path: path.name)
    check({path.name for path in entries} == EXPECTED_NAMES, "Unexpected package directory entries.")
    check(all(path.is_file() and not path.is_symlink() for path in entries), "Package entry is not a regular file.")
    package_bytes = {path.name: path.read_bytes() for path in entries}
    manifest = json.loads(package_bytes["candidate-manifest.json"])
    check(manifest["source"] == {"commit": COMMIT, "tree": TREE, "branch": BRANCH, "packageVersion": "1.7.1"}, "Manifest source mismatch.")
    check(manifest["status"] == "INCOMPLETE" and manifest["format"] == "threadpack_local_candidate", "Manifest format/status mismatch.")
    check(manifest["build"]["command"] == "npm run build" and manifest["build"]["exitCode"] == 0, "Manifest build mismatch.")
    before = load("package-source-before-run-1.json")
    after = load("package-source-after-run-1.json")
    check(before["inputs"] == after["inputs"] == manifest["inputs"], "Manifest/all raw input snapshots differ.")
    for item in manifest["inputs"]:
        data = (ROOT / item["path"]).read_bytes()
        check(len(data) == item["bytes"] and digest(data) == item["sha256"], "Current tracked input changed.")
    check(len(manifest["files"]) == 5, "Expected five manifest artifacts.")
    for item in manifest["files"]:
        check(item["name"] in package_bytes, "Unknown manifest artifact.")
        data = package_bytes[item["name"]]
        check(len(data) == item["bytes"] and digest(data) == item["sha256"], "Artifact bytes/hash mismatch.")
    checksum_lines = package_bytes["SHA256SUMS.txt"].decode("utf-8").splitlines()
    check(len(checksum_lines) == 6, "Expected six checksum entries.")
    checksum_names = []
    for line in checksum_lines:
        checksum, name = line.split("  ", 1)
        check(name in package_bytes and name != "SHA256SUMS.txt", "Invalid checksum filename.")
        check(digest(package_bytes[name]) == checksum, "Checksum mismatch.")
        checksum_names.append(name)
    check(len(set(checksum_names)) == 6 and set(checksum_names) == EXPECTED_NAMES - {"SHA256SUMS.txt"}, "Checksum scope mismatch.")
    source_pairs = {
        "ThreadPack-1.7.1.html": "dist/index.html", "threadpack-1.7.1.mjs": "dist-cli/threadpack.mjs",
        "LICENSE.txt": "LICENSE", "third-party-licenses.txt": "public/third-party-licenses.txt",
    }
    for name, relative in source_pairs.items():
        check(package_bytes[name] == (ROOT / relative).read_bytes(), "Package/source artifact mismatch.")
    archive = subprocess.run(
        ["git", "archive", "--format=zip", "--prefix=ThreadPack-1.7.1/", COMMIT],
        cwd=ROOT, capture_output=True, check=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    ).stdout
    check(archive == package_bytes["ThreadPack-1.7.1-source.zip"], "Fixed full-SHA archive bytes differ.")
    with zipfile.ZipFile(io.BytesIO(archive)) as zipped:
        archive_entries = zipped.infolist()
        archive_bad_path = zipped.testzip()
        check(archive_bad_path is None, "Archive integrity failed.")
        check(all(item.filename.startswith("ThreadPack-1.7.1/") and ".." not in Path(item.filename).parts for item in archive_entries), "Unsafe archive path.")
    old_before = load("package-old-before-run-1.json")
    old_after = load("package-old-after-run-1.json")
    check(old_before["files"] == old_after["files"] and len(old_before["files"]) == 7, "Old candidate changed during packaging.")
    for item in old_before["files"]:
        data = (Path(old_before["directory"]) / item["path"]).read_bytes()
        check(len(data) == item["bytes"] and digest(data) == item["sha256"], "Old candidate changed after packaging.")
    copy_root = Path(tempfile.mkdtemp(prefix="threadpack-candidate-fd84296-", dir=r"C:\Users\30317\.cache"))
    check(not any(copy_root.iterdir()), "New independent directory was not empty.")
    for name, data in package_bytes.items():
        with (copy_root / name).open("xb") as stream:
            stream.write(data)
    check({path.name for path in copy_root.iterdir()} == EXPECTED_NAMES, "Independent copy directory entry mismatch.")
    copy_records = []
    for name, data in sorted(package_bytes.items()):
        copied = (copy_root / name).read_bytes()
        check(copied == data, "Independent copy differs from package.")
        copy_records.append({"name": name, "bytes": len(copied), "sha256": digest(copied)})
    ancestor_dependencies = [str(parent / "node_modules") for parent in [copy_root, *copy_root.parents] if (parent / "node_modules").exists()]
    validation = {
        "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "status": "VERIFIED", "role": "devops-engineer", "sourceCommit": COMMIT, "sourceTree": TREE,
        "packageDirectory": str(PACKAGE), "sourceRawInputCount": len(manifest["inputs"]),
        "packageFileCount": len(entries), "manifestArtifactCount": 5, "checksumEntryCount": 6,
        "archive": {"fixedCommit": COMMIT, "bytes": len(archive), "sha256": digest(archive), "entryCount": len(archive_entries), "testzipBadPath": archive_bad_path, "exactFixedShaGitArchiveMatch": True},
        "checks": {
            "commandExitZero": True, "manifestSourceCommitTreeBranch": True, "statusIncomplete": True,
            "allRawTrackedInputsMatchBeforeAfterManifestCurrent": True, "allFiveArtifactsMatchBytesAndHashes": True,
            "allSixChecksumEntriesMatch": True, "fourSourceArtifactsMatch": True,
            "fixedFullShaSourceArchiveExactMatch": True, "oldCandidateAllSevenFilesStable": True,
            "newSevenFileIndependentCopyExact": True,
        },
        "copyDirectory": str(copy_root), "copyFiles": copy_records,
        "ancestorNodeModulesDirectoriesPresent": ancestor_dependencies,
        "htmlAbsolutePath": str(copy_root / "ThreadPack-1.7.1.html"),
        "htmlSha256": digest(package_bytes["ThreadPack-1.7.1.html"]),
        "cliAbsolutePath": str(copy_root / "threadpack-1.7.1.mjs"),
        "cliSha256": digest(package_bytes["threadpack-1.7.1.mjs"]),
        "limitations": [
            "Operator validation from preserved package bytes, not a claim of independent-reviewer completion.",
            "Raw worktree inputs and normalized fixed-SHA archive are different byte scopes; equality is not asserted.",
            "Copy is outside source tree with no archive extraction or global install; source access is not blocked by the OS.",
            "No CLI conversion or browser runtime by this validation; product remains INCOMPLETE.",
        ],
    }
    record("package-validation-run-1.json", validation)
    print(json.dumps({key: validation[key] for key in ("status", "sourceCommit", "sourceTree", "sourceRawInputCount", "copyDirectory", "htmlAbsolutePath", "htmlSha256", "cliAbsolutePath", "cliSha256", "ancestorNodeModulesDirectoriesPresent")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
