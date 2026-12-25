import math
from datetime import date, timedelta

VERSION = "science-momentum-v2-rolling"


def rolling_windows(as_of=None):
    end = (as_of or date.today()) - timedelta(days=1)
    windows = []
    for _ in range(4):
        start = end - timedelta(days=364)
        windows.append(dict(**{"from": start.isoformat(), "to": end.isoformat()}))
        end = start - timedelta(days=1)
    return windows


def compute_rolling_metrics(windows, current_year):
    # Reuse the same four-period formula; inputs are equal 365-day periods, not partial years.
    axis = {current_year - 1 - i: int(w["count"]) for i, w in enumerate(windows)}
    result = compute_metrics(axis, current_year)
    result.pop("lastCompleteYear", None)
    result.pop("currentPartialCount", None)
    result.update(
        windowStart=windows[1]["from"],
        windowEnd=windows[0]["to"],
        windows=windows,
        windowLabel=windows[1]["from"] + " — " + windows[0]["to"],
    )
    return result


def compute_metrics(counts, current_year):
    """Use complete calendar years only. Scores are not probabilities."""
    c = {int(k): max(0, int(v)) for k, v in counts.items()}
    y = current_year - 1
    recent = c.get(y, 0) + c.get(y - 1, 0)
    previous = c.get(y - 2, 0) + c.get(y - 3, 0)
    growth = math.log2((recent + 20) / (previous + 20))
    last_growth = math.log2((c.get(y, 0) + 10) / (c.get(y - 1, 0) + 10))
    before_growth = math.log2((c.get(y - 1, 0) + 10) / (c.get(y - 2, 0) + 10))
    acceleration = last_growth - before_growth
    support = min(1.0, recent / 100)
    momentum = max(0.0, min(1.0, growth / 2))
    accel = max(0.0, min(1.0, acceleration / 1.5))
    potential = round(100 * support * (0.8 * momentum + 0.2 * accel), 2)
    return dict(
        recentVolume=recent,
        previousVolume=previous,
        growth=round(growth, 4),
        acceleration=round(acceleration, 4),
        potential=potential,
        support=support,
        eligible=recent >= 20 and previous >= 5,
        lastCompleteYear=y,
        currentPartialCount=c.get(current_year, 0),
        version=VERSION,
    )


def classify_topics(topics, reference):
    """A fixed normalization reference keeps successive releases comparable."""
    max_volume = max(100, reference["maxVolume"])
    popular_cut = reference["popularCut"]
    for t in topics:
        m = t["analytics"]
        m["popularity"] = round(min(100, 100 * math.log1p(m["recentVolume"]) / math.log1p(max_volume)), 2)
        m["popular"] = m["recentVolume"] >= popular_cut
        m["weak"] = (
            m["eligible"]
            and m["recentVolume"] < popular_cut * 0.6
            and m["growth"] >= 0.35
            and m["acceleration"] > 0
            and m["potential"] >= 8
        )
    return topics
