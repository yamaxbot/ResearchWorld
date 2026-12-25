import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path


def now():
    return datetime.now(timezone.utc).isoformat()


def atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    try:
        temporary.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(self.path / "researchworld.sqlite", timeout=30)
        self.connection.row_factory = sqlite3.Row
        self.connection.executescript(
            """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS works(id TEXT PRIMARY KEY, title TEXT, abstract TEXT, year INTEGER, payload TEXT);
            CREATE TABLE IF NOT EXISTS memberships(direction TEXT, work_id TEXT, PRIMARY KEY(direction,work_id));
            CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE IF NOT EXISTS plots(direction TEXT, topic TEXT, slot INTEGER, PRIMARY KEY(direction,topic), UNIQUE(direction,slot));
            CREATE VIRTUAL TABLE IF NOT EXISTS technologies_fts USING fts5(id UNINDEXED, direction UNINDEXED, mode UNINDEXED, title, description);
        """
        )

    def save_works(self, direction, works):
        from .openalex import abstract_text

        with self.connection:
            for w in works:
                self.connection.execute(
                    "INSERT OR REPLACE INTO works VALUES(?,?,?,?,?)",
                    (
                        w["id"],
                        w.get("title", ""),
                        abstract_text(w.get("abstract_inverted_index")),
                        w.get("publication_year"),
                        json.dumps(w, ensure_ascii=False),
                    ),
                )
                self.connection.execute("INSERT OR IGNORE INTO memberships VALUES(?,?)", (direction, w["id"]))

    def works(self, direction):
        return [
            json.loads(row[0])
            for row in self.connection.execute(
                "SELECT payload FROM works JOIN memberships ON work_id=id WHERE direction=? ORDER BY id",
                (direction,),
            )
        ]

    def get(self, key, default=None):
        row = self.connection.execute("SELECT value FROM state WHERE key=?", (key,)).fetchone()
        return json.loads(row[0]) if row else default

    def put(self, key, value):
        with self.connection:
            self.connection.execute(
                "INSERT OR REPLACE INTO state VALUES(?,?)", (key, json.dumps(value, ensure_ascii=False))
            )

    def put_many(self, values):
        with self.connection:
            self.connection.executemany(
                "INSERT OR REPLACE INTO state VALUES(?,?)",
                [(key, json.dumps(value, ensure_ascii=False)) for key, value in values.items()],
            )

    def slot(self, direction, topic):
        row = self.connection.execute(
            "SELECT slot FROM plots WHERE direction=? AND topic=?", (direction, topic)
        ).fetchone()
        if row:
            return row[0]
        slot = self.connection.execute(
            "SELECT coalesce(max(slot),-1)+1 FROM plots WHERE direction=?", (direction,)
        ).fetchone()[0]
        with self.connection:
            self.connection.execute("INSERT INTO plots VALUES(?,?,?)", (direction, topic, slot))
        return slot

    def latest(self):
        path = self.path / "latest.json"
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def publish(self, manifest, cities):
        release_id = manifest["releaseId"]
        folder = self.path / "releases" / release_id
        for key, city in cities.items():
            atomic_json(folder / (key + ".json"), city)
        atomic_json(folder / "manifest.json", manifest)
        atomic_json(self.path / "latest.json", {"releaseId": release_id, "publishedAt": now()})

    def close(self):
        self.connection.close()
