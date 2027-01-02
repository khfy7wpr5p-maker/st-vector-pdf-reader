from contextlib import chdir
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from measure import measure
from runner import ROOT, WASM, run_engine, pdf_pages
from test_scores import score, note


def fixture(scan=False):
    return subprocess.check_output(["node", "--input-type=module", "-e",
        "import {examplePdf} from './web/sample.mjs';"
        "process.stdout.write(examplePdf({scan:" + str(scan).lower() + "}))"], cwd=ROOT)


class Engines(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.doc = Path(self.temp.name) / "in.pdf"
        self.doc.write_bytes(fixture())

    def stub(self, body):
        path = self.doc.with_name("test cli")
        path.write_text("#!/usr/bin/env python3\nimport sys, time, pathlib\n"
                        "assert sys.argv[1:4] == ['-batch', '-export', '-output']\n"
                        "out=pathlib.Path(sys.argv[4]); assert sys.argv[-2]=='--'\n"
                        "assert pathlib.Path(sys.argv[-1]).read_bytes().startswith(b'%PDF')\n" + body)
        path.chmod(0o700)
        return str(path)

    def test_adapters_and_peak_memory(self):
        self.assertEqual(pdf_pages(self.doc), 1)
        cli = self.stub(f"(out/'export.musicxml').write_bytes({score(note())!r})")
        result, bars = run_engine("audiveris", self.doc, cli, 10)
        self.assertEqual(result["status"], "read")
        self.assertEqual(len(bars), 1)
        self.assertGreater(result["peak_kib"], 0)
        self.assertGreater(result["ms"], 0)

    def test_unknown_engine_cannot_launch_a_configured_program(self):
        marker = self.doc.with_name("started")
        cli = self.stub("pathlib.Path(__file__).with_name('started').touch()")
        info, bars = run_engine("other", self.doc, cli, 5)
        self.assertFalse(marker.exists())
        self.assertEqual((info["status"], bars), ("launch-error", {}))

    def test_grace_locations_survive_rejection_without_partial_credit(self):
        grace = note().replace("<note>", "<note><grace/>").replace("<duration>2</duration>", "")
        data = score(note(), grace + grace + note(), grace + note())
        cli = self.stub(f"(out/'export.musicxml').write_bytes({data!r})")
        info, bars = run_engine("audiveris", self.doc, cli, 10)
        self.assertEqual((info["status"], bars), ("unsupported-grace", {}))
        self.assertEqual(info["grace_bars"], [[1, 2], [1, 3]])

    def test_measurement_helper_rejects_raw_and_extra_arguments(self):
        import sys
        helper = [sys.executable, "-I", "-S", ROOT / "bench/measure.py"]
        marker = self.doc.with_name("started")
        program = self.doc.with_name("local program")
        program.write_text("#!/usr/bin/env python3\nfrom pathlib import Path\n"
                           "Path(__file__).with_name('started').touch()\n")
        program.chmod(0o700)
        for args in [[self.doc.parent, "1000", program],
                     ["copyist", "1000", self.doc, "extra"],
                     ["unknown", "1000", self.doc],
                     ["copyist", "0", self.doc]]:
            with self.subTest(args=args):
                result = subprocess.run([*helper, *args], cwd=self.doc.parent, capture_output=True)
                self.assertFalse(marker.exists())
                self.assertNotEqual(result.returncode, 0)

    def test_option_like_pdf_name_is_only_an_input(self):
        path = self.doc.with_name("-batch test.pdf")
        self.doc.rename(path)
        cli = self.stub(f"assert len(sys.argv) == 7\n(out/'x.xml').write_bytes({score(note())!r})")
        info, _ = run_engine("audiveris", path, cli, 5)
        self.assertEqual(info["status"], "read")

    def test_invalid_measurement_requests_fail_before_creating_output(self):
        with chdir(self.doc.parent), patch.dict(os.environ, AUDIVERIS=str(self.doc)):
            # The PDF exists but is not an executable launcher.
            for args in [("audiveris", 1, self.doc), ("copyist", 1, Path(self.doc.name)),
                         ("other", 1, self.doc), ("copyist", 0, self.doc)]:
                with self.subTest(args=args), self.assertRaises(ValueError):
                    measure(*args)
            self.assertFalse(Path("stdout").exists())

    def test_timeout_reaps_the_isolated_engine(self):
        cli = self.stub("import os\nprint(os.getpid(), os.getpgrp(), flush=True)\ntime.sleep(10)")
        with chdir(self.doc.parent), patch.dict(os.environ, AUDIVERIS=cli):
            _, info = measure("audiveris", 1, self.doc)
            self.assertEqual(info["status"], "timeout")
            pid, group = map(int, Path("stdout").read_text().split())
            self.assertEqual(group, pid)
            with self.assertRaises(ProcessLookupError):
                os.getpgid(pid)

    def test_timeout_missing_multiple_and_invalid_are_not_success(self):
        for script, status in [("time.sleep(4)", "timeout"), ("", "no-export"),
                               ("sys.exit(1)", "process-error"),
                               ("(out/'bad.mxl').write_bytes(b'bad')", "bad-score"),
                               ("(out/'a.mxl').touch(); (out/'b.mxl').touch()", "multiple-exports")]:
            with self.subTest(status=status):
                info, bars = run_engine("audiveris", self.doc, self.stub(script), 0.5)
                self.assertEqual((info["status"], bars), (status, {}))

    @unittest.skipUnless(WASM.exists(), "Build the Copyist WASM target first")
    def test_copyist_on_real_vector_and_scan_fixture(self):
        info, bars = run_engine("copyist", self.doc, None, 20)
        self.assertEqual(info["status"], "read")
        self.assertEqual(len(bars), 3)
        self.doc.write_bytes(fixture(True))
        info, bars = run_engine("copyist", self.doc, None, 20)
        self.assertEqual((info["status"], bars), ("rejected", {}))

    @unittest.skipUnless(WASM.exists(), "Build the Copyist WASM target first")
    def test_unassigned_triplet_remains_visible_when_a_rest_is_exported(self):
        self.doc.write_bytes(subprocess.check_output(["node", "--input-type=module", "-e",
            "import {studyPdf} from './tests/score-pdf.mjs';"
            "process.stdout.write(studyPdf({ensemble:{kind:'orphanDigit'}}))"], cwd=ROOT))
        info, bars = run_engine("copyist", self.doc, None, 20)
        self.assertEqual(info["status"], "partial")
        self.assertIn((2, 2), bars)
        self.assertEqual(info["unread_bars"], [
            {"bar": 2, "staff": "P.1", "page": 1, "kind": "tuplet"}])

    def test_bad_ocr_or_omitted_sheet_cannot_be_marked_read(self):
        for msg, expected in [("Tesseract couldn't load any languages!", "ocr-error"),
                              ("PartwiseBuilder | Exporting sheet(s): [#1, #3]", "partial")]:
            with self.subTest(expected=expected):
                exe = self.stub(f"print({msg!r})\n(out/'in.xml').write_bytes({score(note())!r})")
                info, _ = run_engine("audiveris", self.doc, exe, 5, pages=3)
                self.assertEqual(info["status"], expected)
                if expected == "partial":
                    self.assertEqual(info["unread_pages"], [2])

    def test_unknown_page_coverage_is_not_complete(self):
        for message, status in [("Exporting sheet(s): []", "partial"), ("", "unverified-pages"),
                                ("Exporting sheet(s): [#1, #2]", "read")]:
            with self.subTest(message=message):
                exe = self.stub(f"print({message!r})\n(out/'in.xml').write_bytes({score(note())!r})")
                info, bars = run_engine("audiveris", self.doc, exe, 5, pages=2)
                self.assertEqual(info["status"], status)
                self.assertTrue(bars)

    def test_peak_is_not_the_parent_holding_all_references(self):
        overhead = bytearray(64 * 1024 * 1024)
        result, _ = run_engine("audiveris", self.doc, self.stub("pass"), 10)
        self.assertEqual(result["status"], "no-export")
        self.assertLess(result["peak_kib"], len(overhead) // 1024)
