"""Build auditable performance series and clearly bounded interpolation scenarios."""

from collections import defaultdict
from datetime import date, timedelta
from math import isfinite

import numpy as np
import pandas as pd
from scipy.interpolate import PchipInterpolator

from company_history import period_start

METRICS = {
    "mrr": "Monthly recurring revenue", "arr": "Annual recurring revenue",
    "revenue": "Revenue", "profit": "Net profit", "valuation": "Valuation",
    "customers": "Customers", "users": "Users", "employees": "Employees",
    "employees_min": "Reported minimum team size", "merchants_min": "Reported minimum merchants",
    "monthly_revenue_min": "Reported monthly revenue threshold",
    "stores": "Stores", "offices": "Offices", "job_openings": "Open roles",
    "growth": "Year-over-year revenue growth", "market_share": "Market share",
    "market_size": "Market size", "industry_growth": "Industry revenue growth",
}
MODEL_KINDS = {"mrr", "arr", "revenue", "profit", "valuation", "customers", "users", "employees", "stores", "offices"}
COMPOUND_KINDS = {"mrr", "arr", "revenue", "customers", "users"}


def period_end(period):
    start = period_start(period)
    if not start or len(period) == 10:
        return start
    if len(period) == 4:
        return start.replace(month=12, day=31)
    next_month = start.replace(month=start.month + 1) if start.month < 12 else date(start.year + 1, 1, 1)
    return next_month - timedelta(days=1)


def model_key(row):
    kind = row["kind"]
    # Do not infer whether dated or annual-looking revenue is a full reporting period.
    if kind in {"revenue", "profit"}:
        basis = row.get("reporting_basis")
        scope = basis.replace("_", " ") if basis and basis != "unknown" else "reported period"
    else:
        scope = "reported"
    return kind, row["unit"], scope


def unique_observations(rows):
    points = {}
    for row in rows:
        key = (row["period"], row["value"], row.get("quality") or "reported")
        references = row.get("source_ids") or [row["source"]]
        if key not in points:
            points[key] = {"period": row["period"], "value": row["value"], "amount": row.get("amount"),
                           "quality": key[2], "sources": references, "quote": row.get("quote", "")}
        else:
            point = points[key]
            point["sources"] = list(dict.fromkeys([*point["sources"], *references]))
    return sorted(points.values(), key=lambda point: (point["period"], point["value"]))


def estimated_trend(kind, scope, points):
    if kind not in MODEL_KINDS or (kind in {"revenue", "profit"} and scope not in {
        "calendar year", "fiscal year", "quarter", "month",
    }):
        return None
    reported = [point for point in points if point["quality"] == "reported"]
    if len(reported) < 2 or len({len(point["period"]) for point in reported}) != 1:
        return None

    frame = pd.DataFrame(reported)
    dates = pd.DatetimeIndex(frame["period"].map(period_end))
    if dates.hasnans or dates.has_duplicates or not dates.is_monotonic_increasing:
        return None
    if kind in {"mrr", "arr"} and dates.to_period("M").has_duplicates:
        return None
    days = (dates - dates[0]).days.to_numpy(dtype=float)
    values = frame["value"].to_numpy(dtype=float)
    gaps = np.diff(days)
    if not np.isfinite(values).all() or (kind != "profit" and np.any(values < 0)):
        return None

    use_pchip = len(values) >= 4 and np.max(gaps) <= max(1, 4 * np.median(gaps))
    use_compound = kind in COMPOUND_KINDS and np.all(values > 0)
    if not use_pchip and not use_compound:
        return None
    # Include disclosure dates exactly and never evaluate outside the observed domain.
    sample_days = np.unique(np.concatenate((days, np.rint(np.linspace(0, days[-1], 81)))))
    if use_pchip:
        trajectory = PchipInterpolator(days, values, extrapolate=False)(sample_days)
        method = "Shape-preserving PCHIP interpolation"
        explanation = "The curve passes through the reported observations and preserves the shape between them."
    else:
        trajectory = np.exp(np.interp(sample_days, days, np.log(values)))
        method = "Compound-growth scenario"
        explanation = "Assumes a constant proportional rate between each pair of positive reported values."
    if not np.isfinite(trajectory).all():
        return None
    exact = dict(zip(days, values, strict=True))
    samples = [
        {"date": (dates[0] + pd.Timedelta(days=int(day))).date().isoformat(),
         "value": float(exact.get(day, value)), "lower": None, "upper": None}
        for day, value in zip(sample_days, trajectory, strict=True)
    ]
    # Deterministic interpolation alone does not identify a statistical confidence interval.
    return {"method": method, "sample_count": len(values), "samples": samples,
            "interval": None, "explanation": explanation}


def performance_series(company, records):
    groups = defaultdict(list)
    for row in records:
        if (row["company"] == company and row["kind"] in METRICS and row.get("unit") and row.get("period")
                and period_start(row["period"]) and row.get("value") is not None and isfinite(row["value"])):
            groups[model_key(row)].append(row)
    results = []
    for (kind, unit, scope), rows in groups.items():
        points = unique_observations(rows)
        note = [row for row in records if row["company"] == company and row["kind"] == "historical_insight"
                and row["label"] == kind and row.get("detail")][:3]
        results.append({"kind": kind, "label": METRICS[kind], "unit": unit, "scope": scope,
                        "observations": points, "estimated": estimated_trend(kind, scope, points), "insights": note})
    return sorted(results, key=lambda item: (list(METRICS).index(item["kind"]), item["unit"], item["scope"]))


def preserve_history(previous, current):
    """Carry forward prior validated historical observations with their original provenance."""
    if not previous:
        return current
    indexed = {source["id"]: source for source in previous.get("sources", [])}
    current_sources = list(current["sources"])
    current_records = [dict(row) for row in current["records"]]
    preserved_kinds = METRICS.keys() | {"round", "funding", "historical_insight"}
    next_id = max((source["id"] for source in current_sources), default=0) + 1
    remapped = {}
    key = lambda row, source: (row["company"], row["kind"], row["period"], row["value"], row.get("unit"),
                               row.get("quality"), row.get("reporting_basis"), row.get("quote"), source["url"])
    current_index = {source["id"]: source for source in current_sources}
    seen = {key(row, current_index[row["source"]]): row for row in current_records if row["source"] in current_index}
    source_ids = {(source["url"], source.get("retrieved_at")): source["id"] for source in current_sources}
    for row in previous.get("records", []):
        source_id = row["source"]
        if row["kind"] not in preserved_kinds or source_id not in indexed:
            continue
        observation_key = key(row, indexed[source_id])
        references = []
        for reference in dict.fromkeys([source_id, *row.get("source_ids", [])]):
            if reference not in indexed:
                continue
            if reference not in remapped:
                original = indexed[reference]
                identity = (original["url"], original.get("retrieved_at"))
                if identity not in source_ids:
                    source_ids[identity] = next_id
                    current_sources.append(dict(original, id=next_id))
                    next_id += 1
                remapped[reference] = source_ids[identity]
            references.append(remapped[reference])
        if matching := seen.get(observation_key):
            matching["source_ids"] = list(dict.fromkeys([
                matching["source"], *(matching.get("source_ids") or []), *references,
            ]))
        else:
            adapted = dict(row, source=remapped[source_id], source_ids=references)
            current_records.append(adapted)
            seen[observation_key] = adapted
    return {**current, "sources": current_sources, "records": current_records}
