import io
import unittest
import zipfile

from scores import compare, read_score, InvalidScore


def score(*measures, divisions=2, software=""):
    bars = "".join(f'<measure number="{i}">{bar}</measure>' for i, bar in enumerate(measures, 1))
    attrs = f"<attributes><divisions>{divisions}</divisions></attributes>"
    bars = bars.replace('number="1">', 'number="1">' + attrs, 1)
    return (f'<score-partwise><identification><encoding><software>{software}</software>'
            f'</encoding></identification><part id="P1">{bars}</part></score-partwise>').encode()


def note(step="C", duration=2, voice=1, stack=False):
    sound = f"<pitch><step>{step}</step><octave>4</octave></pitch>" if step else "<rest/>"
    return (f"<note>{'<chord/>' if stack else ''}{sound}<duration>{duration}</duration>"
            f"<voice>{voice}</voice></note>")


def harmony(kind="minor", offset=0):
    return (f"<harmony><root><root-step>A</root-step></root><kind>{kind}</kind>"
            f"<offset>{offset}</offset></harmony>")


class Scores(unittest.TestCase):
    def test_cue_is_timed_but_not_interchangeable_with_a_sounding_note(self):
        cue = note().replace("<note>", "<note><cue/>")
        source = read_score(score(cue + note("E")), reference=True)
        same = compare(source, source)
        self.assertEqual(same["counts"]["cue"], [1, 1, 1])
        self.assertEqual(same["bar_differences"], [])
        result = compare(source, read_score(score(note() + note("E"))))
        self.assertEqual(result["wrong_bars"], [[1, 1]])
        self.assertEqual(result["counts"]["onset"], [2, 2, 2])
        self.assertEqual(result["bar_differences"][0]["missing"]["1"]["cue"], 1)
        self.assertNotIn("pitch", result["bar_differences"][0]["missing"]["1"])

    def test_locate_omitted_staff_voice_rest_and_duration_without_score_text(self):
        staff_two = note("").replace("</note>", "<staff>2</staff></note>")
        ref = read_score(score(note() + staff_two, note("D")))
        ref[2, 1] = ref[1, 2]
        got = read_score(score(note(duration=1)))
        result = compare(ref, got)
        change, absent, part = result["bar_differences"]
        self.assertEqual([change["part"], change["measure"]], [1, 1])
        self.assertEqual(change["missing"]["2"], {"rest": 1})
        self.assertEqual(change["extra"]["1"]["duration"], 1)
        self.assertEqual(change["missing"]["1"]["duration"], 1)
        self.assertEqual(absent["structure"], "missing-measure")
        self.assertEqual(part["structure"], "missing-part")
        self.assertEqual(part["missing"]["1"]["voice"], 1)
        self.assertEqual(part["extra"], {})
        reverse = compare(got, ref)["bar_differences"]
        self.assertEqual(reverse[1]["structure"], "extra-measure")
        self.assertEqual(reverse[2]["structure"], "extra-part")
        self.assertNotIn("octave", str(result))

    def test_rhythm_chord_stack_and_voices(self):
        ref = score(note() + note("G", stack=True) + note("") +
                    "<backup><duration>4</duration></backup>" + note("A", 4, 2))
        got = score(note("A", 8, 2) + "<backup><duration>8</duration></backup>" +
                    note("G", 4) + note("C", 4, stack=True) + note("", 4), divisions=4)
        result = compare(read_score(ref), read_score(got))
        self.assertEqual(result["wrong_bars"], [])
        self.assertEqual(result["counts"]["note"], [3, 3, 3])
        self.assertEqual(result["counts"]["rest"], [1, 1, 1])

    def test_pitch_duration_onset_and_missing_voice_are_distinct(self):
        ref = score(note() + note("A", stack=True), note("D"), note("C"), note("D"))
        got = score(note(), note("F"), note("C", 1), "<forward><duration>1</duration></forward>"+note("D"))
        result = compare(read_score(ref), read_score(got))
        counts = result["counts"]
        self.assertEqual(counts["pitch"], [5, 4, 3])
        self.assertEqual(counts["onset"], [5, 4, 3])
        self.assertEqual(counts["duration"], [5, 4, 3])
        self.assertEqual(counts["note"], [5, 4, 1])
        self.assertEqual(counts["simultaneous"], [2, 0, 0])
        self.assertEqual(result["wrong_bars"], [[1, 1], [1, 2], [1, 3], [1, 4]])

    def test_repeated_symbols_offset_and_no_chord(self):
        ref = score(harmony() + note() + harmony() + note() + harmony("none"))
        got = score(note() + harmony(offset=-2) + harmony(offset=-2) + note() + harmony("none"))
        counts = compare(read_score(ref), read_score(got))["counts"]
        self.assertEqual(counts["symbol"], [2, 2, 2])
        self.assertEqual(counts["harmony"], [2, 2, 1])
        self.assertEqual(counts["no_chord"], [1, 1, 1])
        self.assertEqual(counts["note"], [2, 2, 2])

    def test_missing_measure_and_spurious_chords(self):
        result = compare(read_score(score(note(), note(""))), read_score(score(harmony() + note())))
        self.assertEqual(result["counts"]["measure"], [2, 1, 1])
        self.assertEqual(result["counts"]["harmony"], [0, 1, 0])
        self.assertEqual(result["wrong_bars"], [[1, 1], [1, 2]])
        self.assertEqual(result["counts"]["rest"], [1, 0, 0])

    def test_mxl_uses_declared_score_no_extraction(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("META-INF/container.xml", '<container xmlns="urn:example"><rootfiles>'
                       '<rootfile full-path="p/score.xml"/></rootfiles></container>')
            z.writestr("junk.xml", "<junk/>")
            z.writestr("p/score.xml", score(note()))
        self.assertEqual(read_score(buf.getvalue()), read_score(score(note())))

    def test_ineligible_musicxml(self):
        for data in [b"", b"PK\x03\x04", score(""), score(note(), divisions=0), score(note("Q")),
                     score(note(duration=0)), score(note(stack=True)), score(harmony(offset=-1) + note()),
                     score("<backup><duration>2</duration></backup>" + note()),
                     b'<!DOCTYPE test [<!ENTITY a "1">]>' + score(note()),
                     score('<note><grace/></note>' + note()), score('<note><rest/></note>')]:
            with self.subTest(data=data[:35]), self.assertRaises(InvalidScore):
                read_score(data)

    def test_engine_outputs_are_not_references(self):
        for app in ["Audiveris 5.11.0", "fermata-cli transcribe", "ProxyMusic 4.0", "Copyist"]:
            with self.subTest(app=app), self.assertRaisesRegex(InvalidScore, "engine"):
                read_score(score(note(), software=app), reference=True)
            read_score(score(note(), software=app))

    def test_empty_tail_or_tie_change_is_not_an_exact_bar(self):
        tied = note().replace("</note>", '<tie type="start"/></note>')
        ref = read_score(score(tied, note() + "<forward><duration>2</duration></forward>"))
        candidate = read_score(score(note(), note()))
        self.assertEqual(compare(ref, candidate)["wrong_bars"], [[1, 1], [1, 2]])

    def test_off_bar_harmony_and_unreadable_kind_fail_closed(self):
        for bar in [harmony(offset=11)+note(), harmony("unrecognized")+note()]:
            with self.assertRaises(InvalidScore):
                read_score(score(bar))

    def test_invisible_events_advance_time_but_are_not_printed(self):
        hidden = (harmony() + note("") + note("D")).replace("<note>", '<note print-object="no">')
        hidden = hidden.replace("<harmony>", '<harmony print-object="no">')
        expected = read_score(score("<forward><duration>4</duration></forward>" + note()))
        self.assertEqual(read_score(score(hidden+note())), expected)

    def test_voice_grouping_matters_but_numbering_does_not(self):
        reset = "<backup><duration>4</duration></backup>"
        ref = read_score(score(note() + note("D") + reset + note("E", voice=2) + note("F", voice=2)))
        renamed = read_score(score(note() + note("D") + reset + note("E", voice=3) + note("F", voice=3)))
        merged = read_score(score(note() + note("E", stack=True) + note("D") +
                                  "<backup><duration>2</duration></backup>" + note("F", voice=2)))
        self.assertEqual(ref, renamed)
        self.assertEqual(compare(ref, merged)["wrong_bars"], [[1, 1]])
        self.assertEqual(compare(ref, merged)["counts"]["line"], [2, 2, 0])

    def test_mxl_only_accepts_standard_compression(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_LZMA) as z:
            z.writestr("META-INF/container.xml", '<container><rootfiles>'
                       '<rootfile full-path="score.xml"/></rootfiles></container>')
            z.writestr("score.xml", score(note()))
        with self.assertRaises(InvalidScore):
            read_score(buf.getvalue())
