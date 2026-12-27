"""Immutable lexical + multilingual vector index; no remote calls at search time."""

import hashlib
import json
import os
import re
import sqlite3
import threading
import logging
from functools import lru_cache
from pathlib import Path

from .config import DIRECTIONS

MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
_encoder_lock = threading.Lock()
_warm = threading.Event()
_warm_started = False
QUERY_ALIASES = {
    "объясним": "explainable artificial intelligence xai",
    "нейроинтерфейс": "brain computer interface EEG",
    "аккумулятор": "battery batteries energy storage",
    "робот": "robot robotics manipulation",
    "языковы": "large language models LLM",
    "квантов": "quantum computing sensing",
}


@lru_cache(maxsize=1)
def encoder():
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(
        os.environ.get("RW_EMBEDDING_MODEL", MODEL), device="cpu", local_files_only=True
    )


def warm_encoder():
    """Cold loading never holds up a user's first query; FTS stays immediately usable."""
    global _warm_started
    with _encoder_lock:
        if _warm_started:
            return
        _warm_started = True
    try:
        encoder().encode(["technology"], normalize_embeddings=True, show_progress_bar=False)
        _warm.set()
    except Exception as exc:
        logging.warning(
            "Semantic encoder unavailable (%s); lexical search remains available", type(exc).__name__
        )


def build_embeddings(store):
    import numpy as np
    import torch
    from sentence_transformers import SentenceTransformer

    model_name = os.environ.get("RW_EMBEDDING_MODEL", MODEL)
    topics = {}
    for d in DIRECTIONS:
        for t in store.get("topics:" + d["id"], []):
            topics.setdefault(t["id"], t)
    ids = sorted(topics)
    if not ids:
        return
    texts = [
        topics[tid]["originalName"] + ". " + " ".join(e["title"] for e in topics[tid]["evidence"][:3])
        for tid in ids
    ]
    fingerprint = hashlib.sha256(json.dumps([model_name, texts]).encode()).hexdigest()
    if store.get("embeddingFingerprint") == fingerprint and (store.path / "vectors.npz").exists():
        return
    model = SentenceTransformer(
        model_name, device="cuda" if torch.cuda.is_available() else "cpu", local_files_only=True
    )
    vectors = model.encode(texts, normalize_embeddings=True, batch_size=64, show_progress_bar=False)
    with open(store.path / "vectors.tmp", "wb") as f:
        np.savez_compressed(
            f,
            ids=np.asarray(ids),
            vectors=np.asarray(vectors, dtype=np.float32),
            model=np.asarray(model_name),
        )
    (store.path / "vectors.tmp").replace(store.path / "vectors.npz")
    store.put("embeddingFingerprint", fingerprint)
    del model
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    print(f"INDEX {len(ids)} topic vectors, {model_name}", flush=True)


def build_release_index(folder, records, vectors_path):
    import shutil

    db = sqlite3.connect(folder / "search.sqlite")
    try:
        db.execute(
            "CREATE VIRTUAL TABLE entries USING fts5(id UNINDEXED, direction UNINDEXED, mode UNINDEXED, name, original, description)"
        )
        db.executemany(
            "INSERT INTO entries VALUES(?,?,?,?,?,?)",
            [
                (r["id"], r["directionId"], r["mode"], r["name"], r["originalName"], r["description"])
                for r in records
            ],
        )
        db.commit()
    finally:
        db.close()
    if vectors_path.exists():
        shutil.copyfile(vectors_path, folder / "vectors.npz")


@lru_cache(maxsize=8)
def load_records(folder):
    return json.loads((Path(folder) / "search.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=3)
def load_vectors(folder):
    import numpy as np

    path = Path(folder) / "vectors.npz"
    if not path.exists():
        return None
    with np.load(path, allow_pickle=False) as data:
        return list(data["ids"]), data["vectors"].copy(), str(data["model"])


def search(folder, query, direction=None, mode=None, limit=30, semantic=True, diagnostics=None):
    if diagnostics is not None:
        diagnostics["semantic"] = False
    folder = Path(folder)
    all_records = load_records(str(folder))
    if mode is None and any(r['mode'] == 'all' for r in all_records):
        mode = 'all'
    records = [
        r
        for r in all_records
        if (not direction or r["directionId"] == direction) and (not mode or r["mode"] == mode)
    ]
    query = query + " " + " ".join(value for stem, value in QUERY_ALIASES.items() if stem in query.lower())
    terms = re.findall(r"[^\W_]+", query.lower(), re.UNICODE)[:12]
    if not terms:
        return sorted(records, key=lambda r: -r["score"])[:limit]
    ranked = {}
    db = sqlite3.connect(folder / "search.sqlite")
    try:
        match = " OR ".join('"' + term + '"*' for term in terms)
        where, values = ["entries MATCH ?"], [match]
        if direction:
            where.append("direction=?")
            values.append(direction)
        if mode:
            where.append("mode=?")
            values.append(mode)
        rows = db.execute(
            "SELECT id,direction,mode,bm25(entries) FROM entries WHERE "
            + " AND ".join(where)
            + " ORDER BY bm25(entries) LIMIT 300",
            values,
        ).fetchall()
        for i, row in enumerate(rows):
            ranked[tuple(row[:3])] = 1 / (30 + i)
    finally:
        db.close()
    try:
        vectors = load_vectors(str(folder)) if semantic else None
        if vectors:
            ids, matrix, model_name = vectors
            if model_name == os.environ.get("RW_EMBEDDING_MODEL", MODEL):
                with _encoder_lock:
                    q = encoder().encode([query], normalize_embeddings=True, show_progress_bar=False)[0]
                similarities = matrix @ q
                if diagnostics is not None:
                    diagnostics["semantic"] = True
                by_id = dict(zip(ids, similarities.tolist()))
                semantic_order = sorted(records, key=lambda r: -by_id.get(r["id"], -1))
                for i, record in enumerate(semantic_order):
                    if by_id.get(record["id"], -1) < 0.18:
                        continue
                    key = (record["id"], record["directionId"], record["mode"])
                    ranked[key] = ranked.get(key, 0) + 1 / (30 + i)
    except Exception as exc:
        logging.warning("Semantic search unavailable (%s); returning lexical matches", type(exc).__name__)
    return sorted(
        [
            dict(r, searchScore=ranked[(r["id"], r["directionId"], r["mode"])])
            for r in records
            if (r["id"], r["directionId"], r["mode"]) in ranked
        ],
        key=lambda r: -r["searchScore"],
    )[:limit]
