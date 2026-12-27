"""Download a resumable, topic-filtered OpenAlex archive without publishing cities."""
import argparse
from contextlib import ExitStack, contextmanager
from concurrent.futures import ThreadPoolExecutor
from itertools import zip_longest
import json
from pathlib import Path
import shutil
import sqlite3
import time

from .config import DATA
from .openalex import OpenAlex, OpenAlexError, eligible_work
from .pipeline import PipelineLock, SELECT
from .specialization import catalog
from .store import Store

GB = 1_000_000_000


def initialize(db, groups, years):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS jobs (
            topic TEXT PRIMARY KEY, direction TEXT NOT NULL, years TEXT NOT NULL,
            cursor TEXT, pages INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS works (
            id TEXT PRIMARY KEY, topic TEXT NOT NULL, year INTEGER NOT NULL, payload TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS works_topic_year ON works(topic, year);
    """)
    saved = db.execute("SELECT DISTINCT years FROM jobs").fetchall()
    if saved and saved != [(years,)]:
        raise ValueError("Архив уже использует другой период. Укажите его или выберите новый файл.")
    if not saved:
        ordered = zip_longest(*[sorted(topics, key=lambda t: -t['sampleCount'])
                               for topics in groups.values()])
        lookup = {topic['id']: direction for direction, topics in groups.items() for topic in topics}
        with db:
            db.executemany("INSERT INTO jobs(topic,direction,years,cursor) VALUES(?,?,?,'*')",
                           ((t['id'], lookup[t['id']], years) for row in ordered for t in row if t))


def fetch(api, job):
    topic, years, cursor = job
    page = api.get('works', dict(
        filter=f'primary_topic.id:{topic},publication_year:{years},is_retracted:false,type:article|preprint|conference-paper',
        per_page=100, cursor=cursor, select=SELECT))
    rows = []
    for work in page['results']:
        if eligible_work(work) and work['primary_topic']['id'].rsplit('/', 1)[-1] == topic:
            rows.append((work['id'], topic, work['publication_year'],
                         json.dumps(work, ensure_ascii=False, separators=(',', ':'))))
    following = page['meta'].get('next_cursor') if page['results'] else None
    if following == cursor:
        raise RuntimeError(f'OpenAlex вернул повтор курсора для {topic}')
    return rows, following


def download(db, api, path, target):
    total_pages = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        while path.stat().st_size < target:
            if shutil.disk_usage(path.parent).free < 3 * GB:
                raise RuntimeError('На диске осталось меньше 3 ГБ')
            jobs = db.execute("""SELECT topic, years, cursor FROM jobs
                                 WHERE cursor IS NOT NULL ORDER BY pages, rowid LIMIT 8""").fetchall()
            if not jobs:
                print('Все запросы по выбранным темам и годам завершены.', flush=True)
                return
            futures = [pool.submit(fetch, api, job) for job in jobs]
            limited = None
            for job, future in zip(jobs, futures):
                try:
                    rows, following = future.result()
                except OpenAlexError as exc:
                    limited = exc
                    continue
                with db:
                    db.executemany("INSERT OR IGNORE INTO works VALUES(?,?,?,?)", rows)
                    db.execute("UPDATE jobs SET cursor=?, pages=pages+1 WHERE topic=?", (following, job[0]))
                total_pages += 1
            if limited:
                print(f'Загрузка приостановлена: {limited}', flush=True)
                return False
            if total_pages % 80 == 0:
                print(f'{path.stat().st_size/GB:.3f} ГБ · {total_pages} страниц за запуск', flush=True)
        print(f'Цель достигнута: {path.stat().st_size/GB:.3f} ГБ', flush=True)


@contextmanager
def archive_lock(path, wait):
    with ExitStack() as stack:
        while True:
            try:
                stack.enter_context(PipelineLock(path))
                break
            except RuntimeError:
                if not wait:
                    raise
                print('Ожидание завершения текущей загрузки.', flush=True)
                time.sleep(60)
        yield


def daily_budget(api, budget):
    limits = api.get('rate-limit')['rate_limit']
    api.spent = 0
    api.max_cost = min(budget, max(0, limits['daily_remaining_usd']-.03))
    return limits


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--gb', type=float, default=15)
    parser.add_argument('--budget', type=float, default=.65)
    parser.add_argument('--continue-daily', action='store_true')
    parser.add_argument('--years', default='2022-2026')
    parser.add_argument('--output', type=Path, default=DATA/'openalex-corpus.sqlite')
    args = parser.parse_args()
    if not 0 < args.gb <= 100 or not 0 < args.budget <= .85:
        parser.error('gb должен быть в диапазоне (0, 100], budget в диапазоне (0, 0.85]')
    parts = args.years.split('-')
    if len(parts) != 2 or not all(p.isdecimal() and len(p) == 4 for p in parts) or parts[0] > parts[1]:
        parser.error('Период указывается в виде YYYY-YYYY')
    path = args.output.resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    if path == (DATA/'researchworld.sqlite').resolve():
        parser.error('Выберите отдельный файл для архива')
    with archive_lock(path.with_suffix(path.suffix+'.lock'), args.continue_daily):
        api = OpenAlex(DATA/'openalex-cache', max_cost=args.budget)
        store = Store(DATA)
        try:
            groups, _ = catalog(store)
        finally:
            store.close()
        db = sqlite3.connect(path)
        try:
            initialize(db, groups, args.years)
            count = db.execute('SELECT count(*) FROM jobs').fetchone()[0]
            print(f'Архив · {count} тем · цель {args.gb:g} ГБ', flush=True)
            while True:
                started = time.time()
                limits = daily_budget(api, args.budget)
                if api.max_cost >= .0008 and download(db, api, path, args.gb*GB) is not False:
                    break
                if not args.continue_daily:
                    break
                # Network errors get a later retry as well. Pending pages are untouched.
                wait = max(60, limits['resets_in_seconds'] - int(time.time() - started) + 60)
                print(f'Следующая попытка после сброса лимита {limits["resets_at"]}', flush=True)
                time.sleep(wait)
            print(f'{db.execute("SELECT count(*) FROM works").fetchone()[0]:,} записей · '
                  f'{path.stat().st_size/GB:.3f} ГБ', flush=True)
        finally:
            db.close()


if __name__ == '__main__':
    main()
