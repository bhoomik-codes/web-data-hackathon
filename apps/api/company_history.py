"""Project checked growth claims into the same observation format as live research."""

import json
import re
from datetime import date, datetime, timezone

from pydantic import BaseModel, Field, ValidationError


class Milestone(BaseModel):
    date: str
    metric: str
    description: str
    amount: float | None = Field(default=None, allow_inf_nan=False)
    unit: str | None = None
    lead_investors: list[str] = Field(default_factory=list)
    investors: list[str] = Field(default_factory=list)
    date_basis: str = "reported"


METRICS = {
    "Monthly revenue threshold": ("monthly_revenue_min", "Reported monthly revenue threshold"),
    "Monthly recurring revenue": ("mrr", "Monthly recurring revenue"),
    "Annual recurring revenue": ("arr", "Annual recurring revenue"),
    "Team size milestone (lower bound)": ("employees_min", "Reported minimum team size"),
    "Merchant milestone (lower bound)": ("merchants_min", "Reported minimum merchants"),
    "Store count": ("stores", "Stores"),
    "Customers": ("customers", "Customers"),
    "Funding": ("round", "Funding round"),
    "Valuation": ("valuation", "Valuation"),
    "Net profit": ("profit", "Net profit"),
    "Revenue": ("revenue", "Revenue"),
    "Product": ("launch", "Product milestone"),
    "Acquisition announcement": ("acquisition", "Acquisition announcement"),
}


def period_start(value):
    if not re.fullmatch(r"\d{4}(?:-\d{2}(?:-\d{2})?)?", value):
        return None
    try:
        return date.fromisoformat(value + {4: "-01-01", 7: "-01", 10: ""}[len(value)])
    except ValueError:
        return None


def editorial_report(name, claims):
    sources, records = [], []
    for value, url, title, checked in claims:
        try:
            items = [Milestone.model_validate(item) for item in json.loads(value)]
        except (ValueError, TypeError, ValidationError):
            continue
        if not checked or not url.startswith(("https://", "http://")):
            continue
        source = len(sources) + 1
        observed = datetime.combine(checked, datetime.min.time(), timezone.utc).isoformat()
        sources.append(dict(id=source, url=url, title=title, publisher="", published="", retrieved_at=observed,
                            checked_on=checked.isoformat(), type="directory"))
        for event in items:
            if period_start(event.date) is None:
                continue
            kind, label = METRICS.get(event.metric, ("milestone", event.metric))
            if kind == "round":
                stage = re.search(r"\b(?:series [a-z]|pre-IPO|seed)\b", event.description, re.I)
                if stage:
                    label = stage[0]
            value = event.amount
            unit = event.unit
            investors = event.investors.copy()
            leads = event.lead_investors.copy()
            if kind == "round":
                investor = re.search(r"(?:led by (.+?)\.|^(.+?) led the )", event.description, re.I)
                if investor and not leads:
                    leads = [next(name for name in investor.groups() if name)]
            basis = event.date_basis
            if basis == "reported" and "announced" in event.description.casefold():
                basis = "announced"
            records.append(dict(kind=kind, company=name, label=label, detail="", period=event.date, value=value,
                                unit=unit, amount=f"{value:,.0f} {unit or ''}".strip() if value is not None else "",
                                investors=investors, lead_investors=leads, date_basis=basis, quality="reported", source=source, quote=event.description))
    return sources, records


def same_round(a, b):
    if a["kind"] != "round" or b["kind"] != "round" or a["company"] != b["company"]:
        return False
    left, right = a["period"], b["period"]
    if not left or not right:
        return False
    stage_a, stage_b = (re.sub(r"[^a-z0-9]", "", row["label"].casefold()) for row in (a, b))
    explicit = {stage_a, stage_b} - {"fundinground"}
    if len(explicit) > 1:
        return False
    matching_stage = len(explicit) == 1 and stage_a == stage_b
    same_amount = a["value"] is not None and (a["value"], a["unit"]) == (b["value"], b["unit"])
    overlap = left == right or left.startswith(right + "-") or right.startswith(left + "-")
    if overlap:
        return matching_stage or same_amount
    if len(left) != 10 or len(right) != 10 or not matching_stage or not same_amount:
        return False
    first, second = period_start(left), period_start(right)
    return bool(first and second and abs((first - second).days) <= 14)


def consolidate_rounds(records, sources):
    """Merge syndicated claims while keeping discrete stages and preserving disputed evidence."""
    indexed = {source.get("id", index): source for index, source in enumerate(sources, 1)}
    results = []
    for row in records:
        if row["kind"] != "round":
            results.append(row)
            continue
        prior = next((entry for entry in results if same_round(entry, row)), None)
        if not prior:
            results.append(dict(row, source_ids=row.get("source_ids") or [row["source"]]))
            continue
        refs = list(dict.fromkeys([*prior["source_ids"], *(row.get("source_ids") or [row["source"]])]))
        prior_reported = prior.get("quality") != "estimated" and prior["value"] is not None
        row_reported = row.get("quality") != "estimated" and row["value"] is not None
        changed = prior_reported and row_reported and (prior["value"], prior["unit"]) != (row["value"], row["unit"])
        checked = indexed.get(prior["source"], {}).get("type") == "directory"
        incoming_checked = indexed.get(row["source"], {}).get("type") == "directory"
        chosen = prior
        if prior.get("quality") == "disputed":
            if incoming_checked and row_reported:
                chosen = row
        elif changed and checked == incoming_checked:
            chosen = dict(prior, value=None, unit=None, amount="", quality="disputed")
        elif (changed and incoming_checked) or ((not prior_reported) and row_reported):
            chosen = row
        elif row.get("date_basis") in {"closed", "announced", "announcement_coverage"} and row["period"] and (
            len(row["period"]) > len(prior["period"] or "") or
            (row.get("date_basis") == "closed" and prior.get("date_basis") != "closed")
        ) and not changed and not (prior_reported and not row_reported):
            chosen = row
        merged = dict(chosen, source_ids=refs,
                      investors=list(dict.fromkeys(prior.get("investors", []) + row.get("investors", []))),
                      lead_investors=list(dict.fromkeys(prior.get("lead_investors", []) + row.get("lead_investors", []))))
        results[results.index(prior)] = merged
    return results


def combine(live, sources, records):
    live = live or {}
    provider_sources = live.get("sources", [])
    offset = max((source["id"] for source in provider_sources), default=0)
    provider_records = live.get("records", [])
    combined_sources = [*provider_sources, *(dict(item, id=item["id"] + offset) for item in sources)]
    combined = consolidate_rounds(
        [*(dict(row, source=row["source"] + offset) for row in records), *provider_records], combined_sources
    )
    if not combined and not live:
        return None
    return dict(updated_at=live.get("updated_at"), sources=combined_sources, records=combined,
        coverage=live.get("coverage", {}), warning=live.get("warning"))
