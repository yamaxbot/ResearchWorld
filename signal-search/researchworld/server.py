import json
import mimetypes
import os
import re
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from .config import ROOT, DATA, DIRECTIONS, BY_ID


def safe_static_path(url_path):
    decoded = unquote(url_path)
    if "%" in decoded or "\\" in decoded or "\x00" in decoded:
        return None
    parts = decoded.strip("/").split("/")
    if any(p in {".", ".."} or p.startswith(".") for p in parts):
        return None
    allowed = decoded.startswith(("/game/web/", "/models/src/"))
    if not allowed:
        return None
    path = (ROOT / decoded.lstrip("/")).resolve()
    roots = [(ROOT / "game/web").resolve(), (ROOT / "models/src").resolve()]
    if not any(path.is_relative_to(r) for r in roots):
        return None
    if path.is_dir():
        path /= "index.html"
    if path.suffix not in {".html", ".css", ".js", ".json", ".svg", ".png", ".woff2", ".txt"}:
        return None
    return path if path.is_file() else None


def read_json(path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def release_folder(release_id=None):
    for base in (DATA, ROOT / "sample-data"):
        rid = release_id or read_json(base / "latest.json", {}).get("releaseId")
        if not rid or not re.fullmatch(r"rw-[A-Za-z0-9-]+", rid):
            continue
        folder = base / "releases" / rid
        if (folder / "manifest.json").is_file():
            return folder
    return None


class Handler(BaseHTTPRequestHandler):
    server_version = "ResearchWorld/1.0"

    def log_message(self, fmt, *args):
        # Never log query strings, credentials or user search contents.
        pass

    def respond(self, value, status=200, cache=False):
        data = json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "private, max-age=31536000, immutable" if cache else "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        try:
            self.handle_get()
        except ConnectionError:
            pass
        except Exception as exc:
            print("HTTP ERROR", type(exc).__name__, flush=True)
            self.respond(dict(error="Не удалось выполнить запрос"), 500)

    def handle_get(self):
        url = urlsplit(self.path)
        query = parse_qs(url.query)
        path = url.path
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/game/web/")
            self.end_headers()
            return
        if path == "/api/status":
            self.respond(read_json(DATA / "status.json", dict(stage="not_initialized")))
            return
        if path == "/api/catalog":
            folder = release_folder()
            manifest = read_json(folder / "manifest.json") if folder else None
            self.respond(
                manifest
                or dict(
                    releaseId=None,
                    directions=[
                        dict(id=d["id"], name=d["name"], counts=dict(weak=0, popular=0), coverage={})
                        for d in DIRECTIONS
                    ],
                )
            )
            return
        folder = release_folder(query.get("release_id", [None])[0])
        if path.startswith("/api/cities/"):
            parts = path.split("/")
            if len(parts) != 5 or parts[3] not in BY_ID or parts[4] not in {"all", "weak", "popular"}:
                self.respond(dict(error="Город не найден"), 404)
                return
            if not folder:
                self.respond(
                    dict(error="Данные ещё не подготовлены. Запустите обновление.", code="not_ready"), 503
                )
                return
            value = read_json(folder / parts[3] / (parts[4] + ".json"))
            if value is None:
                self.respond(dict(error="Этот режим недоступен в выбранном выпуске"), 404)
                return
            self.respond(value, cache="release_id" in query)
            return
        if path == "/api/search":
            if not folder:
                self.respond(dict(results=[], releaseId=None))
                return
            q = query.get("q", [""])[0]
            direction = query.get("direction", [None])[0]
            mode = query.get("mode", [None])[0]
            if (
                len(q) > 200
                or direction
                and direction not in BY_ID
                or mode
                and mode not in {"all", "weak", "popular"}
            ):
                self.respond(dict(error="Недопустимые параметры поиска"), 400)
                return
            from .search import search, _warm

            semantic = _warm.is_set() and (folder / "vectors.npz").exists()
            diagnostics = {}
            result = search(folder, q, direction, mode, semantic=semantic, diagnostics=diagnostics)
            self.respond(
                dict(
                    results=result,
                    releaseId=folder.name,
                    searchMode="hybrid" if diagnostics.get("semantic") else "lexical",
                )
            )
            return
        file = safe_static_path(path)
        if not file:
            self.respond(dict(error="Не найдено"), 404)
            return
        body = file.read_bytes()
        self.send_response(200)
        mime = (
            "text/javascript"
            if file.suffix == ".js"
            else mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        )
        self.send_header(
            "Content-Type",
            mime + "; charset=utf-8" if mime.startswith(("text/", "application/json")) else mime,
        )
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)


def daily_loop():
    while True:
        latest = read_json(DATA / "latest.json", {})
        published = latest.get("publishedAt")
        age = (
            (datetime.now(timezone.utc) - datetime.fromisoformat(published)).total_seconds()
            if published
            else 86401
        )
        if age >= 86400:
            env = dict(os.environ, PYTHONPATH=str(ROOT / "signal-search"), PYTHONUTF8="1")
            DATA.mkdir(exist_ok=True)
            with open(DATA / "daily.log", "ab") as log:
                subprocess.run(
                    [sys.executable, "-m", "researchworld.cli", "update"],
                    cwd=ROOT,
                    env=env,
                    stdout=log,
                    stderr=log,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            # A failed update waits an hour; it never creates an immediate retry storm.
            time.sleep(3600)
        else:
            time.sleep(min(60, max(1, 86400 - age)))


class LocalHTTPServer(ThreadingHTTPServer):
    request_queue_size = 64
    daemon_threads = True


def serve(port=8124, daily=False):
    from .search import warm_encoder

    threading.Thread(target=warm_encoder, name="search-warmup", daemon=True).start()
    if daily:
        threading.Thread(target=daily_loop, name="daily-update", daemon=True).start()
    print(f"ResearchWorld http://127.0.0.1:{port}/game/web/ daily={daily}", flush=True)
    LocalHTTPServer(("127.0.0.1", port), Handler).serve_forever()
