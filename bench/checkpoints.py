"""Optional private recovery for completed pairs. Nothing here stores PDFs or MusicXML."""
from functools import partial
from hashlib import file_digest, sha256
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from runner import WASM
from scores import InvalidScore, require


def publish(path, data, staging=None):
    # Keep the destination absent until every byte is written. Never replace another run.
    with NamedTemporaryFile(dir=staging or path.parent, mode="w", encoding="utf-8") as tmp:
        json.dump(data, tmp, indent=2, ensure_ascii=False)
        tmp.flush()
        os.fsync(tmp.fileno())
        os.link(tmp.name, path)


def signature(data):
    return sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def identity(meta, jobs, cli, variant):
    # A change in any input, including a not-yet-completed partner, starts a different run.
    inputs = [(j["id"], j["variant"], j["pages"], j["pdf_sha256"], j["reference_sha256"]) for j in jobs]
    folder = Path(__file__).parent
    files = [folder / name for name in ("benchmark.py", "checkpoints.py", "measure.py",
                                        "runner.py", "scores.py", "copyist.mjs")]
    files.append(Path(cli))
    if WASM.is_file():
        files.append(WASM)
    env = {name: os.getenv(name) for name in ("OMP_THREAD_LIMIT", "JAVA_TOOL_OPTIONS", "TESSDATA_PREFIX")}
    if env["TESSDATA_PREFIX"]:
        ocr = Path(env["TESSDATA_PREFIX"]) / "eng.traineddata"
        if ocr.is_file():
            files.append(ocr)
    hashes = []
    for path in files:
        with path.open("rb") as stream:
            hashes.append(file_digest(stream, "sha256").hexdigest())
    return signature([meta, variant, inputs, cli, env, hashes])


class Checkpoints:
    def __init__(self, report, jobs, meta, cli, variant):
        folder = report.with_name(report.name + ".progress")
        require(not folder.is_symlink(), "private-progress-required")
        folder.mkdir(mode=0o700, exist_ok=True)
        info = folder.stat()
        require(info.st_uid == os.getuid() and info.st_mode & 0o077 == 0, "private-progress-required")
        self.folder = folder
        self.current = partial(identity, meta, jobs, cli, variant)
        self.key = self.current()
        index = folder / "run.json"
        if not index.exists():
            require(not any(folder.iterdir()), "private-progress-required")
            publish(index, self.key, staging=report.parent)
        require(index.is_file() and not index.is_symlink() and json.loads(index.read_bytes()) == self.key,
                "different-run-use-new-report")

    def result(self, index, compute):
        # Bind the row to its position and run. Reject corruption or swapped rows.
        path = self.folder / f"pair-{index}.json"
        require(not path.is_symlink(), "damaged-pair")
        if path.exists():
            require(path.is_file(), "damaged-pair")
            try:
                data = json.loads(path.read_bytes())
                row = data["row"]
            except (ValueError, KeyError, TypeError) as exc:
                raise InvalidScore("damaged-pair") from exc
            require(data.get("checksum") == signature([self.key, index, row]), "damaged-pair")
            return row
        row = compute()
        require(self.current() == self.key, "changed-run-retry")
        publish(path, {"row": row, "checksum": signature([self.key, index, row])})
        return row
