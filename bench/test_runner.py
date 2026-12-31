from pathlib import Path
import subprocess
import tempfile
import unittest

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
        from runner import measure
        import sys
        overhead = bytearray(64 * 1024 * 1024)
        with tempfile.TemporaryDirectory() as tmp:
            _, result = measure([sys.executable, "-I", "-S", "-c", "pass"], Path(tmp), 10)
        self.assertLess(result["peak_kib"], len(overhead) // 1024)
