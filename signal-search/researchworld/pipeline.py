import hashlib
import json
import math
import os
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date
from pathlib import Path

from .config import DATA, DIRECTIONS, year_quotas
from .metrics import VERSION, classify_topics, compute_metrics, compute_rolling_metrics, rolling_windows
from .openalex import OpenAlex, OpenAlexError, eligible_work
from .store import Store, atomic_json, now

CITY_MODES = ("weak", "popular")

SELECT = "id,doi,title,publication_year,publication_date,primary_topic,topics,authorships,cited_by_count,abstract_inverted_index,is_retracted,type"


class PipelineLock:
    def __init__(self, path):
        self.path = path

    def __enter__(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.file = open(self.path, "a+b")
        if self.file.tell() == 0:
            self.file.write(b"0")
            self.file.flush()
        self.file.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(self.file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(self.file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self.file.close()
            raise RuntimeError("Обновление уже выполняется") from None
        return self

    def __exit__(self, *_):
        self.file.close()


def collect_year(api, direction, year, quota, refresh):
    seed = int(hashlib.sha256(f"{direction['id']}:{year}".encode()).hexdigest()[:7], 16)
    # Oversample only for replacement of invalid/duplicate records. Accepted membership is exactly quota.
    sample_size = min(10000, max(quota * 2, 100))
    result = {}
    cache_tag = refresh if year == date.fromisoformat(refresh).year else "sample-month:" + refresh[:7]
    for page in range(1, math.ceil(sample_size / 100) + 1):
        data = api.get(
            "works",
            dict(
                search=direction["query"],
                filter=f"publication_year:{year},type:article|preprint|conference-paper",
                sample=sample_size,
                seed=seed,
                page=page,
                per_page=100,
                select=SELECT,
            ),
            cache_tag=cache_tag,
            legacy_cache_tag=refresh,
        )
        rows = data.get("results", [])
        for work in rows:
            if eligible_work(work) and work.get("publication_year") == year:
                result[work["id"]] = work
                if len(result) == quota:
                    return list(result.values())
        if len(rows) < 100:
            break
    return list(result.values())


def collect(store, api, total, current_year, refresh):
    collection_id = "collection-" + os.urandom(8).hex()
    store.put("analysisState", dict(status="collecting", collectionId=collection_id))
    quota = year_quotas(total, current_year)
    coverage = {d["id"]: {} for d in DIRECTIONS}
    for year, target in quota.items():
        year_results = {}
        with ThreadPoolExecutor(max_workers=4) as executor:
            futures = {executor.submit(collect_year, api, d, year, target, refresh): d for d in DIRECTIONS}
            for future in as_completed(futures):
                d = futures[future]
                works = future.result()
                year_results[d["id"]] = works
                atomic_json(
                    store.path / "status.json",
                    dict(
                        stage="collecting",
                        direction=d["id"],
                        year=year,
                        coverage=coverage,
                        updatedAt=now(),
                        estimatedRunCost=round(api.spent, 4),
                    ),
                )
                print(f"COLLECT {d['id']} {year}: {len(works)}/{target}", flush=True)
        # Successful source exhaustion differs from a failed request. Keep the same effective quota for all 20.
        balanced = min((len(v) for v in year_results.values()), default=0)
        for d in DIRECTIONS:
            store.save_works(d["id"], year_results[d["id"]][:balanced])
            coverage[d["id"]][str(year)] = dict(
                target=target,
                actual=balanced,
                balancedQuota=balanced,
                complete=True,
                shortage=target - balanced,
                reason="sample_exhausted" if balanced < target else None,
            )
    store.put_many(
        {
            "coverage": coverage,
            "collection": dict(
                id=collection_id,
                completedAt=now(),
                coverageHash=hashlib.sha256(json.dumps(coverage, sort_keys=True).encode()).hexdigest(),
            ),
        }
    )
    return coverage


def topic_candidates(store):
    candidates = {}
    for d in DIRECTIONS:
        groups = defaultdict(list)
        for work in store.works(d["id"]):
            topic = work.get("primary_topic") or {}
            if topic.get("id") and eligible_work(work):
                groups[topic["id"]].append(work)
        topics = []
        for topic_id, works in sorted(groups.items()):
            if len(works) < 5:
                continue
            topic = works[0]["primary_topic"]
            sources = sorted(
                works, key=lambda w: (w.get("publication_year", 0), w.get("cited_by_count", 0)), reverse=True
            )[:5]
            topics.append(
                dict(
                    id=topic_id.rsplit("/", 1)[-1],
                    openalexId=topic_id,
                    originalName=topic["display_name"],
                    districtId=str((topic.get("subfield") or {}).get("id", "research")).rsplit("/", 1)[-1],
                    districtName=(topic.get("subfield") or {}).get("display_name", "Исследования"),
                    sampleCount=len(works),
                    slot=store.slot(d["id"], topic_id),
                    evidence=[
                        dict(
                            id=w["id"],
                            title=w["title"],
                            year=w.get("publication_year"),
                            url=w.get("doi") or w["id"],
                        )
                        for w in sources
                    ],
                )
            )
        candidates[d["id"]] = topics
    return candidates


def aggregate(api, topic_id, current_year, refresh):
    result = api.get(
        "works",
        dict(
            filter=f"primary_topic.id:{topic_id},publication_year:{current_year-6}-{current_year}",
            group_by="publication_year",
            per_page=200,
        ),
        cache_tag=refresh,
    )
    groups = result.get("group_by")
    if not isinstance(groups, list):
        raise OpenAlexError("OpenAlex не вернул годовые агрегаты")
    counts = dict.fromkeys(range(current_year - 6, current_year + 1), 0)
    counts.update({int(g["key"]): int(g["count"]) for g in groups})
    return counts


def aggregate_rolling(api, topic_id, refresh):
    periods = rolling_windows(date.fromisoformat(refresh))
    for window in periods:
        result = api.get(
            "works",
            dict(
                filter=f"primary_topic.id:{topic_id},from_publication_date:{window['from']},to_publication_date:{window['to']}",
                per_page=1,
                select="id",
            ),
            cache_tag=refresh,
        )
        count = (result.get("meta") or {}).get("count")
        if not isinstance(count, int) or count < 0:
            raise OpenAlexError("OpenAlex не вернул число публикаций для окна")
        window["count"] = count
    return periods


def build(store, api, current_year, refresh):
    collection = store.get("collection")
    if not collection:
        raise RuntimeError("Сначала завершите сбор корпуса")
    store.put("analysisState", dict(status="building", collectionId=collection["id"]))
    generation = "analysis-" + os.urandom(8).hex()
    candidates = topic_candidates(store)
    ids = sorted({t["id"] for topics in candidates.values() for t in topics})
    aggregates = {}
    rolling = {}
    print(f"AGGREGATE {len(ids)} unique topics", flush=True)
    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = {executor.submit(aggregate, api, tid, current_year, refresh): tid for tid in ids}
        for i, future in enumerate(as_completed(futures), 1):
            tid = futures[future]
            aggregates[tid] = future.result()
            if i % 25 == 0:
                print(f"AGGREGATE {i}/{len(ids)}", flush=True)
    with ThreadPoolExecutor(max_workers=16) as executor:
        futures = {executor.submit(aggregate_rolling, api, tid, refresh): tid for tid in ids}
        for i, future in enumerate(as_completed(futures), 1):
            rolling[futures[future]] = future.result()
            if i % 25 == 0:
                print(f"ROLLING {i}/{len(ids)}", flush=True)
    updates = {}
    for d in DIRECTIONS:
        topics = candidates[d["id"]]
        for topic in topics:
            topic["yearCounts"] = aggregates[topic["id"]]
            topic["analytics"] = compute_rolling_metrics(rolling[topic["id"]], current_year)
        volumes = sorted(t["analytics"]["recentVolume"] for t in topics)
        key = "normalization:" + d["id"] + ":" + VERSION
        reference = store.get(key)
        if reference is None:
            reference = dict(
                version=VERSION + ":reference:" + refresh,
                maxVolume=max(volumes, default=100),
                popularCut=max(100, volumes[int((len(volumes) - 1) * 0.65)] if volumes else 100),
                createdAt=now(),
                scope=d["id"],
            )
            updates[key] = reference
        classify_topics(topics, reference)
        updates["topics:" + d["id"]] = topics
        updates["reference:" + d["id"]] = reference
        updates["topicsGeneration:" + d["id"]] = generation
    updates.update(
        aggregatedAt=now(),
        referenceYear=current_year,
        analysisState=dict(
            status="complete",
            generation=generation,
            collectionId=collection["id"],
            coverageHash=collection["coverageHash"],
            metricVersion=VERSION,
        ),
    )
    store.put_many(updates)
    return candidates


def make_city(store, direction, mode, release_id, coverage, topics, reference):
    weak_mode = mode == "weak"
    selected = [dict(t) for t in topics if t["analytics"]["weak"] == weak_mode]
    for t in selected:
        # Two cities have independent stable maps; a small weak-signal city does not inherit huge empty gaps.
        t["slot"] = store.slot("subject-v1:" + direction["id"] + ":" + mode, t["openalexId"])
        narrative = store.get("narrative:" + t["id"], {})
        t["name"] = narrative.get("name", t["originalName"])
        t["description"] = narrative.get("description", "")
        t["textStatus"] = narrative.get("status", "pending")
        t["textModel"] = narrative.get("model")
        t["score"] = t["analytics"]["potential" if mode == "weak" else "popularity"]
    selected.sort(key=lambda t: (-t["score"], t["id"]))
    return dict(
        contractVersion=1,
        releaseId=release_id,
        directionId=direction["id"],
        cityId=direction["id"],
        cityName=direction["name"],
        mode=mode,
        isSynthetic=False,
        generatedAt=now(),
        observedAt=store.get("aggregatedAt"),
        referenceYear=store.get("referenceYear"),
        metricVersion=VERSION,
        layoutVersion="subject-v1",
        normalization=reference,
        coverage=coverage.get(direction["id"], {}),
        technologies=selected,
        emptyReason=(
            "В собранном корпусе нет тем, удовлетворяющих критериям этого города." if not selected else None
        ),
    )


def publish(store):
    coverage = store.get("coverage", {})
    if len(coverage) != 20 or any(
        not all(v["complete"] for v in rows.values()) or len(rows) != 5 for rows in coverage.values()
    ):
        raise RuntimeError("Равные квоты ещё не собраны; предыдущий выпуск сохранён")
    analysis = store.get("analysisState", {})
    collection = store.get("collection", {})
    coverage_hash = hashlib.sha256(json.dumps(coverage, sort_keys=True).encode()).hexdigest()
    if (
        analysis.get("status") != "complete"
        or not store.get("referenceYear")
        or analysis.get("collectionId") != collection.get("id")
        or analysis.get("coverageHash") != coverage_hash
        or analysis.get("metricVersion") != VERSION
        or any(
            store.get("topicsGeneration:" + d["id"]) != analysis.get("generation")
            or store.get("topics:" + d["id"]) is None
            or store.get("reference:" + d["id"]) is None
            for d in DIRECTIONS
        )
    ):
        raise RuntimeError("Анализ всех 20 направлений ещё не завершён; предыдущий выпуск сохранён")
    release_id = "rw-" + time.strftime("%Y%m%dT%H%M%SZ", time.gmtime()) + "-" + os.urandom(3).hex()
    from .specialization import catalog

    groups, references = catalog(store)
    cities = {
        d["id"] + "/" + mode: make_city(store, d, mode, release_id, coverage,
                                      groups[d["id"]], references[d["id"]])
        for d in DIRECTIONS
        for mode in CITY_MODES
    }
    from .insights import enrich

    observed = enrich(store, cities)
    warnings = store.get("modelWarnings", [])
    if observed is not None and observed < len({t["id"] for c in cities.values() for t in c["technologies"]}):
        warnings.append(dict(stage="insights", message="Для части тем нет свежего среза OpenAlex Awards и FWCI."))
    manifest = dict(
        contractVersion=1,
        releaseId=release_id,
        generatedAt=now(),
        metricVersion=VERSION,
        analysisGeneration=analysis["generation"],
        warnings=warnings,
        referenceYear=store.get("referenceYear"),
        directions=[
            dict(
                id=d["id"],
                name=d["name"],
                coverage=coverage[d["id"]],
                counts={
                    mode: len(cities[d["id"] + "/" + mode]["technologies"]) for mode in CITY_MODES
                },
            )
            for d in DIRECTIONS
        ],
    )
    # Build immutable search records in the same release before changing latest.
    records = [
        dict(
            id=t["id"],
            directionId=d["id"],
            mode=mode,
            name=t["name"],
            originalName=t["originalName"],
            description=t["description"],
            score=t["score"],
        )
        for d in DIRECTIONS
        for mode in CITY_MODES
        for t in cities[d["id"] + "/" + mode]["technologies"]
    ]
    atomic_json(store.path / "releases" / release_id / "search.json", records)
    from .search import build_release_index

    build_release_index(store.path / "releases" / release_id, records, store.path / "vectors.npz")
    store.publish(manifest, cities)
    atomic_json(
        store.path / "status.json",
        dict(
            stage="ready",
            releaseId=release_id,
            updatedAt=now(),
            coverage=coverage,
            warnings=warnings,
            workCount=store.connection.execute("select count(*) from works").fetchone()[0],
        ),
    )
    print(f"PUBLISHED {release_id}: {len(records)} city buildings", flush=True)
    return manifest


def run(total=2000, data=DATA, texts=True, embeddings=True):
    with PipelineLock(Path(data) / "pipeline.lock"):
        store = Store(data)
        try:
            api = OpenAlex(Path(data) / "openalex-cache", max_cost=0.9)
            refresh = date.today().isoformat()
            collect(store, api, total, date.today().year, refresh)
            build(store, api, date.today().year, refresh)
            warnings = []
            from .observations import collect as collect_observations

            try:
                collect_observations(store, api)
            except (OpenAlexError, OSError, ValueError, KeyError) as exc:
                warnings.append(dict(stage="observations", error=type(exc).__name__,
                                     message="Сбор дополнительных метрик прерван. Сохранены базовые показатели."))
            if embeddings:
                from .search import build_embeddings

                try:
                    build_embeddings(store)
                except Exception as exc:
                    warnings.append(
                        dict(
                            stage="embeddings",
                            error=type(exc).__name__,
                            message="Векторный индекс не обновлён; полнотекстовый поиск доступен.",
                        )
                    )
            if texts:
                from .narratives import generate_narratives

                try:
                    generate_narratives(store)
                except Exception as exc:
                    warnings.append(
                        dict(
                            stage="qwen",
                            error=type(exc).__name__,
                            message="Часть описаний не подготовлена; исходные названия и статистика доступны.",
                        )
                    )
            store.put("modelWarnings", warnings)
            return publish(store)
        except Exception as exc:
            atomic_json(
                Path(data) / "status.json",
                dict(
                    stage="error",
                    error=str(exc) if isinstance(exc, (OpenAlexError, RuntimeError)) else type(exc).__name__,
                    updatedAt=now(),
                ),
            )
            raise
        finally:
            store.close()
