"""Refresh Russian public vacancy aggregates. Do not store contact data."""
from datetime import date
from statistics import median
from urllib.parse import urlencode

import requests

from .config import DATA
from .external import load_external, validate
from .store import atomic_json

QUERIES = {
    'T13904': 'искусственный интеллект',
    'T10320': 'нейронные сети',
    'T10648': 'виртуальная реальность',
    'T10768': 'электромобиль',
    'T10203': 'рекомендательные системы',
    'T10682': 'квантовые вычисления',
}


def url(phrase):
    return 'https://opendata.trudvsem.ru/api/v1/vacancies?' + urlencode(dict(text=phrase, limit=50))


def summarize(phrase, response, day):
    if str(response['status']) != '200':
        raise ValueError('API status')
    vacancies = [item['vacancy'] for item in response['results'].get('vacancies', [])]
    common = dict(source='Работа России', period=day, observedAt=day, url=url(phrase),
                  confidence='Поисковый запрос', scope=f'Россия · поиск «{phrase}» по объявлениям')
    metrics = dict(vacancies=dict(common, unit='вакансий', value=response['meta']['total']))
    floors = [v['salary_min'] for v in vacancies if v.get('currency') == '«руб.»' and (v.get('salary_min') or 0)>0]
    if floors:
        metrics['salary'] = dict(common, unit='RUB', value=median(floors),
                                 scope=common['scope'] + f' · медиана нижних границ, {len(floors)} из первых {len(vacancies)}. Без поправки на занятость и налоги.')
    for key, row in metrics.items():
        validate(key, row)
    return metrics


def refresh(fetch, day, path=DATA/'external.json'):
    data = load_external(path)
    for key, phrase in QUERIES.items():
        try:
            metrics = summarize(phrase, fetch(key, phrase), day)
        except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
            print(key, type(exc).__name__)
            continue
        target = data.setdefault(key, {})
        target.pop('salary', None)
        target.update(metrics)
        print(key, metrics['vacancies']['value'])
    atomic_json(path, data)


if __name__ == '__main__':
    def get(key, phrase):
        r = requests.get(url(phrase), timeout=(10, 65))
        r.raise_for_status()
        return r.json()

    refresh(get, date.today().isoformat())
