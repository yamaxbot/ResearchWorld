import gzip
import hashlib
import json
import os
import re
import threading
import time

import requests

from .config import load_env


class OpenAlexError(RuntimeError):
    pass


def abstract_text(index):
    if not isinstance(index, dict):
        return ""
    words = [(pos, word) for word, positions in index.items() for pos in positions if isinstance(pos, int)]
    return " ".join(word for _, word in sorted(words))


def eligible_work(work):
    # This application only indexes technology observations, not cryptanalytic research.
    text = " ".join(
        [work.get("title") or "", (work.get("primary_topic") or {}).get("display_name", "")]
    ).lower()
    excluded = re.search(
        r"cryptanaly|cryptographic attack|break(?:ing)? (?:rsa|aes|encryption)|integer factori[sz]|discrete logarithm|shor.s algorithm",
        text,
    )
    return bool(
        work.get("id")
        and work.get("title")
        and work.get("primary_topic")
        and not work.get("is_retracted")
        and not excluded
    )


class OpenAlex:
    def __init__(self, cache, max_cost=0.75):
        load_env()
        self.key = os.environ.get("OPENALEX_API_KEY", "")
        if not self.key:
            raise OpenAlexError("OPENALEX_API_KEY отсутствует в .env")
        self.cache = cache
        self.cache.mkdir(parents=True, exist_ok=True)
        self.max_cost = max_cost
        self.spent = 0.0
        self.lock = threading.Lock()
        self.last_request = 0.0

    def get(self, endpoint, params=None, cache_tag=None, legacy_cache_tag=None):
        params = dict(params or {})
        digest = hashlib.sha256(
            json.dumps([endpoint, params, cache_tag], sort_keys=True).encode()
        ).hexdigest()
        path = self.cache / (digest + ".json.gz")
        if legacy_cache_tag is not None and not path.exists():
            old_digest = hashlib.sha256(
                json.dumps([endpoint, params, legacy_cache_tag], sort_keys=True).encode()
            ).hexdigest()
            old = self.cache / (old_digest + ".json.gz")
            if old.exists():
                # Bootstrap cache migration; immutable responses can share the same disk data.
                try:
                    os.link(old, path)
                except FileExistsError:
                    pass
        if cache_tag is not None and path.exists():
            with gzip.open(path, "rt", encoding="utf-8") as f:
                return json.load(f)
        estimate = (
            0
            if endpoint == "rate-limit" or endpoint.startswith("topics/")
            else (0.001 if "search" in params else 0.0001)
        )
        for attempt in range(5):
            with self.lock:
                if self.spent + estimate > self.max_cost:
                    raise OpenAlexError("Достигнут заданный бюджет запуска; повторите позже, кэш сохранён")
                delay = max(0, 0.12 - (time.monotonic() - self.last_request))
                if delay:
                    time.sleep(delay)
                self.last_request = time.monotonic()
                self.spent += estimate
            try:
                response = requests.get(
                    "https://api.openalex.org/" + endpoint,
                    params=params,
                    headers={"Authorization": "Bearer " + self.key},
                    timeout=(10, 70),
                )
            except requests.RequestException:
                if attempt == 4:
                    raise OpenAlexError("Сетевая ошибка OpenAlex; ключ и URL скрыты") from None
                time.sleep(2**attempt)
                continue
            if response.status_code == 429:
                body = response.json()
                reason = str(body.get("reason", "")) + str(body.get("message", ""))
                if any(term in reason.lower() for term in ["daily", "budget", "credit"]):
                    raise OpenAlexError("Исчерпан дневной бюджет OpenAlex; кэш сохранён")
                time.sleep(min(30, float(response.headers.get("Retry-After", 2**attempt))))
                continue
            if response.status_code >= 500:
                time.sleep(2**attempt)
                continue
            if not response.ok:
                raise OpenAlexError(f"OpenAlex HTTP {response.status_code}; параметры и ключ скрыты")
            data = response.json()
            if cache_tag is not None:
                temporary = path.with_suffix(".tmp")
                with gzip.open(temporary, "wt", encoding="utf-8") as f:
                    json.dump(data, f, ensure_ascii=False)
                temporary.replace(path)
            return data
        raise OpenAlexError("OpenAlex временно недоступен; кэш сохранён")
