"""VPR-04. Private local paired benchmark. Only aggregate counts leave each process."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from hashlib import sha256
import json
import os
from pathlib import Path
import platform
import re
import shutil
from statistics import median
import subprocess
import sys
import tempfile
import tomllib

from checkpoints import Checkpoints, publish
from runner import AUDIVERIS, ROOT, WASM, pdf_pages, run_engine
from scores import LIMIT, METRICS, InvalidScore, compare, read_score, require

ENGINES = ("copyist", "audiveris")
TARGET = 30


def digest(data):
    return sha256(data).hexdigest()


def checked_path(root, name):
    require(isinstance(name, str) and name and not Path(name).is_absolute(), "invalid-path")
    path = (root / name).resolve()
    require(path.is_relative_to(root) and not path.is_relative_to(ROOT) and path.is_file(), "missing-or-external-file")
    return path


def prepare(root, rows):
    require(isinstance(rows, list) and 0 < len(rows) <= TARGET, "expected-1-to-30-works")
    ids, refs, pdfs, sources = set(), set(), set(), set()
    jobs = []
    for row in rows:
        keys = ("id", "group", "source", "permission", "reference_source")
        require(isinstance(row, dict) and all(isinstance(row.get(k), str) and row[k].strip()
                                              for k in keys), "missing-provenance")
        require(row.get("kind") == "real" and row.get("independent") is True, "not-independent")
        require(re.fullmatch(r"[\w.-]{1,64}", row["id"]), "invalid-id")
        ref = checked_path(root, row.get("reference"))
        require(ref.stat().st_size <= LIMIT, "oversize")
        raw = ref.read_bytes()
        bars = read_score(raw, reference=True)
        # Identity by musical contents, independent of filenames, ZIP metadata and encoding.
        identity = tuple((k, frozenset(v.items())) for k, v in bars.items())
        require(row["id"] not in ids and identity not in refs and row["source"].strip() not in sources,
                "duplicate-work")
        ids.add(row["id"])
        refs.add(identity)
        sources.add(row["source"].strip())
        pages = None
        for field, variant in [("pdf", "digital"), ("scan", "scan")]:
            if field == "scan" and field not in row:
                continue
            path = checked_path(root, row.get(field))
            require(0 < path.stat().st_size <= 64 * 1024 * 1024, "pdf-size")
            data = path.read_bytes()
            signature = digest(data)
            require(data.startswith(b"%PDF-") and signature not in pdfs, "bad-or-duplicate-pdf")
            pdfs.add(signature)
            n = pdf_pages(path)
            require(pages is None or n == pages, "scan-page-count")
            pages = n
            jobs.append({**{k: row[k].strip() for k in keys}, "variant": variant, "pages": n,
                         "reference_sha256": digest(raw), "pdf_sha256": signature,
                         "_file": path, "_bars": bars})
    return jobs


def select_jobs(jobs, variant):
    if variant == "both":
        return jobs
    selected = [job for job in jobs if job["variant"] == variant]
    require(selected and {j["id"] for j in selected} == {j["id"] for j in jobs}, "missing-variant")
    return selected


def run_pair(job, cli, timeout, run=run_engine):
    row = {k: v for k, v in job.items() if not k.startswith("_")}
    data = job["_file"].read_bytes()
    require(digest(data) == job["pdf_sha256"], "changed-pdf")
    with tempfile.TemporaryDirectory() as tmp:
        doc = Path(tmp) / "input.pdf"
        doc.write_bytes(data)
        doc.chmod(0o400)
        for engine in ENGINES:
            info, bars = run(engine, doc, cli, timeout, pages=row["pages"])
            require(digest(doc.read_bytes()) == row["pdf_sha256"], "changed-pdf")
            result = compare(job["_bars"], bars)
            if info["status"] == "read" and job["_bars"].keys() != bars.keys():
                info["status"] = "structure-mismatch"
            row[engine] = {**info, **result, "has_export": bool(bars)}
    return row


def summarize(rows):
    main = {row["id"]: row for row in rows}.values()
    result = {"works": len(main), "groups": dict(Counter(r["group"] for r in main)),
              "complete": len(main) == TARGET and all(
                  row[e]["status"] == "read" and not row[e]["wrong_bars"]
                  for e in ENGINES for row in rows)}
    for variant in ("digital", "scan"):
        items = [row for row in rows if row["variant"] == variant]
        result[variant] = {"documents": len(items), "pages": sum(r["pages"] for r in items)}
        for engine in ENGINES:
            values = [row[engine] for row in items]
            counts = {k: [sum(v["counts"][k][i] for v in values) for i in range(3)]
                      for k in METRICS}
            written = [v for v in values if v["counts"]["symbol"][0]]
            timed = [x["ms"] for x in values if "ms" in x]
            peaks = [x["peak_kib"] for x in values if "peak_kib" in x]
            result[variant][engine] = {
                "performance": {"timed": len(timed), "median_ms": median(timed) if timed else None,
                                "max_peak_kib": max(peaks, default=None)},
                "status": dict(Counter(x["status"] for x in values)),
                "exact": sum(not v["wrong_bars"] and v["status"] == "read" for v in values),
                "failed_pages": sum(row["pages"] for row in items if not row[engine]["has_export"]),
                "flagged_pages": sum(len(v.get("unread_pages", [])) for v in values if v["has_export"]),
                "wrong_bars": sum(len(v["wrong_bars"]) for v in values),
                "chord_documents": len(written),
                "written_only": {k: [sum(v["counts"][k][i] for v in written) for i in range(3)]
                                 for k in ("symbol", "harmony")},
                "spurious_symbols": sum(v["counts"]["symbol"][1] for v in values
                                        if not v["counts"]["symbol"][0]),
                "counts": counts,
            }
    return result


def versions(exe):
    require(platform.system() == "Linux", "linux-required-for-wait4")
    data = subprocess.run([exe, "-version"], capture_output=True, timeout=30, check=True)
    version = (data.stdout + data.stderr).decode(errors="replace")
    require(re.search(r"Version:\s*" + re.escape(AUDIVERIS) + r"\b", version), "audiveris-version")
    require(WASM.is_file(), "build-wasm-first")
    cargo = tomllib.loads((ROOT / "engine/Cargo.toml").read_text())
    return {"audiveris": AUDIVERIS, "copyist_dependency": cargo["dependencies"]["fm-vector"]["rev"],
            "wasm_sha256": digest(WASM.read_bytes()), "os": platform.system(),
            "machine": platform.machine(), "node": subprocess.check_output(["node", "-v"], text=True).strip()}


def resumable_engine(*args, **kwargs):
    info, bars = run_engine(*args, **kwargs)
    # The helper can be interrupted by the same Ctrl+C as its parent. No measurement
    # exists in that case. A completed timeout or PDF rejection is still a result.
    require(info["status"] != "launch-error", "incomplete-measurement-retry")
    return info, bars


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--audiveris", default=os.getenv("AUDIVERIS", "Audiveris"))
    parser.add_argument("--timeout", type=int, default=240)
    parser.add_argument("--variant", choices=["both", "scan", "digital"], default="both")
    parser.add_argument("--workers", type=int, choices=[1, 2, 3], default=1)
    parser.add_argument("--resume", action="store_true",
                        help="Save completed pairs next to the private report and reuse them after interruption")
    args = parser.parse_args()
    os.umask(0o077)
    manifest = args.manifest.resolve()
    output = args.report.resolve()
    require(not output.is_relative_to(ROOT) and not manifest.is_relative_to(ROOT), "use-private-folder")
    require(not Path(tempfile.gettempdir()).resolve().is_relative_to(ROOT), "private-temp-required")
    require(not output.exists() and args.timeout > 0, "new-output-and-positive-timeout-required")
    raw = manifest.read_bytes()
    jobs = select_jobs(prepare(manifest.parent, json.loads(raw)), args.variant)
    exe = shutil.which(args.audiveris)
    require(exe, "audiveris-not-found")
    exe = str(Path(exe).resolve())
    meta = dict(versions(exe), workers=args.workers, timeout=args.timeout, manifest_sha256=digest(raw))
    progress = Checkpoints(output, jobs, meta, exe, args.variant) if args.resume else None

    def evaluate(item):
        index, job = item
        if not progress:
            return run_pair(job, exe, args.timeout)
        compute = partial(run_pair, job, exe, args.timeout, run=resumable_engine)
        return progress.result(index, compute)

    rows = []
    with ThreadPoolExecutor(args.workers) as pool:
        for row in pool.map(evaluate, enumerate(jobs)):
            rows.append(row)
            print(len(rows), len(jobs), row["id"], row["variant"],
                  *(row[e]["status"] for e in ENGINES), flush=True)
    summary = summarize(rows)
    report = {"meta": meta, "summary": summary, "rows": rows}
    if progress:
        publish(output, report)
    else:
        with output.open("x") as f:
            json.dump(report, f, indent=2, ensure_ascii=False)
    print("Full match" if summary["complete"] else "Differences or incomplete coverage")
    return 0 if summary["complete"] else 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        sys.exit(str(exc) if isinstance(exc, InvalidScore) else type(exc).__name__)
