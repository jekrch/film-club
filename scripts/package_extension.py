"""
Packages the browser extension (`extension/`) as a zip for the Chrome Web
Store or addons.mozilla.org.

    python3 scripts/package_extension.py          # dist-extension/criterion-club-watch-along-<version>.zip
    python3 scripts/package_extension.py --dev    # keep the localhost entries
    python3 scripts/package_extension.py --tag    # also tag the commit extension-v<version>
    python3 scripts/package_extension.py --tag --release   # and publish it on GitHub

The zip holds the extension's files with `manifest.json` at its root, leaving
out the README and dotfiles. Unless `--dev`, the packaged manifest drops the
`localhost` addresses (the dev server's), which a store build has no use for:
loading the folder unpacked keeps them.

Before writing anything it checks that every file the manifest names exists,
and that the README's "current version" matches the manifest's.

`--tag` makes a local annotated tag and refuses if `extension/` has
uncommitted changes or the tag already exists. It doesn't push.

`--release` pushes the tag and makes a GitHub release for it with the zip
attached: the site's install link (`EXTENSION_URL` in
`src/components/watch/WatchMenu.tsx`) downloads that zip. The release is
never marked latest, so it doesn't displace the site's own releases. Run it
before pushing the version bump to `main`, which deploys the site with a link
to the new version's zip.

The zip is the same bytes for the same files: entries are sorted and carry a
fixed timestamp.
"""

import argparse
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT = ROOT / "extension"
OUT = ROOT / "dist-extension"
NAME = "criterion-club-watch-along"

SKIP = {"README.md"}
FIXED_TIME = (1980, 1, 1, 0, 0, 0)


def fail(message: str) -> None:
    print(f"package_extension: {message}", file=sys.stderr)
    sys.exit(1)


def is_dev_pattern(pattern: str) -> bool:
    return "://localhost" in pattern or "://127.0.0.1" in pattern


def without_dev(manifest: dict) -> dict:
    """The manifest with every localhost match pattern taken out."""
    manifest = json.loads(json.dumps(manifest))
    manifest["host_permissions"] = [
        p for p in manifest.get("host_permissions", []) if not is_dev_pattern(p)
    ]
    for key in ("content_scripts", "web_accessible_resources"):
        for entry in manifest.get(key, []):
            entry["matches"] = [p for p in entry.get("matches", []) if not is_dev_pattern(p)]
            if not entry["matches"]:
                fail(f"a {key} entry would match nothing without localhost")
    return manifest


def named_files(manifest: dict) -> set[str]:
    """Every file the manifest refers to."""
    files = set(manifest.get("icons", {}).values())
    background = manifest.get("background", {})
    if "service_worker" in background:
        files.add(background["service_worker"])
    files.update(background.get("scripts", []))
    for script in manifest.get("content_scripts", []):
        files.update(script.get("js", []))
        files.update(script.get("css", []))
    for entry in manifest.get("web_accessible_resources", []):
        files.update(entry.get("resources", []))
    return files


def packaged_files() -> list[Path]:
    files = []
    for path in sorted(EXT.rglob("*")):
        rel = path.relative_to(EXT)
        if not path.is_file() or rel.name in SKIP:
            continue
        if any(part.startswith(".") or part == "__pycache__" for part in rel.parts):
            continue
        files.append(path)
    return files


def check_readme(version: str) -> None:
    readme = (EXT / "README.md").read_text()
    match = re.search(r"current version is \*\*([^*]+)\*\*", readme)
    if match and match.group(1) != version:
        fail(f"README says the current version is {match.group(1)}, manifest says {version}")


def git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout.strip()


def tag(version: str) -> str:
    name = f"extension-v{version}"
    if git("status", "--porcelain", "--", "extension"):
        fail("extension/ has uncommitted changes: commit them before tagging")
    if git("tag", "--list", name):
        fail(f"tag {name} already exists: bump the version in manifest.json")
    git("tag", "-a", name, "-m", f"extension {version}")
    return name


def release(version: str, zip_path: Path) -> str:
    name = f"extension-v{version}"
    if not git("tag", "--list", name):
        fail(f"tag {name} doesn't exist: run with --tag")
    repo = git("remote", "get-url", "origin")
    repo = re.sub(r"^(https://github\.com/|git@github\.com:)|\.git$", "", repo)

    def gh(*args: str) -> str:
        result = subprocess.run(["gh", *args], cwd=ROOT, capture_output=True, text=True)
        if result.returncode:
            fail(f"gh {args[0]} failed: {result.stderr.strip() or result.stdout.strip()}")
        return result.stdout.strip()

    existing = subprocess.run(
        ["gh", "api", f"repos/{repo}/releases/tags/{name}"], cwd=ROOT, capture_output=True
    )
    if existing.returncode == 0:
        fail(f"{name} already has a release: bump the version in manifest.json")
    git("push", "origin", name)
    gh(
        "api", f"repos/{repo}/releases", "-X", "POST",
        "-f", f"tag_name={name}",
        "-f", f"name=Watch-along extension {version}",
        "-f", "make_latest=false",
        "-f", "body=The watch-along browser extension. Unzip it, then in "
        "chrome://extensions turn on Developer mode, press Load unpacked and "
        "choose the unzipped folder.",
    )
    gh("release", "upload", name, str(zip_path))
    return f"https://github.com/{repo}/releases/tag/{name}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Zip the browser extension for the stores.")
    parser.add_argument("--dev", action="store_true", help="keep the localhost entries")
    parser.add_argument("--tag", action="store_true", help="tag the commit extension-v<version>")
    parser.add_argument(
        "--release", action="store_true", help="push the tag and attach the zip to a GitHub release"
    )
    args = parser.parse_args()
    if args.release and args.dev:
        fail("--release publishes the store zip: leave out --dev")

    manifest = json.loads((EXT / "manifest.json").read_text())
    version = manifest.get("version")
    if not version:
        fail("manifest.json has no version")

    files = packaged_files()
    rels = {path.relative_to(EXT).as_posix() for path in files}
    missing = sorted(named_files(manifest) - rels)
    if missing:
        fail(f"manifest names files that aren't there: {', '.join(missing)}")
    check_readme(version)

    if not args.dev:
        manifest = without_dev(manifest)

    OUT.mkdir(exist_ok=True)
    suffix = "-dev" if args.dev else ""
    zip_path = OUT / f"{NAME}-{version}{suffix}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for path in files:
            rel = path.relative_to(EXT).as_posix()
            info = zipfile.ZipInfo(rel, date_time=FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            data = (
                (json.dumps(manifest, indent=4) + "\n").encode()
                if rel == "manifest.json"
                else path.read_bytes()
            )
            zf.writestr(info, data)

    size = zip_path.stat().st_size
    print(f"{zip_path.relative_to(ROOT)}  ({len(files)} files, {size / 1024:.0f} KiB)")

    if args.tag:
        name = tag(version)
        if not args.release:
            print(f"tagged {name}: push it with  git push origin {name}")

    if args.release:
        print(f"released {release(version, zip_path)}")


if __name__ == "__main__":
    main()
