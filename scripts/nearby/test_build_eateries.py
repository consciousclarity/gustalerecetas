#!/usr/bin/env python3
"""
Tests for the "Find it near you" data builder and the region list.

    python3 scripts/nearby/test_build_eateries.py

Needs pyosmium (`pip install osmium`). The nearby-data workflow runs this
before it downloads anything, so a broken builder fails in seconds.
"""

from __future__ import annotations

import gzip
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_eateries  # noqa: E402
import geofabrik_regions  # noqa: E402
import shard_regions  # noqa: E402

OSM_XML = """<?xml version='1.0' encoding='UTF-8'?>
<osm version="0.6" generator="test">
  <node id="1" version="1" lat="29.5600000" lon="106.5700000">
    <tag k="amenity" v="restaurant"/>
    <tag k="name" v="老码头重庆火锅"/>
    <tag k="name:en" v="Lao Ma Tou Chongqing Hot Pot"/>
    <tag k="cuisine" v="chinese;Hot_Pot"/>
    <tag k="addr:street" v="解放碑"/>
    <tag k="addr:housenumber" v="8"/>
  </node>
  <node id="2" version="1" lat="29.5610000" lon="106.5710000">
    <tag k="amenity" v="restaurant"/>
  </node>
  <node id="3" version="1" lat="29.5620000" lon="106.5720000">
    <tag k="shop" v="bakery"/>
    <tag k="name" v="Not an eating place"/>
  </node>
  <node id="10" version="1" lat="48.0000000" lon="2.0000000"/>
  <node id="11" version="1" lat="48.0000000" lon="2.0010000"/>
  <node id="12" version="1" lat="48.0010000" lon="2.0010000"/>
  <node id="13" version="1" lat="48.0010000" lon="2.0000000"/>
  <way id="100" version="1">
    <nd ref="10"/><nd ref="11"/><nd ref="12"/><nd ref="13"/><nd ref="10"/>
    <tag k="amenity" v="fast_food"/>
    <tag k="name" v="Esra Falafel"/>
    <tag k="alt_name" v="Esra;Esra Falafel"/>
    <tag k="addr:city" v="Paris"/>
  </way>
</osm>
"""


class BuildTest(unittest.TestCase):
    def build(self, *xml_docs: str) -> tuple[dict, dict]:
        tmp = tempfile.mkdtemp()
        paths = []
        for i, doc in enumerate(xml_docs):
            path = os.path.join(tmp, f"in{i}.osm")
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(doc)
            paths.append(path)
        out = os.path.join(tmp, "out")
        self.assertEqual(build_eateries.main(["--out", out, *paths]), 0)
        with open(os.path.join(out, "index.json"), encoding="utf-8") as fh:
            index = json.load(fh)
        rows = {}
        with open(os.path.join(out, "eateries.bin"), "rb") as fh:
            blob = fh.read()
        for key, (offset, length, count) in index["tiles"].items():
            tile = json.loads(gzip.decompress(blob[offset : offset + length]))
            self.assertEqual(len(tile), count, key)
            for row in tile:
                rows[(row[0], row[1])] = (key, row)
        return index, rows

    def test_keeps_named_eating_places_only(self):
        index, rows = self.build(OSM_XML)
        self.assertEqual(index["count"], 2)
        self.assertEqual(set(rows), {("n", 1), ("w", 100)})

    def test_node_row(self):
        _, rows = self.build(OSM_XML)
        key, row = rows[("n", 1)]
        self.assertEqual(key, "118:426")
        self.assertEqual(
            row,
            [
                "n",
                1,
                29.56,
                106.57,
                "restaurant",
                "老码头重庆火锅",
                ["Lao Ma Tou Chongqing Hot Pot"],
                ["chinese", "hot_pot"],
                "解放碑 8",
            ],
        )

    def test_way_is_placed_at_the_average_of_its_nodes(self):
        _, rows = self.build(OSM_XML)
        _, row = rows[("w", 100)]
        self.assertAlmostEqual(row[2], 48.0005, places=5)
        self.assertAlmostEqual(row[3], 2.0005, places=5)
        # The other names drop the repeat of the main name.
        self.assertEqual(row[6], ["Esra"])
        self.assertEqual(row[8], "Paris")

    def test_overlapping_regions_keep_a_place_once(self):
        index, _ = self.build(OSM_XML, OSM_XML)
        self.assertEqual(index["count"], 2)

    def test_index_carries_the_attribution(self):
        index, _ = self.build(OSM_XML)
        self.assertIn("OpenStreetMap", index["attribution"])
        self.assertEqual(index["format"], 1)


class RegionsTest(unittest.TestCase):
    def feature(self, rid, parent=None, pbf=True):
        props = {"id": rid, "urls": {"pbf": f"https://x/{rid}.osm.pbf"} if pbf else {}}
        if parent:
            props["parent"] = parent
        return {"properties": props}

    def test_splits_large_continents_and_skips_groupings(self):
        index = {
            "features": [
                self.feature(r)
                for r in geofabrik_regions.ROOTS
            ]
            + [
                self.feature("germany", "europe"),
                self.feature("dach", "europe"),
                self.feature("japan", "asia"),
                self.feature("us", "north-america"),
                self.feature("us-west", "north-america"),
                self.feature("canada", "north-america"),
                self.feature("california", "us"),
                self.feature("sea", "asia"),
                self.feature("great-britain", "europe"),
                self.feature("united-kingdom", "europe"),
            ]
        }
        ids = [rid for rid, _ in geofabrik_regions.regions(index)]
        self.assertIn("germany", ids)
        self.assertIn("california", ids)
        self.assertIn("africa", ids)
        self.assertIn("united-kingdom", ids)
        for gone in (
            "europe", "asia", "north-america", "us", "dach", "us-west",
            "sea", "great-britain",
        ):
            self.assertNotIn(gone, ids)


class ShardTest(unittest.TestCase):
    def test_balances_by_size_and_keeps_every_region(self):
        lines = [
            "africa https://x/africa.osm.pbf 8000",
            "france https://x/france.osm.pbf 5000",
            "japan https://x/japan.osm.pbf 2600",
            "india https://x/india.osm.pbf 1700",
            "monaco https://x/monaco.osm.pbf 1",
        ]
        shards = shard_regions.shard(lines, 2)
        self.assertEqual(len(shards), 2)
        regions = [r.split()[0] for s in shards for r in s["regions"].splitlines()]
        self.assertEqual(sorted(regions), ["africa", "france", "india", "japan", "monaco"])
        # Africa alone (8000) vs. the rest (9301): no shard holds both big ones.
        self.assertEqual(shards[0]["regions"].splitlines()[0].split()[0], "africa")
        self.assertEqual(sorted(s["bytes"] for s in shards), [8001, 9300])

    def test_never_more_shards_than_regions(self):
        shards = shard_regions.shard(["monaco https://x/m.osm.pbf 1"], 10)
        self.assertEqual(len(shards), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
