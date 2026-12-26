import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from researchworld.narratives import parse_narratives
from researchworld.search import build_release_index, search
from researchworld.server import release_folder, safe_static_path


class SearchAndServerTests(unittest.TestCase):
    def test_secret_and_encoded_traversal_not_static(self):
        for path in [
            "/.env",
            "/.git/config",
            "/data/latest.json",
            "/game/web/../../.env",
            "/game/web/%2e%2e/%2e%2e/.env",
            "/game/web/%252e%252e/.env",
            "/signal-search/researchworld/config.py",
        ]:
            self.assertIsNone(safe_static_path(path))
        self.assertIsNotNone(safe_static_path("/game/web/index.html"))

    def test_release_prefers_local_and_falls_back_to_bundled_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = root / "data"
            bundled = root / "sample-data"
            bundled_release = bundled / "releases" / "rw-bundled"
            local_release = data / "releases" / "rw-local"
            for base, folder in [(bundled, bundled_release), (data, local_release)]:
                folder.mkdir(parents=True)
                (folder / "manifest.json").write_text("{}", encoding="utf-8")
                (base / "latest.json").write_text(
                    json.dumps({"releaseId": folder.name}), encoding="utf-8"
                )
            with patch("researchworld.server.DATA", data), patch("researchworld.server.ROOT", root):
                self.assertEqual(release_folder(), local_release)
                self.assertEqual(release_folder("rw-bundled"), bundled_release)
                self.assertIsNone(release_folder("rw-unknown"))
                (local_release / "manifest.json").unlink()
                self.assertEqual(release_folder(), bundled_release)

    def test_local_fts_handles_russian_and_punctuation(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            records = [
                dict(
                    id="T1",
                    directionId="robotics",
                    mode="popular",
                    name="Роботы и манипуляторы",
                    originalName="Robotic manipulation",
                    description="Автономные роботы.",
                    score=75,
                )
            ]
            (path / "search.json").write_text(json.dumps(records), encoding="utf-8")
            build_release_index(path, records, path / "missing.npz")
            self.assertEqual(search(path, "робот", semantic=False)[0]["id"], "T1")
            self.assertEqual(search(path, '" OR * :', semantic=False), [])
            self.assertEqual(search(path, "робот", direction="energy", semantic=False), [])

    def test_qwen_ignores_unknown_ids_and_invalid_descriptions(self):
        result = parse_narratives(
            '[{"id":"T1","name":"Робототехника","description":"Исследование автономных роботизированных систем."},'
            '{"id":"T99","name":"Постороннее","description":"Не должно попасть в результат."}]',
            {"T1"},
        )
        self.assertEqual(list(result), ["T1"])
        self.assertEqual(parse_narratives("not json", {"T1"}), {})

    def test_search_filters_before_global_fts_limit(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            records = [
                dict(
                    id=f"T{i}",
                    directionId="energy",
                    mode="popular",
                    name="Robot",
                    originalName="Robot",
                    description="",
                    score=50,
                )
                for i in range(301)
            ]
            records.append(
                dict(
                    id="T999",
                    directionId="robotics",
                    mode="weak",
                    name="Robot",
                    originalName="Robot",
                    description="",
                    score=50,
                )
            )
            (path / "search.json").write_text(json.dumps(records), encoding="utf-8")
            build_release_index(path, records, path / "missing.npz")
            self.assertEqual(
                search(path, "robot", direction="robotics", mode="weak", semantic=False)[0]["id"], "T999"
            )

    def test_missing_encoder_keeps_lexical_results(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            records = [
                dict(
                    id="T1",
                    directionId="robotics",
                    mode="popular",
                    name="Robot",
                    originalName="Robot",
                    description="",
                    score=50,
                )
            ]
            (path / "search.json").write_text(json.dumps(records), encoding="utf-8")
            build_release_index(path, records, path / "missing.npz")
            with patch("researchworld.search.load_vectors", side_effect=RuntimeError("encoder failed")):
                self.assertEqual(search(path, "robot")[0]["id"], "T1")

    def test_description_cache_changes_with_model_name_and_source_text(self):
        from researchworld.narratives import narrative_fingerprint

        topic = dict(originalName="Robotics", evidence=[dict(title="Robot manipulation")])
        a = narrative_fingerprint(topic, "qwen-a")
        self.assertNotEqual(a, narrative_fingerprint(topic, "qwen-b"))
        changed = dict(topic, evidence=[dict(title="Mobile robots")])
        self.assertNotEqual(a, narrative_fingerprint(changed, "qwen-a"))

    def test_russian_neurointerface_alias_finds_english_source_without_encoder(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            records = [
                dict(
                    id="T1",
                    directionId="neurotechnologies",
                    mode="popular",
                    name="EEG and Brain-Computer Interfaces",
                    originalName="EEG and Brain-Computer Interfaces",
                    description="",
                    score=50,
                )
            ]
            (path / "search.json").write_text(json.dumps(records), encoding="utf-8")
            build_release_index(path, records, path / "missing.npz")
            self.assertEqual(search(path, "нейроинтерфейсы", semantic=False)[0]["id"], "T1")


if __name__ == "__main__":
    unittest.main()
