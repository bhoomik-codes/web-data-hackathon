"""Regression tests for evidence validation and provider response parsing."""

from unittest import TestCase, main
from unittest.mock import patch

import httpx

from company_analytics import Extraction, extract, parse_amount, parse_period, search, validate_records


class CompanyAnalyticsTests(TestCase):
    def test_rejects_partial_approximate_cross_metric_and_ambiguous_amounts(self):
        for kind, amount, quote in (
            ("round", "USD 2", "Example raised USD 2.5 million in a seed round."),
            ("round", "USD 2", "Example raised USD 2 million in a seed round."),
            ("round", "USD 2 million", "Example raised up to USD 2 million."),
            ("round", "USD 2 million", "Example raised USD 2 million to USD 5 million."),
            ("round", "$2 million", "Example raised $2 million."),
            ("revenue", "USD 5 million", "Example raised USD 5 million and revenue was USD 10 million."),
        ):
            with self.subTest(amount=amount, quote=quote):
                self.assertEqual(parse_amount(kind, amount, quote), (None, None))

    def test_normalizes_only_explicit_units_and_dates(self):
        self.assertEqual(parse_amount("round", "USD 2.5 million", "Example raised USD 2.5 million."), (2500000, "USD"))
        self.assertEqual(parse_amount("funding", "₹20 crore", "Example raised a total of ₹20 crore."), (200000000, "INR"))
        self.assertEqual(parse_amount("employees", "25", "Example has 25 employees in Jaipur."), (25, "people"))
        self.assertEqual(parse_amount("growth", "12%", "Example's revenue fell 12% year-over-year."), (-12, "%"))
        self.assertEqual(parse_period("March 2, 2025", "An announcement on March 2, 2025."), "2025-03-02")
        self.assertIsNone(parse_period("2024", "An announcement on March 2, 2025."))

    def test_conflicting_rounds_keep_sources_but_exclude_amount(self):
        quote = "Example raised USD 2 million in a seed round on March 2, 2025."
        conflict = quote.replace("2 million", "4 million")
        sources = [
            {"title": "Funding news", "excerpt": quote, "type": "news"},
            {"title": "Funding follow-up", "excerpt": conflict, "type": "news"},
        ]
        record = Extraction(kind="round", company="Example", label="seed", source=1, quote=quote,
                            period="March 2, 2025", amount="USD 2 million", investors=["Made Up"])
        accepted = validate_records([record], "Example", sources)
        self.assertEqual(accepted[0]["value"], 2000000)
        self.assertEqual(accepted[0]["investors"], [])
        invalid = record.model_copy(update={"quote": "Example raised USD 20 million out of thin air."})
        self.assertEqual(validate_records([invalid], "Example", sources), [])
        conflicting = record.model_copy(update={"source": 2, "quote": conflict, "amount": "USD 4 million"})
        disputed = validate_records([record, conflicting], "Example", sources)
        self.assertEqual(disputed[0]["quality"], "disputed")
        self.assertIsNone(disputed[0]["value"])
        self.assertEqual(disputed[0]["source_ids"], [1, 2])

    def test_revenue_reporting_scopes_preserve_distinct_observations(self):
        examples = [
            ("fiscal_year", "USD 20 million", "Example reported revenue of USD 20 million for fiscal year 2023."),
            ("quarter", "USD 5 million", "Example reported revenue of USD 5 million in Q4 2023."),
            ("fiscal_year", "USD 10 million", "Example reported revenue of USD 10 million for the first six months of fiscal year 2023."),
            ("month", "USD 2 million", "Example reported revenue of USD 2 million for the month of March 2023."),
        ]
        records = [Extraction(kind="revenue", company="Example", label="Revenue", source=i, quote=quote,
                    period="2023", amount=amount, reporting_basis=basis)
                   for i, (basis, amount, quote) in enumerate(examples, 1)]
        sources = [{"title": "Report", "excerpt": quote, "type": "news"} for _, _, quote in examples]
        accepted = validate_records(records, "Example", sources)
        self.assertEqual({row["reporting_basis"]: row["value"] for row in accepted},
                         {"fiscal_year": 20000000, "quarter": 5000000, "unknown": 10000000, "month": 2000000})

    @patch("company_analytics.httpx.get")
    def test_news_response_retains_source_metadata(self, get):
        url = "https://example.com/news"
        get.return_value = httpx.Response(200, request=httpx.Request("GET", url), json={"news_results": [
            {"title": "Example raises funding", "url": url, "snippet": "Public coverage.",
             "lastUpdated": "2 days ago", "source": "Example News"},
            {"title": "Invalid", "url": "javascript:alert(1)"},
        ]})
        results = search("test-token", "google_news", "Example funding", True)
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["url"], url)
        self.assertEqual(results[0]["published"], "2 days ago")
        self.assertEqual(results[0]["publisher"], "Example News")

    @patch("company_analytics.httpx.post")
    def test_gemini_uses_structured_stateless_output(self, post):
        url = "https://generativelanguage.googleapis.com/v1beta/interactions"
        post.return_value = httpx.Response(200, request=httpx.Request("POST", url), json={"steps": [
            {"type": "thought"},
            {"type": "model_output", "content": [{"type": "text", "text": '{"records":[]}'}]},
        ]})
        self.assertEqual(extract("test-token", {"name": "Example"}, []), [])
        request = post.call_args.kwargs
        self.assertFalse(request["json"]["store"])
        self.assertIn("schema", request["json"]["response_format"])
        self.assertEqual(request["headers"]["x-goog-api-key"], "test-token")


if __name__ == "__main__":
    main()
