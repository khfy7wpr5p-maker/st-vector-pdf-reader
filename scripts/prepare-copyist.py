"""Prepare a pinned, patched Copyist checkout without editing Cargo's cache."""
from pathlib import Path
import subprocess
import tempfile
import tomllib

ENGINE = Path(__file__).resolve().parents[1] / "engine"
DEPENDENCY = tomllib.loads((ENGINE / "Cargo.toml").read_text())["dependencies"]["fm-vector"]
PATCH = ENGINE / "patches" / "opening-accidentals.patch"
CHECKOUT = ENGINE / ".copyist"
# Git tree of the pinned source with exactly our patch staged.
PATCHED_TREE = "cd41e7014bb9fa1f7e06041d403c082eafaa7f7a"


def git(root, *args):
    return subprocess.check_output(["git", *args], cwd=root, text=True).strip()


def verify(root):
    if (root.is_symlink() or not (root / ".git").is_dir()
            or git(root, "rev-parse", "HEAD") != DEPENDENCY["rev"]
            or git(root, "write-tree") != PATCHED_TREE
            or git(root, "diff", "--name-only") or git(root, "ls-files", "--others")):
        raise SystemExit(f"Unexpected Copyist checkout. Inspect and move {root} before retrying.")
    git(root, "apply", "--index", "--reverse", "--check", str(PATCH))


def main():
    if CHECKOUT.exists() or CHECKOUT.is_symlink():
        verify(CHECKOUT)
        return
    with tempfile.TemporaryDirectory(dir=ENGINE, prefix=".prepare-copyist-") as tmp:
        root = Path(tmp) / "src"
        root.mkdir()
        git(root, "init", "--quiet")
        git(root, "fetch", "--no-tags", "--depth=1", DEPENDENCY["git"], DEPENDENCY["rev"])
        git(root, "-c", "core.autocrlf=false", "checkout", "--quiet", "--detach", "FETCH_HEAD")
        git(root, "apply", "--index", str(PATCH))
        verify(root)
        root.rename(CHECKOUT)


if __name__ == "__main__":
    main()
