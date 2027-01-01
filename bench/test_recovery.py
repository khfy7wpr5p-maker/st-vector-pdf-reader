"""Recovery through the command line with real PDF admission and synthetic engine events."""
import contextlib
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import benchmark
from scores import InvalidScore
from test_runner import fixture
from test_scores import score, note


class Recovery(unittest.TestCase):
    def setUp(self):
        data = tempfile.TemporaryDirectory()
        self.addCleanup(data.cleanup)
        self.root = Path(data.name)
        self.report = self.root / "report.json"
        self.progress = self.root / "report.json.progress"
        self.manifest = self.root / "list.json"
        self.manifest.write_text(json.dumps([dict(id="A", group="solo", kind="real", source="example",
            reference_source="test", independent=True, permission="study",
            pdf="a.pdf", scan="b.pdf", reference="a.xml")]))
        (self.root / "a.xml").write_bytes(score(note()))
        (self.root / "a.pdf").write_bytes(fixture())
        (self.root / "b.pdf").write_bytes(fixture(True))
        self.calls = []
        self.wait_for_later = False
        self.stop = "scan"
        self.version = "first"
        self.addCleanup(os.umask, os.umask(0o077))

    def run_cli(self, *args):
        original = benchmark.run_pair
        def pair(job, cli, timeout, **kwargs):
            self.calls.append(job["variant"])
            if job["variant"] == self.stop:
                if self.wait_for_later:
                    # The slow first job is still running when the second is committed.
                    saved = self.progress / "pair-1.json"
                    for _ in range(200):
                        if saved.exists():
                            break
                        time.sleep(0.05)
                    self.assertTrue(saved.exists())
                raise InterruptedError
            def engine(*args, **kwargs):
                return {"status": "read", "ms": 13, "peak_kib": 25}, job["_bars"]
            return original(job, cli, timeout, run=engine)

        argv = ["benchmark.py", str(self.manifest), str(self.report), "--audiveris", sys.executable, *args]
        with patch.object(sys, "argv", argv), patch.object(benchmark, "run_pair", pair), \
                patch.object(benchmark, "versions", return_value={"wasm_sha256": self.version}), \
                contextlib.redirect_stdout(io.StringIO()):
            return benchmark.main()

    def interrupt(self, *args):
        with self.assertRaises(InterruptedError):
            self.run_cli("--resume", *args)
        self.assertFalse(self.report.exists())
        self.stop = None

    def test_interruption_only_retries_incomplete_pair(self):
        self.interrupt()
        self.assertEqual(self.run_cli("--resume"), 2)
        self.assertEqual(self.calls, ["digital", "scan", "scan"])
        data = json.loads(self.report.read_bytes())
        self.assertEqual([x["variant"] for x in data["rows"]], ["digital", "scan"])
        self.assertEqual(data["summary"]["works"], 1)
        self.assertEqual(data["summary"]["digital"]["copyist"]["exact"], 1)
        self.assertEqual(self.report.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.progress.stat().st_mode & 0o777, 0o700)
        with self.assertRaisesRegex(InvalidScore, "new-output"):
            self.run_cli("--resume")

    def test_worker_saves_completed_pair_even_if_the_first_pair_failed(self):
        self.stop = "digital"
        self.wait_for_later = True
        self.interrupt("--workers", "2")
        self.calls.clear()
        self.assertEqual(self.run_cli("--resume", "--workers", "2"), 2)
        self.assertEqual(self.calls, ["digital"])

    def test_changed_inputs_version_and_options_cannot_mix_with_old_results(self):
        self.interrupt()
        self.calls.clear()
        for name in ("a.pdf", "b.pdf", "a.xml", "list.json"):
            path = self.root / name
            before = path.read_bytes()
            path.write_bytes(before + b" ")
            with self.subTest(name=name), self.assertRaisesRegex(InvalidScore, "different-run"):
                self.run_cli("--resume")
            path.write_bytes(before)
        for flag, value in [("--timeout", "20"), ("--workers", "2")]:
            with self.assertRaisesRegex(InvalidScore, "different-run"):
                self.run_cli("--resume", flag, value)
        self.version = "changed"
        with self.assertRaisesRegex(InvalidScore, "different-run"):
            self.run_cli("--resume")
        self.assertEqual(self.calls, [])

    def test_damaged_pair_does_not_count_as_a_result(self):
        self.interrupt()
        entry, = self.progress.glob("pair-*.json")
        data = json.loads(entry.read_bytes())
        data["row"]["copyist"]["peak_kib"] += 1
        entry.write_text(json.dumps(data))
        with self.assertRaisesRegex(InvalidScore, "damaged-pair"):
            self.run_cli("--resume")
        self.assertFalse(self.report.exists())

    def test_no_checkpoint_by_default_and_no_redirected_directory(self):
        with self.assertRaises(InterruptedError):
            self.run_cli()
        self.assertFalse(self.progress.exists())
        self.progress.symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(InvalidScore, "private-progress"):
            self.run_cli("--resume")

    def test_changing_ocr_data_invalidates_progress(self):
        lang = self.root / "eng.traineddata"
        with patch.dict(os.environ, TESSDATA_PREFIX=str(self.root)):
            lang.write_bytes(b"first")
            self.interrupt()
            lang.write_bytes(b"second")
            with self.assertRaisesRegex(InvalidScore, "different-run"):
                self.run_cli("--resume")

    def test_private_unrelated_directory_is_left_untouched(self):
        self.progress.mkdir(mode=0o700)
        other = self.progress / "other.txt"
        other.write_bytes(b"unrelated")
        with self.assertRaisesRegex(InvalidScore, "private-progress"):
            self.run_cli("--resume")
        self.assertEqual(list(self.progress.iterdir()), [other])

    @unittest.skipUnless(benchmark.WASM.exists(), "Build the Copyist WASM target first")
    def test_real_ctrl_c_does_not_cache_interrupted_helper(self):
        cli = self.root / "reader"
        cli.write_text("""#!/usr/bin/env python3
from pathlib import Path
import sys, time
if sys.argv[1] == "-version":
    print("Version: 5.11.0")
    sys.exit(0)
base = Path(__file__).parent
if not (base / "done").exists():
    (base / "done").touch()
elif not (base / "entered").exists():
    (base / "entered").touch()
    time.sleep(20)
print("Exporting sheet(s): [#1]")
(Path(sys.argv[4]) / "out.xml").write_bytes((base / "a.xml").read_bytes())
""")
        cli.chmod(0o700)
        cmd = [sys.executable, "-B", benchmark.__file__, self.manifest, self.report,
               "--audiveris", cli, "--resume"]
        with subprocess.Popen(cmd, start_new_session=True, stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL) as proc:
            for _ in range(600):
                if proc.poll() is not None or (self.root / "entered").exists():
                    break
                time.sleep(0.05)
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGINT)
            self.assertNotEqual(proc.wait(timeout=20), 0)
        self.assertTrue((self.root / "entered").exists())
        self.assertFalse(self.report.exists())
        self.assertEqual(len(list(self.progress.glob("pair-*.json"))), 1)
        resumed = subprocess.run(cmd, capture_output=True, timeout=30)
        self.assertEqual(resumed.returncode, 2, resumed.stderr)
        rows = json.loads(self.report.read_bytes())["rows"]
        self.assertEqual([r["audiveris"]["status"] for r in rows], ["read", "read"])
        self.assertEqual(rows[1]["copyist"]["status"], "rejected")

    def test_other_installation_with_identical_launcher_is_a_different_run(self):
        a, b = (self.root / name for name in ("one", "two"))
        for path in (a, b):
            path.write_text("#!/bin/sh\nexit 0\n")
            path.chmod(0o700)
        self.interrupt("--audiveris", str(a))
        with self.assertRaisesRegex(InvalidScore, "different-run"):
            self.run_cli("--resume", "--audiveris", str(b))

    def test_changed_request_with_same_input_subset_still_requires_a_new_report(self):
        data = json.loads(self.manifest.read_bytes())
        data[0].pop("scan")
        self.manifest.write_text(json.dumps(data))
        self.stop = "digital"
        self.interrupt("--variant", "both")
        with self.assertRaisesRegex(InvalidScore, "different-run"):
            self.run_cli("--resume", "--variant", "digital")

    def test_private_temporary_root_required(self):
        with patch.object(tempfile, "gettempdir", return_value=str(benchmark.ROOT)):
            with self.assertRaisesRegex(InvalidScore, "private-temp"):
                self.run_cli("--resume")
        self.assertFalse(self.progress.exists())
        self.assertEqual(self.calls, [])

    def test_change_during_measurement_cannot_be_saved(self):
        cli = self.root / "engine"
        cli.write_text("#!/bin/sh\nexit 0\n")
        cli.chmod(0o700)
        original = benchmark.run_pair
        def changing(*args, **kwargs):
            cli.write_text("#!/bin/sh\nexit 1\n")
            return original(*args, **kwargs)
        with patch.object(benchmark, "run_pair", changing), self.assertRaisesRegex(InvalidScore, "changed-run"):
            self.run_cli("--resume", "--audiveris", str(cli))
        self.assertFalse(list(self.progress.glob("pair-*.json")))

    def test_measured_failures_survive_but_launch_errors_stop_the_pair(self):
        for status in ("rejected", "timeout", "process-error"):
            response = ({"status": status}, {})
            with patch.object(benchmark, "run_engine", return_value=response):
                self.assertEqual(benchmark.resumable_engine(), response)
        with patch.object(benchmark, "run_engine", return_value=({"status": "launch-error"}, {})):
            with self.assertRaisesRegex(InvalidScore, "incomplete-measurement"):
                benchmark.resumable_engine()
