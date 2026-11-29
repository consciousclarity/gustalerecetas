#!/usr/bin/env python3
"""Tests for the sameness check.

Run:  python3 tools/hermes-skills/gustale-atlas-writer/scripts/test_sameness_check.py

The check is the one that keeps pages from sounding alike, so its tests are about the SHAPE of the
comparison, not about any particular page:

  - the dish's own name is removed before the shapes are compared;
  - numbers, dates and names are removed from the frame;
  - the intro-shape check WARNS at the right threshold and does not error;
  - the frame check ERRORS at 3 dishes and does not at 2;
  - the catalogue report finds the frames that recur across dishes;
  - a frame that only one dish uses is NOT reported as sameness.
"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sameness_check import (  # noqa: E402
    FRAME_ERROR_DISHES,
    INTRO_SHAPE_WARN_RATIO,
    catalogue_report,
    check_sameness,
    frame_of,
    intro_shape,
    load_catalogue,
    split_sentences,
    strip_variables,
)


class Report:
    """A stand-in for check_atlas.py's Report, so this file does not import the whole checker."""

    def __init__(self):
        self.errors, self.warnings = [], []

    def err(self, where, msg):
        self.errors.append(f"{where}: {msg}")

    def warn(self, where, msg):
        self.warnings.append(f"{where}: {msg}")


def dish_record(slug, name, intro, extra_prose=None):
    """A minimal dish record, in the shape check_atlas.py's prose_items expects."""
    rec = {
        "kind": "dish",
        "slug": slug,
        "name": name,
        "intro": [{"key": "intro-1", "text": intro}],
        "about": [],
        "places": [],
        "history": {"chapters": [], "movements": []},
        "connections": [],
        "variants": [],
    }
    if extra_prose:
        rec["about"].append({"key": "about-1", "text": extra_prose})
    return rec


def write_catalogue(pages):
    """Write the catalogue to a temp file and return its path."""
    handle = tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False, encoding="utf-8")
    for page in pages:
        handle.write(json.dumps(page) + "\n")
    handle.close()
    return handle.name


class TestStripVariables(unittest.TestCase):
    def test_removes_numbers(self):
        self.assertNotIn("1908", strip_variables("It was sold in 1908 by a grocer."))

    def test_removes_dates(self):
        shape = strip_variables("Accounts from the 1910s describe the dish.")
        self.assertNotIn("1910", shape)

    def test_removes_proper_nouns_but_keeps_the_first_word(self):
        shape = strip_variables("The Kerala kitchen serves it daily.")
        # The first word is kept; the mid-sentence proper nouns are not.
        self.assertNotIn("Kerala", shape)
        self.assertNotIn("kerala", shape)
        self.assertTrue(shape.startswith("the"))

    def test_keeps_the_ordinary_words(self):
        shape = strip_variables("A settled dish goes deep on that form.")
        self.assertIn("settled", shape)
        self.assertIn("form", shape)

    def test_ignores_case(self):
        self.assertEqual(
            strip_variables("The bowl is served hot."),
            strip_variables("the bowl is served hot."),
        )

    def test_a_capital_letter_inside_a_word_is_not_a_roman_numeral(self):
        # REGRESSION. The roman-numeral rule used to be case-insensitive, so it matched any run of
        # i/v/x/l/c at a word boundary: "Irish" -> "rish", "combining" -> "ombining", "concentrating"
        # -> "oncentrating". That mangled every frame and made the catalogue look as if it had no
        # sameness at all -- the check could not see the thing it exists to find.
        #
        # These are all ORDINARY words that happen to begin with a letter in the roman-numeral
        # alphabet. They must survive intact. ("Irish" is not in this list: it is a proper noun,
        # and removing a proper noun is the rule's job -- just not the roman-numeral rule's.)
        for word in ("combining", "concentrating", "civil", "level", "lid", "civic", "ill"):
            shape = strip_variables(f"A {word} dish served hot.")
            self.assertIn(word, shape, f"'{word}' was mangled")

    def test_a_proper_noun_is_still_removed(self):
        # The proper-noun rule, not the roman-numeral rule, is what removes "Irish".
        shape = strip_variables("An Irish chip-shop dish served hot.")
        self.assertNotIn("irish", shape)
        self.assertIn("chip shop dish", shape)

    def test_a_real_roman_numeral_is_still_removed(self):
        shape = strip_variables("The dish is served on plate XIV at the table.")
        self.assertNotIn("xiv", shape)
        self.assertNotIn("XIV", shape)

    def test_a_roman_numeral_as_a_whole_word_is_removed(self):
        shape = strip_variables("The dish is served at table XIV in the hall.")
        self.assertIn("dish", shape)
        self.assertNotIn("xiv", shape)


class TestSplitSentences(unittest.TestCase):
    """An abbreviation's dot is not a sentence end.

    The bug this covers: "A Southwestern U.S. casserole" was split after "U.S.", leaving
    "A Southwestern U.S." as the first sentence. The frame check then discarded it as too
    short, and the page stopped being checked at all -- a silent hole in the check, not a
    visible failure.
    """

    def test_a_dotted_abbreviation_is_not_a_sentence_end(self):
        sents = split_sentences("A Southwestern U.S. casserole built like a pie.")
        self.assertEqual(len(sents), 1)
        self.assertIn("casserole", sents[0])

    def test_an_abbreviation_in_the_middle_does_not_split(self):
        sents = split_sentences("Also found in France and some U.S. restaurants.")
        self.assertEqual(len(sents), 1)

    def test_a_multi_dot_abbreviation_is_not_a_sentence_end(self):
        sents = split_sentences("The U.S.A. has fifty states.")
        self.assertEqual(len(sents), 1)

    def test_initials_are_not_sentence_ends(self):
        sents = split_sentences("He was born in J. R. R. Tolkien's house.")
        self.assertEqual(len(sents), 1)

    def test_real_sentence_ends_still_split(self):
        sents = split_sentences("It is served with rice. Then it is eaten.")
        self.assertEqual(len(sents), 2)
        self.assertEqual(sents[0], "It is served with rice.")

    def test_a_lone_capital_that_ends_the_text_is_a_sentence_end(self):
        sents = split_sentences("The first part. A")
        self.assertEqual(len(sents), 2)
        self.assertEqual(sents[1], "A")

    def test_the_first_sentence_of_a_u_s_intro_survives_the_frame_check(self):
        """The end-to-end consequence: the page's first sentence must still be checkable."""
        sents = split_sentences("A Southwestern U.S. casserole built like a pie: a dish lined with dough.")
        self.assertIsNotNone(frame_of(sents[0]))


class TestFrameOf(unittest.TestCase):
    def test_two_sentences_with_different_names_have_the_same_frame(self):
        a = frame_of("The Kerala kitchen serves it daily in the market.")
        b = frame_of("The Goan kitchen serves it daily in the market.")
        self.assertEqual(a, b)

    def test_different_sentences_have_different_frames(self):
        a = frame_of("The Kerala kitchen serves it daily in the market.")
        b = frame_of("A clay pot holds the broth at the table.")
        self.assertNotEqual(a, b)

    def test_a_short_sentence_has_no_frame(self):
        # Two words is shared by everything and tells nobody anything.
        self.assertIsNone(frame_of("It is served."))

    def test_a_frame_is_none_for_empty_text(self):
        self.assertIsNone(frame_of(""))


class TestIntroShape(unittest.TestCase):
    def test_the_dish_name_is_removed(self):
        a = intro_shape("Hamburger is a sandwich of ground meat in a bun.", "Hamburger")
        b = intro_shape("Cheeseburger is a sandwich of ground meat in a bun.", "Cheeseburger")
        self.assertEqual(a, b)

    def test_the_name_is_removed_case_insensitively(self):
        a = intro_shape("Hamburger is a sandwich of ground meat in a bun.", "hamburger")
        b = intro_shape("Hamburger is a sandwich of ground meat in a bun.", "Hamburger")
        self.assertEqual(a, b)

    def test_an_empty_intro_has_no_shape(self):
        self.assertIsNone(intro_shape("", "x"))
        self.assertIsNone(intro_shape("", None))

    def test_only_the_first_sentence_matters(self):
        shape = intro_shape(
            "The bowl is served hot in the market. A second sentence follows here.",
            "x",
        )
        self.assertNotIn("second", shape)


class TestCheckSameness(unittest.TestCase):
    def test_a_page_alike_does_not_error_when_only_two_dishes_share_a_frame(self):
        # Two published pages share the frame. The frame rule needs 3 dishes, so no error -- but
        # the INTRO rule does warn: 2 of 2 published intros have this shape, and 100% is over 2%.
        catalogue = [
            {"slug": "a", "name": "A", "intro": "The bowl is served hot in the market stall each day."},
            {"slug": "b", "name": "B", "intro": "The bowl is served hot in the market stall each day."},
        ]
        rec = dish_record(
            "c", "C", "The bowl is served hot in the market stall each day."
        )
        rep = Report()
        check_sameness(rec, catalogue, rep)
        self.assertEqual(rep.errors, [])
        self.assertEqual(len(rep.warnings), 1)
        self.assertIn("same shape", rep.warnings[0])

    def test_a_frame_shared_by_two_dishes_does_not_error(self):
        # The frame rule, on its own: two published dishes plus this one is three DISHES, but the
        # threshold is on the frame recurring across 3 OTHER dishes, so two is not enough.
        catalogue = [
            {"slug": "a", "name": "A", "intro": "The clay pot holds the broth until it reaches the table."},
            {"slug": "b", "name": "B", "intro": "The clay pot holds the broth until it reaches the table."},
        ]
        rec = dish_record(
            "c",
            "C",
            "The clay pot holds the broth until it reaches the table. "
            "A vendor carries it through the lanes from dawn.",
        )
        rep = Report()
        check_sameness(rec, catalogue, rep)
        self.assertEqual(rep.errors, [])

    def test_a_page_alike_errors_when_three_dishes_share_a_frame(self):
        catalogue = [
            {"slug": "a", "name": "A", "intro": "The bowl is served hot in the market stall each day."},
            {"slug": "b", "name": "B", "intro": "The bowl is served hot in the market stall each day."},
            {"slug": "c", "name": "C", "intro": "The bowl is served hot in the market stall each day."},
        ]
        rec = dish_record(
            "d", "D", "The bowl is served hot in the market stall each day."
        )
        rep = Report()
        check_sameness(rec, catalogue, rep)
        self.assertEqual(len(rep.errors), 1)
        self.assertIn("3 other dishes", rep.errors[0])

    def test_the_intro_shape_warns_but_never_errors(self):
        # The INTRO rule, on its own: the record's FIRST sentence has the same shape as the
        # published pages' first sentences, but the published pages' SECOND sentences (and so
        # their other frames) are all different, and the record's own second sentence is different
        # again -- so the FRAME rule does not fire.
        # The second sentences must differ in their WORDS, not just in a number: the frame strips
        # the numbers out, so "unique to page 0" and "unique to page 1" are the same frame.
        catalogue = [
            {
                "slug": f"d{i}",
                "name": f"D{i}",
                "intro": "The bowl is served hot in the market stall each day. " + second,
            }
            for i, second in enumerate(
                [
                    "Vendors carry it through the lanes from dawn.",
                    "The recipe names six spices ground fresh each morning.",
                    "A clay pot holds it until it reaches the table.",
                    "The kitchen grinds its own masala before the service.",
                ]
            )
        ]
        rec = dish_record(
            "new",
            "New",
            "The bowl is served hot in the market stall each day. "
            "Every portion is wrapped in a leaf before it is carried out.",
        )
        rep = Report()
        check_sameness(rec, catalogue, rep)
        # The first-sentence frame IS shared by 4 dishes -- that is the frame rule firing on the
        # intro. The intro-shape rule warns about the same fact from the other side. Both are
        # reported, and the frame one is an ERROR because a frame across 4 dishes is a template.
        self.assertIn("same shape", " ".join(rep.warnings))
        self.assertTrue(
            any("3-dish threshold" in e for e in rep.errors),
            "the frame rule must fire on a first sentence shared by 4 dishes",
        )

    def test_a_distinct_page_does_not_warn(self):
        catalogue = [
            {"slug": "a", "name": "A", "intro": "The bowl is served hot in the market stall each day."},
            {"slug": "b", "name": "B", "intro": "A clay pot holds the broth until it reaches the table."},
            {"slug": "c", "name": "C", "intro": "Vendors carry the tray through the lanes from dawn."},
            {"slug": "d", "name": "D", "intro": "The recipe names six spices ground fresh each morning."},
        ]
        rec = dish_record(
            "new",
            "New",
            "Layers of roasted aubergine sit over minced lamb in a flatbread.",
        )
        rep = Report()
        check_sameness(rec, catalogue, rep)
        self.assertEqual(rep.errors, [])
        self.assertEqual(rep.warnings, [])

    def test_a_family_is_not_checked_against_dish_intros(self):
        catalogue = [
            {"slug": f"d{i}", "name": f"D{i}", "intro": "The bowl is served hot in the market stall each day."}
            for i in range(4)
        ]
        rec = dish_record("new", "New", "The bowl is served hot in the market stall each day.")
        rec["kind"] = "family"
        rep = Report()
        check_sameness(rec, catalogue, rep)
        self.assertEqual(rep.errors, [])
        self.assertEqual(rep.warnings, [])

    def test_a_page_with_no_intro_warns_rather_than_failing(self):
        rep = Report()
        check_sameness(dish_record("x", "X", ""), [], rep)
        self.assertEqual(rep.errors, [])
        self.assertEqual(len(rep.warnings), 1)


class TestCatalogueReport(unittest.TestCase):
    def test_a_frame_used_by_one_dish_is_not_reported(self):
        catalogue = [
            {"slug": "a", "name": "A", "intro": "The clay pot holds the broth until it reaches the table."},
        ]
        report = catalogue_report(catalogue)
        self.assertIn("No frame occurs across 2 or more dishes", report)

    def test_a_frame_used_by_three_dishes_is_reported_with_its_dishes(self):
        catalogue = [
            {"slug": f"d{i}", "name": f"D{i}", "intro": "The bowl is served hot in the market stall each day."}
            for i in range(3)
        ]
        report = catalogue_report(catalogue)
        self.assertIn("3 dishes", report)
        self.assertIn("d0", report)
        self.assertIn("d2", report)

    def test_the_report_counts_the_pages(self):
        catalogue = [
            {"slug": f"d{i}", "name": f"D{i}", "intro": "A distinct opening sentence for this page number."}
            for i in range(7)
        ]
        report = catalogue_report(catalogue)
        self.assertIn("7 published pages", report)


class TestLoadCatalogue(unittest.TestCase):
    def test_reads_jsonl(self):
        path = write_catalogue([{"slug": "a", "name": "A", "intro": "x."}])
        pages = load_catalogue(path)
        self.assertEqual(len(pages), 1)
        self.assertEqual(pages[0]["slug"], "a")

    def test_reads_a_json_array(self):
        handle = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8")
        json.dump([{"slug": "a", "name": "A", "intro": "x."}], handle)
        handle.close()
        pages = load_catalogue(handle.name)
        self.assertEqual(len(pages), 1)

    def test_a_page_without_a_slug_is_skipped(self):
        path = write_catalogue([{"name": "A", "intro": "x."}, {"slug": "b", "intro": "y."}])
        pages = load_catalogue(path)
        self.assertEqual(len(pages), 1)
        self.assertEqual(pages[0]["slug"], "b")

    def test_the_name_defaults_to_the_slug(self):
        path = write_catalogue([{"slug": "hamburger", "intro": "x."}])
        pages = load_catalogue(path)
        self.assertEqual(pages[0]["name"], "hamburger")


class TestThresholds(unittest.TestCase):
    def test_the_thresholds_are_the_ones_the_standard_states(self):
        self.assertEqual(INTRO_SHAPE_WARN_RATIO, 0.02)
        self.assertEqual(FRAME_ERROR_DISHES, 3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
