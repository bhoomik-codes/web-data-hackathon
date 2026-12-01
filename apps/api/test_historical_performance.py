from datetime import date, timedelta
from unittest import TestCase

from historical_performance import estimated_trend, performance_series, preserve_history


class HistoricalPerformanceTests(TestCase):
    def fixture(self, values):
        origin = date(2021, 1, 1)
        return [
            {"period": (origin + timedelta(days=45 * index)).isoformat(), "value": value, "quality": "reported",
             "sources": [index + 1], "quote": "Reported observation"}
            for index, value in enumerate(values)
        ]

    def test_incomparable_or_conflicting_records_never_create_trends(self):
        self.assertIsNone(estimated_trend("mrr", "reported", self.fixture([0, 106, 110])))
        self.assertIsNone(estimated_trend("employees", "reported", self.fixture([100, 106, 110])))
        points = self.fixture([100, 109, 119, 132, 141, 150, 159, 169])
        self.assertIsNone(estimated_trend("round", "reported", points))
        self.assertIsNone(estimated_trend("revenue", "reported period", points))
        points[2]["period"] = points[3]["period"]
        self.assertIsNone(estimated_trend("mrr", "reported", points))

    def test_sparse_positive_data_produces_bounded_compound_scenario(self):
        points = self.fixture([100, 400])
        points[1]["period"] = "2021-04-11"
        trend = estimated_trend("mrr", "reported", points)
        self.assertEqual(trend["method"], "Compound-growth scenario")
        samples = {row["date"]: row["value"] for row in trend["samples"]}
        self.assertEqual(min(samples), "2021-01-01")
        self.assertEqual(max(samples), "2021-04-11")
        self.assertEqual(samples["2021-01-01"], 100)
        self.assertEqual(samples["2021-04-11"], 400)
        self.assertAlmostEqual(samples["2021-02-20"], 200)

    def test_pchip_passes_through_observations_without_overshoot(self):
        points = self.fixture([100, 140, 110, 125])
        trend = estimated_trend("mrr", "reported", points)
        self.assertIn("PCHIP", trend["method"])
        samples = {row["date"]: row["value"] for row in trend["samples"]}
        self.assertEqual(min(samples), points[0]["period"])
        self.assertEqual(max(samples), points[-1]["period"])
        self.assertTrue(all(100 <= value <= 140 for value in samples.values()))
        for point in points:
            self.assertEqual(samples[point["period"]], point["value"])

    def test_no_fabricated_uncertainty_for_perfect_line(self):
        result = estimated_trend("employees", "reported", self.fixture([15, 20, 25, 30, 35, 40]))
        self.assertIsNotNone(result)
        self.assertIsNone(result["interval"])
        self.assertTrue(all(row["lower"] is None for row in result["samples"]))

    def test_series_separate_units_scope_and_source_estimates(self):
        base = dict(kind="revenue", company="Company", unit="USD", period="2023", value=10, quote="Cited", source=1)
        result = performance_series("Company", [base, {**base, "unit": "INR"},
                                             {**base, "reporting_basis": "fiscal_year"},
                                             {**base, "quality": "estimated", "value": 12}])
        self.assertEqual(len(result), 3)
        plain = next(row for row in result if row["unit"] == "USD" and row["scope"] == "reported period")
        self.assertEqual([point["quality"] for point in plain["observations"]], ["reported", "estimated"])

    def test_next_refresh_preserves_prior_source_dates_and_remaps_references(self):
        old = {"sources": [{"id": 1, "url": "https://example.org/stats", "retrieved_at": "2025-02-03"}],
               "records": [{"company": "Example", "kind": "mrr", "period": "2020", "value": 5000,
                            "unit": "USD", "source": 1, "source_ids": [1]}]}
        new = {"sources": [{"id": 1, "url": "https://example.com/current"}], "records": []}
        result = preserve_history(old, new)
        self.assertEqual(result["records"][0]["period"], "2020")
        self.assertEqual(result["records"][0]["source_ids"], [2])
        self.assertEqual(result["sources"][1]["retrieved_at"], "2025-02-03")
        self.assertEqual(old["records"][0]["source_ids"], [1])

    def test_matching_observation_carries_prior_supporting_sources(self):
        previous_source = {"id": 1, "url": "https://example.org/report", "retrieved_at": "2025-01-01"}
        current_source = {**previous_source, "id": 3, "retrieved_at": "2025-02-01"}
        second = {"id": 2, "url": "https://example.com/report", "retrieved_at": "2025-01-02"}
        record = {"company": "Example", "kind": "mrr", "period": "2020", "value": 5000, "unit": "USD"}
        old = {"sources": [previous_source, second], "records": [{**record, "source": 1, "source_ids": [1, 2]}]}
        new = {"sources": [current_source], "records": [{**record, "source": 3}]}
        result = preserve_history(old, new)
        self.assertEqual(len(result["records"]), 1)
        self.assertEqual(result["records"][0]["source_ids"], [3, 4, 5])
        self.assertEqual(result["sources"][2]["retrieved_at"], "2025-01-02")
        self.assertNotIn("source_ids", new["records"][0])
