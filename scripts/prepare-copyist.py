"""Prepare a pinned, patched Copyist checkout without editing Cargo's cache."""
from pathlib import Path
import subprocess
import tempfile
import tomllib

ENGINE = Path(__file__).resolve().parents[1] / "engine"
DEPENDENCY = tomllib.loads((ENGINE / "Cargo.toml").read_text())["dependencies"]["fm-vector"]
PATCHES = (
    ENGINE / "patches" / "opening-accidentals.patch",
    ENGINE / "patches" / "printed-ties.patch",
    ENGINE / "patches" / "beamed-unison.patch",
    ENGINE / "patches" / "solo-rhythm.patch",
    ENGINE / "patches" / "ensemble-voices.patch",
    ENGINE / "patches" / "note-positions.patch",
    ENGINE / "patches" / "ensemble-timing.patch",
    ENGINE / "patches" / "ensemble-boundaries.patch",
    ENGINE / "patches" / "staff-lines.patch",
)
CHECKOUT = ENGINE / ".copyist"
# Git tree of the pinned source with exactly our patches staged.
PATCHED_TREE = "4f277a933b7ff192e269ffc8805777a54e1fa8b8"


def git(root, *args):
    return subprocess.check_output(["git", *args], cwd=root, text=True).strip()


def verify(root):
    if (root.is_symlink() or not (root / ".git").is_dir()
            or git(root, "rev-parse", "HEAD") != DEPENDENCY["rev"]
            or git(root, "write-tree") != PATCHED_TREE
            or git(root, "diff", "--name-only") or git(root, "ls-files", "--others")):
        raise SystemExit(f"Unexpected Copyist checkout. Inspect and move {root} before retrying.")
    for patch in PATCHES:
        git(root, "apply", "--index", "--reverse", "--check", str(patch))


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
        for patch in PATCHES:
            git(root, "apply", "--index", str(patch))
        verify(root)
        root.rename(CHECKOUT)


if __name__ == "__main__":
    main()
