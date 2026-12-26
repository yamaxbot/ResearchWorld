"""Refresh public OpenAlex observations independently of the publication transaction."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from statistics import mean
from urllib.parse import urlencode

from .config import DATA, DIRECTIONS
from .openalex import OpenAlex
from .store import Store, atomic_json, now


def summarize(rows):
    values = [r['fwci'] for r in rows if r.get('fwci') is not None]
    return (round(mean(values), 3) if values else None, len(values))


def award_filter(ids, year):
    return f"primary_topic.id:{ids},start_year:{year-1}-{year},funding_type:grant,amount_usd:>0"


def grants(rows, year):
    groups = defaultdict(lambda: defaultdict(dict))
    for r in rows:
        if r.get('amount_usd') and r.get('primary_topic'):
            key = r['primary_topic']['id'].split('/')[-1]
            groups[key][r['start_year']][r['id']] = r['amount_usd']
    out = {}
    for key, years in groups.items():
        current, previous = years[year], years[year-1]
        if not current:
            continue
        out[key] = dict(value=round(sum(current.values()), 2), unit='USD', source='OpenAlex Awards',
                        url='https://api.openalex.org/awards?filter='+award_filter(key, year),
                        period=str(year), confidence='Неполное покрытие',
                        scope=f'Основная тема · {len(current)} грантов с известной суммой по году начала. Полные бюджеты, не расходы за год.')
        if previous:
            out[key].update(previous=round(sum(previous.values()), 2), previousPeriod=str(year-1))
    return out


def collect(store, client):
    from .specialization import catalog
    groups, _ = catalog(store)
    topics = {t['id']: t['analytics']['windowEnd'] for group in groups.values()
              for t in group}
    if not topics:
        return
    end_text, = set(topics.values())
    end = date.fromisoformat(end_text)
    year = end.year - 1
    result = {key: {'metrics': {}, 'activity': []} for key in sorted(topics)}
    batches = [sorted(topics)[i:i+10] for i in range(0, len(topics), 10)]

    def citation(key):
        params = dict(filter=f'primary_topic.id:{key},publication_year:{year-2}-{year},is_retracted:false',
                      sample=100, seed=42, select='id,fwci', per_page=100)
        rows = client.get('works', params, end_text)['results']
        value, n = summarize(rows)
        if n:
            result[key]['metrics']['fwci'] = dict(
                value=value, unit='×', source='OpenAlex Works', period=f'{year-2}–{year}',
                url='https://api.openalex.org/works?'+urlencode(params),
                confidence='Выборка', scope=f'Среднее FWCI по {n} из {len(rows)} случайных работ с основной темой. 1 соответствует мировому ориентиру.')

    def funding(batch):
        cursor = '*'
        rows = []
        while cursor:
            page = client.get('awards', dict(filter=award_filter('|'.join(batch), year),
                              select='id,primary_topic,start_year,amount_usd', per_page=100, cursor=cursor), end_text)
            rows.extend(page['results'])
            cursor = page['meta'].get('next_cursor') if page['results'] else None
        for key, metric in grants(rows, year).items():
            result[key]['metrics']['funding'] = metric

    def activity(batch):
        def counts(last, days):
            first = last - timedelta(days=days-1)
            query = (f"primary_topic.id:{'|'.join(batch)},is_retracted:false,"
                     f"from_publication_date:{first},to_publication_date:{last}")
            groups = client.get('works', dict(filter=query, group_by='primary_topic.id'), end_text)['group_by']
            return {g['key'].split('/')[-1]: g['count'] for g in groups}
        for days in (90, 180, 365):
            current, previous = counts(end, days), counts(end-timedelta(days=days), days)
            for key in batch:
                result[key]['activity'].append(dict(days=days, count=current.get(key, 0), previous=previous.get(key, 0)))

    with ThreadPoolExecutor(8) as pool:
        tasks = [pool.submit(fn, arg) for fn, args in [(funding, batches), (activity, batches), (citation, result)] for arg in args]
        for i, task in enumerate(tasks):
            task.result()
            if i % 10 == 0:
                print(i, '/', len(tasks), flush=True)
    atomic_json(store.path/'observations.json', dict(asOf=end_text, observedAt=now(), topics=result))


if __name__ == '__main__':
    collect(Store(DATA), OpenAlex(DATA/'openalex-insights', max_cost=0.35))
