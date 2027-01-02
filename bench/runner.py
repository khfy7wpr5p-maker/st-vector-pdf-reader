"""Fresh Linux processes for comparable elapsed time and peak RSS per engine."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import sys

from measure import ROOT, WASM
from scores import InvalidScore, LIMIT, UnsupportedGrace, read_score, require

AUDIVERIS = "5.11.0"


def pdf_pages(path):
    result = subprocess.run(["pdfinfo", str(path)], capture_output=True, timeout=30,
                            env={**os.environ, "LC_ALL": "C"})
    match = re.search(rb"^Pages:\s+(\d+)", result.stdout, re.M)
    require(result.returncode == 0 and match and int(match[1]), "bad-pdf")
    return int(match[1])


def measure(engine, pdf, audiveris, work, timeout):
    # An engine forked directly from the corpus process inherits its RSS high-water floor.
    args = [sys.executable, "-I", "-S", ROOT / "bench/measure.py", engine, str(round(timeout * 1000)), pdf]
    env = os.environ.copy()
    if engine == "audiveris":
        env["AUDIVERIS"] = os.fspath(audiveris) if audiveris else ""
    try:
        return json.loads(subprocess.check_output(args, cwd=work, env=env, stderr=subprocess.DEVNULL))
    except (subprocess.CalledProcessError, ValueError) as exc:
        raise OSError("measurement failed") from exc


def audit_log(path, pages):
    sheets = set()
    listed = False
    warnings = 0
    ocr_error = False
    with path.open(errors="replace") as log:
        for line in log:
            warnings += "WARN " in line
            if any(msg in line for msg in ("Could not initialize TessBaseAPI", "couldn't load any languages",
                                         "Failed loading language", "No OCR languages")):
                ocr_error = True
            if "Exporting sheet(s):" in line:
                listed = True
                sheets.update(int(n) for n in re.findall(r"#(\d+)", line.split("Exporting sheet(s):")[-1]))
    info = {"warnings": warnings}
    if pages and not listed:
        info["status"] = "unverified-pages"
    elif pages:
        info["unread_pages"] = sorted(set(range(1, pages + 1)) - sheets)
        if info["unread_pages"] or len(sheets) != pages:
            info["status"] = "partial"
    if ocr_error:
        info["status"] = "ocr-error"
    return info


def run_engine(engine, pdf, audiveris, timeout, pages=None):
    with tempfile.TemporaryDirectory() as workspace:
        work = Path(workspace)
        out = work / "out"
        out.mkdir()
        try:
            code, info = measure(engine, pdf, audiveris, work, timeout)
        except OSError:
            return {"status": "launch-error"}, {}
        if info["status"] == "timeout":
            return info, {}
        if code:
            info["status"] = ({2: "size-limit", 3: "rejected"}.get(code, "process-error")
                              if engine == "copyist" else "process-error")
            return info, {}
        try:
            if engine == "copyist":
                info.update(json.loads((work / "stdout").read_bytes()))
                if info["unread"] or (pages and info["pages"] != pages):
                    info["status"] = "partial"
            else:
                info.update(audit_log(work / "stdout", pages))
            files = [f for f in out.rglob("*") if f.suffix.lower() in {".xml", ".musicxml", ".mxl"}]
            require(files, "no-export")
            require(len(files) == 1, "multiple-exports")
            export = files[0]
            require(export.is_file() and export.resolve().is_relative_to(out) and
                    export.stat().st_size <= LIMIT, "bad-export")
            bars = read_score(export.read_bytes())
            return info, bars
        except InvalidScore as exc:
            info["status"] = str(exc)
            if isinstance(exc, UnsupportedGrace):
                info["grace_bars"] = exc.bars
        except (OSError, ValueError):
            info["status"] = "bad-export"
        return info, {}
