"""Explicit topic proxies. Run via python -m researchworld.external."""
import argparse
import json
import math
import os
import re
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from statistics import median
from tempfile import NamedTemporaryFile
from urllib.parse import quote, urlencode, urlsplit

import requests

from .config import DATA, load_env


# OpenAlex topic -> enwiki article, GitHub topic tag, hh.ru search phrase.
PROXIES = {
    "T11612": ("Stochastic_gradient_descent", "stochastic-gradient-descent", "stochastic gradient descent"),
    "T10181": ("Natural_language_processing", "natural-language-processing", "natural language processing"),
    "T10203": ("Recommender_system", "recommender-system", "рекомендательные системы"),
    "T10648": ("Virtual_reality", "virtual-reality", "виртуальная реальность"),
    "T10888": ("Augmented_reality", "augmented-reality", "дополненная реальность"),
    "T10783": ("3D_printing", "3d-printing", "3D-печать"),
    "T10768": ("Electric_vehicle", "electric-vehicles", "электромобиль"),
    "T11273": ("Graph_neural_network", "graph-neural-networks", "graph neural networks"),
    "T11512": ("Anomaly_detection", "anomaly-detection", "обнаружение аномалий"),
    "T10320": ("Neural_network_(machine_learning)", "neural-network", "нейронные сети"),
    "T13287": ("Robotic_process_automation", "robotic-process-automation", "robotic process automation"),
    "T10868": ("Soft_robotics", "soft-robotics", "soft robotics"),
    "T13382": ("Robotics", "robotics", "робототехника"),
    "T14335": ("Educational_robotics", "educational-robotics", "образовательная робототехника"),
    "T14496": ("Educational_technology", "educational-technology", "образовательные технологии"),
    "T11099": ("Self-driving_car", "self-driving-car", "беспилотный автомобиль"),
    "T10667": ("Emotion_recognition", "emotion-recognition", "распознавание эмоций"),
    "T10052": (None, "medical-image-segmentation", "сегментация медицинских изображений"),
}

CURRENCY = {"USD", "EUR", "RUB", "CNY", "GBP", "JPY"}
UNITS = {
    "investment": CURRENCY, "market": CURRENCY, "profit": CURRENCY, "funding": CURRENCY,
    "salary": {c + "/мес." for c in CURRENCY} | {"RUB"}, "specialists": {"чел."},
    "vacancies": {"вакансий"}, "public": {"просмотров"}, "github": {"репозиториев"},
    "trl": {"TRL"}, "commercialization": {"продуктов", "компаний", "% моделей"},
    "patents": {"заявок", "патентов", "семейств"},
}
FIELDS = {"source", "url", "period", "scope", "confidence", "unit", "observedAt"}


def validate(metric, row):
    if metric not in UNITS or not isinstance(row, dict):
        raise ValueError("Неизвестный показатель или формат")
    if row.keys() - FIELDS - {"value", "previous", "previousPeriod"}:
        raise ValueError("Лишнее поле")
    if any(not isinstance(row.get(k), str) or not row[k].strip() for k in FIELDS):
        raise ValueError("Неполные сведения об источнике")
    url = urlsplit(row["url"])
    if url.scheme != "https" or not url.hostname or url.username is not None:
        raise ValueError("Нужна публичная ссылка HTTPS")
    date.fromisoformat(row["observedAt"])
    if row["unit"] not in UNITS[metric]:
        raise ValueError("Неверная единица измерения")
    if "previous" in row or "previousPeriod" in row:
        period = row.get("previousPeriod")
        if not isinstance(period, str) or not period.strip() or period == row["period"] or "previous" not in row:
            raise ValueError("Нужны значение и отдельный период сравнения")
    for value in [row.get("value")] + ([row["previous"]] if "previous" in row else []):
        if type(value) not in (float, int) or not math.isfinite(value):
            raise ValueError("Нужно конечное число")
        if metric != "profit" and value < 0:
            raise ValueError("Отрицательное значение")
        if metric not in ("investment", "market", "profit", "funding", "salary") and type(value) != int:
            raise ValueError("Требуется целое число")
        if row["unit"] == "% моделей" and value > 100:
            raise ValueError("Доля не может превышать 100%")
        if metric == "trl" and not 1 <= value <= 9:
            raise ValueError("TRL вне диапазона")


def unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Повтор ключа в JSON")
    return result


def load_external(path):
    path = Path(path)
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)
    if not isinstance(data, dict):
        raise ValueError("Ожидается словарь тем")
    for topic, metrics in data.items():
        if not re.fullmatch(r"T[1-9][0-9]*", topic) or not isinstance(metrics, dict):
            raise ValueError("Некорректная тема OpenAlex")
        for key, row in metrics.items():
            validate(key, row)
    return data


def wiki(get, article, today):
    end = today.replace(day=1) - timedelta(days=1)
    start = (end.replace(day=1) - timedelta(days=1)).replace(day=1)
    url = ("https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
           f"en.wikipedia.org/all-access/user/{quote(article, safe='')}/monthly/{start:%Y%m%d}/{end:%Y%m%d}")
    rows = get(url)["items"]
    counts = {r["timestamp"]: r["views"] for r in rows}
    if len(rows) != 2 or set(counts) != {start.strftime("%Y%m0100"), end.strftime("%Y%m0100")}:
        raise ValueError("Неполные месяцы")
    return {"public": dict(value=counts[end.strftime("%Y%m0100")], unit="просмотров",
                           source="Wikimedia", url=url, period=end.strftime("%Y-%m"),
                           previous=counts[start.strftime("%Y%m0100")], previousPeriod=start.strftime("%Y-%m"),
                           observedAt=today.isoformat(), confidence="Косвенный показатель",
                           scope="Английская Wikipedia · " + article.replace("_", " ") + " · просмотры пользователями")}


def github(get, tag, today):
    start, end = today - timedelta(days=90), today - timedelta(days=1)
    query = f"topic:{tag} pushed:{start}..{end} archived:false fork:false"
    url = "https://api.github.com/search/repositories?" + urlencode({"q": query, "per_page": 1})
    result = get(url)
    if result.get("incomplete_results") is not False:
        raise ValueError("Неполный поиск GitHub")
    return {"github": dict(value=result["total_count"], unit="репозиториев",
                           source="GitHub", url=url, period=f"{start} — {end}",
                           observedAt=today.isoformat(), confidence="Косвенный показатель",
                           scope=f"Публичные проекты с тегом {tag} и последним push за 90 дней без архивов и форков")}


def hh(get, phrase, today):
    url = "https://api.hh.ru/vacancies?" + urlencode({"area": 113, "text": f'"{phrase}"', "per_page": 100})
    result = get(url, headers={"Authorization": "Bearer " + os.getenv("HH_TOKEN", ""),
                               "HH-User-Agent": os.getenv("HH_USER_AGENT", "")})
    common = dict(source="hh.ru", url=url, period=today.isoformat(), observedAt=today.isoformat(),
                  confidence="Косвенный показатель", scope=f"Россия · точная фраза «{phrase}»")
    rows = {"vacancies": dict(common, value=result["found"], unit="вакансий")}
    salaries = [r.get("salary_range") or {} for r in result["items"]]
    floors = [s["from"] for s in salaries if s.get("currency") == "RUR" and s.get("gross") is True
              and (s.get("mode") or {}).get("id") == "MONTH" and s.get("from") is not None]
    if floors:
        rows["salary"] = dict(common, value=median(floors), unit="RUB/мес.",
                              scope=common["scope"] + f" · медиана нижних границ до налогов, {len(floors)} из {len(salaries)} первых вакансий")
    return rows


def collect(path, providers, reports):
    data = load_external(path)
    for topic, metrics in load_external(reports).items():
        data.setdefault(topic, {}).update(metrics)
    today = datetime.now(timezone.utc).date()
    with requests.Session() as client:
        client.headers.update({"User-Agent": "ResearchWorld/1.0 (educational analytics)"})

        def get(url, **kwargs):
            response = client.get(url, timeout=(5, 20), **kwargs)
            response.raise_for_status()
            return response.json()

        for topic, terms in PROXIES.items():
            for fetch, term in zip((wiki, github, hh), terms):
                if not term or fetch.__name__ not in providers:
                    continue
                if fetch == github:
                    time.sleep(6.2)
                try:
                    rows = fetch(get, term, today)
                    for key, row in rows.items():
                        validate(key, row)
                except (requests.RequestException, ValueError, KeyError, TypeError) as error:
                    print(topic, fetch.__name__, type(error).__name__, getattr(getattr(error, "response", None), "status_code", ""))
                    continue
                target = data.setdefault(topic, {})
                if fetch == hh and target.get("salary", {}).get("source") == "hh.ru":
                    target.pop("salary")
                target.update(rows)
                print(topic, fetch.__name__, "OK")
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile("w", encoding="utf8", dir=path.parent, delete=False) as handle:
        json.dump(data, handle, indent=2, ensure_ascii=False, allow_nan=False)
    Path(handle.name).replace(path)


def main():
    load_env()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DATA / "external.json")
    parser.add_argument("--reports", type=Path, default=Path(__file__).with_name("reports.json"))
    parser.add_argument("--sources", nargs="*", choices=("wiki", "github", "hh"), default=["wiki", "github"])
    args = parser.parse_args()
    if "hh" in args.sources and not (os.getenv("HH_TOKEN") and os.getenv("HH_USER_AGENT")):
        parser.error("Требуются HH_TOKEN и HH_USER_AGENT")
    collect(args.output, args.sources, args.reports)


if __name__ == "__main__":
    main()
