"""Measure one process from a small, fresh parent, independent of corpus size."""
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time


def measure(cmd, work, timeout):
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
    print(json.dumps(measure(sys.argv[3:], Path(sys.argv[1]), int(sys.argv[2]) / 1000)))
