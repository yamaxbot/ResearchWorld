import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from researchworld.config import DIRECTIONS, year_quotas
from researchworld.metrics import compute_metrics, classify_topics
from researchworld.store import Store


class CoreTests(unittest.TestCase):
    def test_exactly_twenty_equal_stratified_quotas(self):
        self.assertEqual(len(DIRECTIONS), 20)
        self.assertEqual(len({d["id"] for d in DIRECTIONS}), 20)
        self.assertEqual(sum(year_quotas(2000, 2026).values()), 2000)
        self.assertEqual(year_quotas(2000, 2026), dict.fromkeys(range(2022, 2027), 400))
        self.assertEqual(sum(year_quotas(2003, 2026).values()), 2003)

    def test_incomplete_year_cannot_create_decline(self):
        counts = {2022: 100, 2023: 120, 2024: 160, 2025: 220, 2026: 1}
        a = compute_metrics(counts, 2026)
        counts[2026] = 100000
        b = compute_metrics(counts, 2026)
        self.assertEqual(a["growth"], b["growth"])
        self.assertEqual(a["potential"], b["potential"])
        self.assertGreater(a["growth"], 0)
        self.assertEqual(a["lastCompleteYear"], 2025)

    def test_small_growing_topic_and_large_declining_topic(self):
        growth = compute_metrics({2021: 5, 2022: 8, 2023: 15, 2024: 35, 2025: 80}, 2026)
        decline = compute_metrics({2021: 800, 2022: 700, 2023: 600, 2024: 500, 2025: 400}, 2026)
        self.assertGreater(growth["potential"], decline["potential"])
        self.assertGreater(growth["support"], 0)
        self.assertFalse(compute_metrics({}, 2026)["eligible"])

    def test_weak_signal_requires_small_volume_growth_and_positive_acceleration(self):
        rows = [
            dict(
                analytics=dict(
                    recentVolume=volume, growth=growth, acceleration=accel, eligible=True, potential=40
                )
            )
            for volume, growth, accel in [(300, 0.8, 0.2), (900, 0.8, 0.2), (300, 0.1, 0.2), (300, 0.8, -0.1)]
        ]
        classify_topics(rows, dict(maxVolume=2000, popularCut=1000))
        self.assertEqual([r["analytics"]["weak"] for r in rows], [True, False, False, False])

    def test_work_deduplicated_but_direction_membership_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp))
            work = {"id": "https://openalex.org/W1", "title": "Test", "publication_year": 2025}
            store.save_works("robotics", [work, work])
            store.save_works("energy", [work])
            self.assertEqual(store.connection.execute("select count(*) from works").fetchone()[0], 1)
            self.assertEqual(len(store.works("robotics")), 1)
            self.assertEqual(len(store.works("energy")), 1)
            store.close()

    def test_release_pointer_keeps_previous_release_on_partial_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp))
            store.publish({"releaseId": "one", "directions": []}, {"a/popular": {"technologies": []}})
            previous = store.latest()
            with self.assertRaises((TypeError, ValueError)):
                store.publish({"releaseId": "two"}, {"a/popular": {"bad": object()}})
            self.assertEqual(store.latest(), previous)
            store.close()

    def test_collection_without_complete_analysis_cannot_be_published(self):
        from researchworld.pipeline import publish

        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp))
            try:
                store.put(
                    "coverage",
                    {
                        d["id"]: {
                            str(y): dict(target=400, actual=400, complete=True) for y in range(2022, 2027)
                        }
                        for d in DIRECTIONS
                    },
                )
                with self.assertRaises(RuntimeError):
                    publish(store)
                self.assertIsNone(store.latest())
            finally:
                store.close()

    def test_optional_qwen_failure_still_publishes_valid_analysis(self):
        from researchworld.pipeline import run

        with tempfile.TemporaryDirectory() as tmp:
            with patch("researchworld.pipeline.OpenAlex"), patch("researchworld.pipeline.collect"), patch(
                "researchworld.pipeline.build"
            ), patch(
                "researchworld.narratives.generate_narratives", side_effect=RuntimeError("Qwen unavailable")
            ), patch(
                "researchworld.pipeline.publish", return_value={"releaseId": "ok"}
            ) as publish:
                self.assertEqual(run(data=Path(tmp), texts=True, embeddings=False)["releaseId"], "ok")
                publish.assert_called_once()

    def test_mixed_analysis_generations_preserve_previous_release(self):
        import hashlib
        from researchworld.pipeline import publish
        from researchworld.metrics import VERSION

        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp))
            try:
                coverage = {
                    d["id"]: {str(y): dict(target=400, actual=400, complete=True) for y in range(2022, 2027)}
                    for d in DIRECTIONS
                }
                digest = hashlib.sha256(json.dumps(coverage, sort_keys=True).encode()).hexdigest()
                values = {
                    "coverage": coverage,
                    "collection": dict(id="c", coverageHash=digest),
                    "referenceYear": 2026,
                    "analysisState": dict(
                        status="complete",
                        generation="g",
                        collectionId="c",
                        coverageHash=digest,
                        metricVersion=VERSION,
                    ),
                }
                for d in DIRECTIONS:
                    values["topics:" + d["id"]] = []
                    values["reference:" + d["id"]] = dict(maxVolume=100, popularCut=100)
                    values["topicsGeneration:" + d["id"]] = "g"
                store.put_many(values)
                publish(store)
                previous = store.latest()
                store.put("topicsGeneration:robotics", "unfinished-next-build")
                with self.assertRaises(RuntimeError):
                    publish(store)
                self.assertEqual(store.latest(), previous)
            finally:
                store.close()

    def test_rolling_windows_are_disjoint_complete_and_end_yesterday(self):
        from datetime import date
        from researchworld.metrics import rolling_windows, compute_rolling_metrics

        windows = rolling_windows(date(2026, 12, 25))
        self.assertEqual(windows[0]["to"], "2026-12-24")
        self.assertEqual(windows[0]["from"], "2025-12-25")
        self.assertEqual(windows[1]["to"], "2025-12-24")
        result = compute_rolling_metrics([dict(w, count=c) for w, c in zip(windows, [100, 60, 30, 20])], 2026)
        self.assertEqual(result["recentVolume"], 160)
        self.assertEqual(result["previousVolume"], 50)
        self.assertEqual(result["windowEnd"], "2026-12-24")

    def test_exhausted_current_year_is_balanced_without_blocking_release(self):
        from researchworld.pipeline import collect

        def fake_collect(api, direction, year, quota, refresh):
            n = 1 if year == 2026 and direction["id"] == "robotics" else quota
            return [
                {"id": f"W{direction['id']}{year}{i}", "title": "Sample", "publication_year": year}
                for i in range(n)
            ]

        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp))
            try:
                with patch("researchworld.pipeline.collect_year", side_effect=fake_collect):
                    from types import SimpleNamespace

                    coverage = collect(store, SimpleNamespace(spent=0), 10, 2026, "test")
                self.assertEqual({rows["2026"]["actual"] for rows in coverage.values()}, {1})
                self.assertTrue(all(rows["2026"]["complete"] for rows in coverage.values()))
            finally:
                store.close()


if __name__ == "__main__":
    unittest.main()
