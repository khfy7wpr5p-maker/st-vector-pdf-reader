"""Offline comparison of written score-partwise events. No playback or alignment guesses."""
from collections import Counter
from fractions import Fraction
from io import BytesIO
from pathlib import PurePosixPath
import re
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile, ZIP_STORED, ZIP_DEFLATED
from zlib import error as ZlibError

LIMIT = 24 * 1024 * 1024
KINDS = set("""major minor augmented diminished dominant major-seventh minor-seventh
    diminished-seventh augmented-seventh half-diminished major-minor major-sixth minor-sixth
    dominant-ninth major-ninth minor-ninth dominant-11th major-11th minor-11th dominant-13th
    major-13th minor-13th suspended-second suspended-fourth Neapolitan Italian French German
    pedal power Tristan other none""".split())
METRICS = ("measure", "span", "tie", "voice", "line", "pitch", "onset", "duration", "note", "simultaneous",
           "rest", "cue", "symbol", "harmony", "no_chord")


class InvalidScore(ValueError):
    pass


class UnsupportedGrace(InvalidScore):
    def __init__(self, bars):
        super().__init__("unsupported-grace")
        self.bars = bars


def require(ok, reason):
    if not ok:
        raise InvalidScore(reason)


def xml(data):
    require(len(data) <= LIMIT and b"\x00" not in data and b"<!ENTITY" not in data, "unsafe-xml")
    root = ET.fromstring(data.decode("utf-8-sig"))
    for el in root.iter():
        el.tag = el.tag.rsplit("}", 1)[-1]
    return root


def score_root(data):
    require(len(data) <= LIMIT, "oversize")
    if not data.startswith(b"PK"):
        return xml(data)
    with ZipFile(BytesIO(data)) as z:
        def member(name):
            entries = [f for f in z.infolist() if f.filename == name]
            require(len(entries) == 1 and entries[0].file_size <= LIMIT, "bad-archive")
            require(entries[0].compress_type in (ZIP_STORED, ZIP_DEFLATED), "unsupported-compression")
            return xml(z.read(entries[0]))

        roots = member("META-INF/container.xml").findall("./rootfiles/rootfile")
        require(roots, "no-rootfile")
        name = roots[0].get("full-path", "")
        require(name and not name.startswith("/") and ".." not in PurePosixPath(name).parts,
                "bad-rootfile")
        return member(name)


def number(el, tag, default=""):
    value = el.findtext(tag, default).strip()
    require(re.fullmatch(r"[+-]?\d{1,9}(?:\.\d{1,6})?", value), "invalid-number")
    return Fraction(value)


def pitch(el, prefix=""):
    step = el.findtext(prefix + "step", "").strip()
    require(step in tuple("ABCDEFG"), "invalid-pitch")
    return step, number(el, prefix + "alter", "0")


def symbol(el):
    kind = el.findtext("kind", "").strip()
    require(kind in KINDS and len(el.findall("kind")) == 1, "unknown-harmony")
    if kind == "none":
        return None
    require(kind != "other" or el.findall("degree"), "unknown-harmony")
    root, bass = el.find("root"), el.find("bass")
    require(root is not None, "unknown-root")
    degrees = tuple(sorted((d.findtext("degree-type"), number(d, "degree-value"),
                            number(d, "degree-alter")) for d in el.findall("degree")))
    return (pitch(root, "root-"), kind, pitch(bass, "bass-") if bass is not None else None,
            number(el, "inversion", "0"), degrees)


def part_events(part):
    divisions = None
    bars = []
    for bar in part.findall("measure"):
        cursor = span = latest_symbol = Fraction(0)
        anchor = None
        notes, events, voices = [], Counter(), {}
        for item in bar:
            tag = item.tag
            if tag == "attributes" and item.find("divisions") is not None:
                divisions = number(item, "divisions")
                require(divisions > 0, "bad-divisions")
            if tag not in ("note", "backup", "forward", "harmony"):
                continue
            require(divisions is not None, "missing-divisions")
            staff = number(item, "staff", "1")
            require(staff.denominator == 1 and staff > 0, "bad-staff")
            if tag == "harmony":
                if item.get("print-object") == "no":
                    continue
                onset = cursor + number(item, "offset", "0") / divisions
                require(onset >= 0, "negative-offset")
                latest_symbol = max(latest_symbol, onset)
                name = symbol(item)
                if name is None:
                    events["no_chord", staff, onset] += 1
                else:
                    events["symbol", staff, name] += 1
                    events["harmony", staff, onset, name] += 1
                continue
            duration = number(item, "duration") / divisions
            require(duration > 0, "bad-duration")
            if tag in ("backup", "forward"):
                anchor = None
                cursor += duration if tag == "forward" else -duration
                span = max(span, cursor)
                require(cursor >= 0, "negative-onset")
                continue

            voice = item.findtext("voice", "1").strip()
            rest = item.find("rest") is not None
            sound = item.find("pitch")
            require(rest != (sound is not None), "unknown-note")
            if item.find("chord") is not None:
                require(not rest and anchor and anchor[1] == voice and duration <= anchor[2],
                        "orphan-chord")
                onset = anchor[0]
            else:
                onset = cursor
                anchor = None if rest else (cursor, voice, duration)
                cursor += duration
                span = max(span, cursor)
            # Invisible spacers consume time but do not print a note or rest.
            if item.get("print-object") == "no":
                continue
            if rest:
                events["rest", staff, onset, duration] += 1
                continue
            octave = number(sound, "octave")
            require(octave.denominator == 1 and 0 <= octave <= 9, "bad-octave")
            key = (*pitch(sound), octave)
            for tie in item.findall("tie"):
                require(tie.get("type") in ("start", "stop"), "bad-tie")
                events["tie", staff, onset, key, tie.get("type")] += 1
            cue = item.find("cue") is not None
            if cue:
                events["cue", staff, onset, key, duration] += 1
            voices.setdefault((staff, voice), Counter())[onset, key, duration, cue] += 1
            notes.append((staff, onset, key, duration))
            for label, value in (("pitch", key), ("onset", onset), ("duration", duration)):
                events[label, staff, value] += 1
            events["note", staff, onset, key, duration] += 1

        # Different exporters assign different voice IDs. Preserve voice count, not arbitrary IDs.
        for (staff, _), line in voices.items():
            events["voice", staff] += 1
            events["line", staff, frozenset(line.items())] += 1
        at = Counter((s, t) for s, t, _, _ in notes)
        for event in notes:
            if at[event[:2]] > 1:
                events[("simultaneous", *event)] += 1
        require(notes or any(k[0] == "rest" for k in events), "empty-measure")
        require(latest_symbol <= span, "off-bar-harmony")
        events["span", span] += 1
        events["measure",] += 1
        bars.append(events)
    require(bars, "empty-part")
    return bars


def read_score(data, *, reference=False):
    try:
        root = score_root(data)
        require(root.tag == "score-partwise", "not-partwise")
        if reference:
            for app in root.iter("software"):
                require(not re.search(r"audiveris|proxymusic|fermata[ -]cli|copyist", app.text or "", re.I),
                        "engine-reference")
        parts = root.findall("part")
        graces = [[p, b] for p, part in enumerate(parts, 1)
                  for b, bar in enumerate(part.findall("measure"), 1)
                  if bar.find("note/grace") is not None]
        if graces:
            raise UnsupportedGrace(graces)
        bars = {(p, b): events for p, part in enumerate(parts, 1)
                for b, events in enumerate(part_events(part), 1)}
        require(bars, "missing-parts")
        if reference:
            require(any(k[0] == "note" for bar in bars.values() for k in bar), "no-notes")
        return bars
    except InvalidScore:
        raise
    except (ValueError, TypeError, RuntimeError, BadZipFile, ZlibError, ET.ParseError, EOFError) as exc:
        raise InvalidScore("bad-score") from exc


def differences(events):
    """Keep counts by staff and class, never pitches, lyrics or original labels."""
    by_staff = {}
    for event, count in events.items():
        kind = event[0]
        staff = "bar" if kind in ("span", "measure") else str(event[1])
        by_staff.setdefault(staff, Counter())[kind] += count
    return by_staff


def compare(reference, candidate):
    """Count expected, emitted and matched occurrences in the same part and measure."""
    counts = {metric: [0, 0, 0] for metric in METRICS}
    changes = []
    expected_parts = {p for p, _ in reference}
    actual_parts = {p for p, _ in candidate}
    for key in sorted(reference.keys() | candidate.keys()):
        expected = reference.get(key, Counter())
        actual = candidate.get(key, Counter())
        if expected != actual:
            part, measure = key
            change = {"part": part, "measure": measure,
                      "missing": differences(expected - actual), "extra": differences(actual - expected)}
            if key not in candidate:
                change["structure"] = "missing-measure" if part in actual_parts else "missing-part"
            elif key not in reference:
                change["structure"] = "extra-measure" if part in expected_parts else "extra-part"
            changes.append(change)
        for column, bag in enumerate((expected, actual, expected & actual)):
            for event, n in bag.items():
                counts[event[0]][column] += n
    return {"counts": counts, "wrong_bars": [[d["part"], d["measure"]] for d in changes],
            "bar_differences": changes}
