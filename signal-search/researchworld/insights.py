"""Release-time, offline enrichment. Never alters the original rankings."""
import json
import math
import sqlite3
from contextlib import closing
from collections import Counter, defaultdict
from statistics import pstdev
from pathlib import Path


def profiles(rows, end, names):
    grouped = defaultdict(list)
    for row in rows:
        topic = (row.get('primary_topic') or {}).get('id', '').split('/')[-1]
        if topic in names and row.get('publication_date') and row['publication_date'] <= end:
            grouped[topic].append(row)
    return {key: profile(key, grouped[key], names) for key in names}


def profile(key, rows, names):
    authors, companies = set(), set()
    organizations, countries, links = Counter(), Counter(), Counter()
    labels = {}
    sample = cited = citations = 0
    for row in rows:
        n = row.get('cited_by_count') or 0
        sample += 1
        cited += n > 0
        citations += n
        orgs, codes, related = set(), set(), set()
        for a in row.get('authorships') or []:
            author = (a.get('author') or {}).get('id')
            if author:
                authors.add(author)
            for org in a.get('institutions') or []:
                if org.get('country_code'):
                    codes.add(org['country_code'])
                if not org.get('id'):
                    continue
                uid = org['id']
                orgs.add(uid)
                labels[uid] = org.get('display_name') or uid
                if org.get('type') == 'company':
                    companies.add(uid)
        for t in row.get('topics') or []:
            uid = t['id'].split('/')[-1]
            if uid != key:
                related.add(uid)
                labels[uid] = names.get(uid) or t.get('display_name') or uid
        organizations.update(sorted(orgs))
        countries.update(sorted(codes))
        links.update(sorted(related))
    total = sum(organizations.values())
    return dict(sample=sample, cited=cited, citations=citations,
                authors=len(authors), companyCount=len(companies),
                countryCount=len(countries), organizationCount=len(organizations),
                countries=[dict(name=k, count=v) for k,v in countries.most_common(8)],
                organizations=[dict(name=labels[k], count=v) for k,v in organizations.most_common(8)],
                hhi=round(sum((n/total)**2 for n in organizations.values()), 5) if total else None,
                links=[dict(id=k, name=labels[k], count=v) for k,v in links.most_common(12)])


def hypotheses(a, p):
    m = p['metrics']
    signals = []

    def ratio(key):
        metric = m.get(key, {})
        if metric.get('previous', 0) > 0:
            return metric['value'] / metric['previous']
        return None

    def paired(first, second):
        return first in m and second in m and m[first]['period'] == m[second]['period']

    def add(title, reason):
        signals.append(dict(title=title, reason=reason))

    funding = ratio('funding')
    if a['weak'] and funding is not None and funding >= 1.5:
        add('Новая точка роста', f'Слабый сигнал, сумма известных грантов выросла на {(funding-1)*100:.0f}%.')
    if a['weak'] and m.get('fwci', {}).get('value', 0) >= 2:
        add('Заметное влияние', 'Слабый сигнал, средний FWCI выборки не ниже 2. Стоит проверить отдельные работы.')
    if (paired('patents', 'investment') and (ratio('patents') or 0) > 1 and (ratio('investment') or 0) > 1
            and m['patents'].get('previousPeriod') == m['investment'].get('previousPeriod')):
        add('Возможная коммерциализация', 'Число патентов и объём инвестиций одновременно выросли.')
    if a['popular'] and funding is not None and funding <= .75:
        add('Возможное охлаждение', f'Тема популярна, сумма известных грантов упала на {(1-funding)*100:.0f}%. Проверьте полноту реестра.')
    if (paired('vacancies', 'specialists') and m['vacancies']['value'] >= 100
            and m['vacancies']['value'] > 2*m['specialists']['value']):
        add('Возможен дефицит кадров', 'Вакансий не менее 100 и более чем вдвое больше числа специалистов. Сверьте охват.')
    if a['growth'] >= math.log2(1.5) and p['sample'] >= 10 and 0 < p['organizationCount'] <= 5:
        add('Ниша для проверки', 'Рост от 50%, в выборке от 10 работ участвуют не более пяти организаций.')
    if a['weak'] and (ratio('public') or 0) >= 2:
        add('Всплеск внимания', 'Слабый научный сигнал, показатель общественного интереса вырос минимум вдвое.')
    return signals


def archived_profiles(path, end, names):
    if not path.is_file():
        return {}
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True)) as db:
        with db:
            db.execute('BEGIN')
            years = dict(db.execute('SELECT topic,years FROM jobs'))
            result = {}
            for key in sorted(names.keys() & years.keys()):
                records = db.execute('SELECT payload FROM works WHERE topic=? ORDER BY year,id', (key,))
                rows = (json.loads(row[0]) for row in records)
                stats = profile(key, (r for r in rows if r.get('publication_date') and
                                      r['publication_date'] <= end), names)
                if stats['sample']:
                    result[key] = dict(stats, sampleSource='openalex-archive', sampleYears=years[key])
            return result


def enrich(store, cities):
    from .external import load_external

    techs = [t for city in cities.values() for t in city['technologies']]
    if not techs:
        return
    names = {t['id']: t['name'] for t in techs}
    end, = {t['analytics']['windowEnd'] for t in techs}
    path = store.path/'observations.json'
    snapshot = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    observations = snapshot.get('topics', {}) if snapshot.get('asOf') == end else {}
    external = load_external(Path(__file__).with_name('reports.json'))
    for key, measurements in load_external(store.path/'external.json').items():
        external.setdefault(key, {}).update(measurements)
    rows = store.connection.execute('SELECT payload FROM works ORDER BY id')
    samples = profiles((json.loads(r[0]) for r in rows), end, names)
    samples.update(archived_profiles(store.path/'openalex-corpus.sqlite', end, names))
    for t in techs:
        key, a = t['id'], t['analytics']
        obs = observations.get(key, {})
        counts = [w['count'] for w in a['windows']]
        rates = [math.log2((x+1)/(y+1)) for x,y in zip(counts, counts[1:])]
        metrics = {k: dict(v, observedAt=snapshot['observedAt'][:10])
                   for k, v in obs.get('metrics', {}).items()}
        metrics.update(external.get(key, {}))
        p = dict(samples[key], asOf=end, metrics=metrics, activity=obs.get('activity', []),
                 observedAt=snapshot.get('observedAt') if obs else None,
                 volatility=round(pstdev(rates), 3) if len(rates)>1 else None)
        p['signals'] = hypotheses(a, p)
        t['insights'] = p
    return len(observations.keys() & names.keys())
