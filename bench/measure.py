"""Measure one process from a small, fresh parent, independent of corpus size."""
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
WASM = ROOT / "engine/target/wasm32-unknown-unknown/release/vpr.wasm"


def engine_command(engine, pdf, out):
    if not pdf.is_absolute() or not pdf.is_file():
        raise ValueError("expected an absolute input file")
    if engine == "copyist":
        return ["node", ROOT / "bench/copyist.mjs", WASM, pdf, out / "score.musicxml"]
    if engine == "audiveris":
        # Only the launcher configured by the parent is executable. The PDF is data.
        launcher = Path(os.environ["AUDIVERIS"])
        if not launcher.is_absolute() or not launcher.is_file() or not os.access(launcher, os.X_OK):
            raise ValueError("invalid Audiveris launcher")
        return [launcher, "-batch", "-export", "-output", out, "--", pdf]
    raise ValueError("unknown engine")


def measure(engine, timeout, pdf):
    if timeout <= 0:
        raise ValueError("expected a positive timeout")
    work = Path.cwd()
    cmd = engine_command(engine, pdf, work / "out")
    # wait4 measures only this job. RUSAGE_CHILDREN would mix previous invocations.
    start = time.monotonic()
    with (work / "stdout").open("wb") as log, subprocess.Popen(
        cmd, cwd=work, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
        start_new_session=True, env={**os.environ, "LC_ALL": "C.UTF-8",
                                     "XDG_CONFIG_HOME": str(work / "config"),
                                     "XDG_DATA_HOME": str(work / "data")}
    ) as child:
        expired = False
        try:
            while True:
                pid, status, usage = os.wait4(child.pid, os.WNOHANG)
                if pid:
                    break
                if time.monotonic() - start >= timeout:
                    expired = True
                    os.killpg(child.pid, signal.SIGKILL)
                    _, status, usage = os.wait4(child.pid, 0)
                    break
                time.sleep(0.01)
            child.returncode = os.waitstatus_to_exitcode(status)
        except BaseException:
            if child.returncode is None:
                os.killpg(child.pid, signal.SIGKILL)
            raise
    return child.returncode, {"ms": round(1000 * (time.monotonic() - start)),
                              "peak_kib": usage.ru_maxrss, "status": "timeout" if expired else "read"}


if __name__ == "__main__":
    engine_name, timeout_ms, input_path = sys.argv[1:]
    print(json.dumps(measure(engine_name, int(timeout_ms) / 1000, Path(input_path))))
