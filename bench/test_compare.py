import tempfile
import unittest
from pathlib import Path

from benchmark import checked_path, prepare, run_pair, summarize
from scores import InvalidScore
from test_runner import fixture
from test_scores import score, note, harmony


class Benchmark(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.row = dict(id="A", source="input", permission="study", reference="ref.xml",
                        reference_source="author", pdf="input.pdf", group="solo",
                        kind="real", independent=True)
        self.pdf = fixture()
        (self.root / "input.pdf").write_bytes(self.pdf)
        (self.root / "ref.xml").write_bytes(score(note()))

    def test_admission(self):
        for update in [{"independent": False}, {"independent": "true"}, {"permission": " "},
                       {"source": ""}, {"reference_source": ""}, {"kind": "synthetic"},
                       {"pdf": "../file.pdf"}, {"id": "a/b"}]:
            with self.subTest(update=update), self.assertRaises(InvalidScore):
                prepare(self.root, [{**self.row, **update}])
        for update in [{}, {"id": "B", "source": "copy"}]:
            with self.assertRaises(InvalidScore):
                prepare(self.root, [self.row, {**self.row, **update}])
        alias = self.root / "outside"
        alias.symlink_to(self.root.parent)
        with self.assertRaises(InvalidScore):
            checked_path(self.root, "outside/other.xml")

    def test_scan_is_not_a_second_work(self):
        (self.root / "scan.pdf").write_bytes(fixture(True))
        jobs = prepare(self.root, [{**self.row, "scan": "scan.pdf"}])
        self.assertEqual([x["variant"] for x in jobs], ["digital", "scan"])
        self.assertEqual(jobs[0]["id"], jobs[1]["id"])

    def test_unchanged_snapshot_and_missing_denominator(self):
        job, = prepare(self.root, [self.row])
        calls = []
        def fake(engine, pdf, cli, timeout, pages):
            calls.append((engine, pdf.read_bytes(), pages))
            if engine == "audiveris":
                return {"status": "rejected"}, {}
            from scores import read_score
            return {"status": "read"}, read_score(score(harmony()+note()))
        result = run_pair(job, "test", 100, run=fake)
        self.assertEqual(calls, [(e, self.pdf, 1) for e in ("copyist", "audiveris")])
        totals = summarize([result])
        self.assertEqual(totals["works"], 1)
        self.assertFalse(totals["complete"])
        self.assertEqual(totals["digital"]["audiveris"]["counts"]["note"], [1, 0, 0])
        self.assertEqual(totals["digital"]["audiveris"]["failed_pages"], 1)
        self.assertEqual(totals["digital"]["copyist"]["spurious_symbols"], 1)
        self.assertEqual(totals["digital"]["copyist"]["exact"], 0)

    def test_variant_selection_is_strict_and_respects_pairing(self):
        from benchmark import select_jobs
        job, = prepare(self.root, [self.row])
        with self.assertRaises(InvalidScore):
            select_jobs([job], "scan")
        with self.assertRaises(InvalidScore):
            select_jobs([job, {**job, "id": "B"}, {**job, "variant": "scan"}], "scan")
        scan = {**job, "variant": "scan"}
        self.assertEqual(select_jobs([job, scan], "scan"), [scan])

    def test_undercount_cannot_be_complete_or_exact(self):
        job, = prepare(self.root, [self.row])
        from scores import read_score
        def omit(*args, **kwargs):
            return {"status": "read", "ms": 45, "peak_kib": 70}, read_score(score(note("")))
        pair = run_pair(job, "test", 100, run=omit)
        totals = summarize([{**pair, "id": str(i)} for i in range(30)])
        self.assertFalse(totals["complete"])
        self.assertEqual(totals["digital"]["copyist"]["exact"], 0)
        self.assertEqual(totals["digital"]["copyist"]["performance"]["max_peak_kib"], 70)
        self.assertEqual(totals["digital"]["copyist"]["performance"]["median_ms"], 45)

    def test_snapshots_cannot_change_after_admission(self):
        job, = prepare(self.root, [self.row])
        job["_file"].write_bytes(self.pdf + b" ")
        with self.assertRaisesRegex(InvalidScore, "changed-pdf"):
            run_pair(job, "test", 10)

    def test_mixed_or_duplicated_groups_cannot_inflate_harmony_accuracy(self):
        job, = prepare(self.root, [self.row])
        from scores import read_score
        def add_chord(*args, **kwargs):
            return {"status": "read"}, read_score(score(note()+harmony()))
        empty = run_pair(job, "test", 100, run=add_chord)
        written = run_pair({**job, "id": "B", "_bars": read_score(score(harmony()+note()))},
                           "test", 100, run=add_chord)
        totals = summarize([empty, written])
        group = totals["digital"]["copyist"]
        self.assertEqual(group["chord_documents"], 1)
        self.assertEqual(group["spurious_symbols"], 1)
        self.assertEqual(group["written_only"]["harmony"], [1, 1, 0])
        self.assertEqual(group["written_only"]["symbol"], [1, 1, 1])

    def test_missing_and_partial_are_distinct(self):
        job, = prepare(self.root, [self.row])
        def incomplete(*args, **kwargs):
            return {"status": "partial", "unread_pages": [1]}, job["_bars"]
        result = run_pair(job, "test", 10, run=incomplete)
        summary = summarize([result])
        self.assertEqual(summary["digital"]["audiveris"]["exact"], 0)
        self.assertEqual(summary["digital"]["audiveris"]["flagged_pages"], 1)
        self.assertEqual(summary["digital"]["audiveris"]["failed_pages"], 0)

    def test_unusable_real_files_are_not_exact_or_missing_from_totals(self):
        job, = prepare(self.root, [self.row])
        def failed(*args, **kwargs):
            return {"status": "timeout", "ms": 1200}, {}
        result = run_pair(job, "test", 10, run=failed)
        summary = summarize([result])
        self.assertEqual(summary["digital"]["copyist"]["status"], {"timeout": 1})
        self.assertEqual(summary["digital"]["copyist"]["counts"]["measure"], [1, 0, 0])
        self.assertEqual(summary["digital"]["copyist"]["performance"]["median_ms"], 1200)

    def test_manifest_in_repo_parent_cannot_point_to_repo(self):
        from runner import ROOT
        with self.assertRaises(InvalidScore):
            checked_path(ROOT.parent, ROOT.name + "/README.md")

    def test_moved_note_does_not_make_a_complete_run(self):
        from scores import read_score
        job, = prepare(self.root, [self.row])
        job["_bars"] = read_score(score(note() + note(), note("")))
        def move(*args, **kwargs):
            return {"status": "read"}, read_score(score(note(), note("") + note()))
        pair = run_pair(job, "test", 10, run=move)
        self.assertFalse(summarize([{**pair, "id": str(i)} for i in range(30)])["complete"])
