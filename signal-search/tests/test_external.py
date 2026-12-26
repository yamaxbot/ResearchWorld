import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from researchworld.external import load_external, wiki, github, hh


class ExternalTest(unittest.TestCase):
    def test_validation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "data.json"
            self.assertEqual(load_external(path), {})
            def write(**changes):
                data = {"value": 0, "unit": "USD", "period": "2024",
                        "observedAt": "2025-01-02", "scope": "USA",
                        "confidence": "report", "source": "test",
                        "url": "https://example.org", **changes}
                path.write_text(json.dumps({"T10181": {"investment": data}}))
                return load_external(path)

            self.assertEqual(write()["T10181"]["investment"]["value"], 0)
            for change in (dict(value=True), dict(value=float("nan")), dict(value=-1),
                           dict(unit="TRL"), dict(scope=" "), dict(url="javascript:alert(1)"),
                           dict(previous=1), dict(observedAt="invalid")):
                with self.subTest(change=change), self.assertRaises(ValueError):
                    write(**change)

    def test_wiki_complete_only(self):
        rows = [{"timestamp": "2024120100", "views": 2},
                {"timestamp": "2024110100", "views": 0}]
        def get(url, **kwargs):
            return {"items": rows}
        result = wiki(get, "Virtual_reality", date(2025, 1, 8))["public"]
        self.assertEqual((result["value"], result["previous"], result["period"]), (2, 0, "2024-12"))
        rows.pop()
        with self.assertRaises(ValueError):
            wiki(get, "Virtual_reality", date(2025, 1, 8))

    def test_incomplete_search(self):
        with self.assertRaises(ValueError):
            github(lambda *args, **kw: {"incomplete_results": True, "total_count": 4},
                   "virtual-reality", date.today())

    def test_hh_does_not_publish_missing_salary_as_zero(self):
        result = hh(lambda *args, **kw: {"found": 4, "items": [{"salary": None}]},
                    "VR", date.today())
        self.assertEqual(result["vacancies"]["value"], 4)
        self.assertNotIn("salary", result)

    def test_salary_uses_only_gross_monthly_rubles(self):
        salary = dict(currency="RUR", gross=True, mode={"id": "MONTH"}, **{"from": 90000})
        offers = [{"salary_range": dict(salary, **change)}
                  for change in ({}, {"from": 100000}, {"gross": False}, {"currency": "USD"}, {"mode": None})]
        rows = hh(lambda *args, **kw: {"found": 5, "items": offers}, "VR", date.today())
        self.assertEqual(rows["salary"]["value"], 95000)

    def test_reports_valid(self):
        rows = load_external(Path(__file__).parents[1] / "researchworld" / "reports.json")
        self.assertIn("patents", rows["T10783"])
