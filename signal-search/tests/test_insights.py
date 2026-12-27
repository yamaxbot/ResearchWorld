import unittest
from researchworld.insights import profiles, hypotheses


class Insights(unittest.TestCase):
    def test_count_institution_once_per_paper(self):
        org = dict(id='I1', type='company', country_code='RU', display_name='Org')
        authorship = dict(author=dict(id='A1'), institutions=[org, org])
        row = dict(primary_topic=dict(id='T1'), publication_date='2025-12-31', cited_by_count=4,
                   authorships=[authorship, authorship], topics=[dict(id='T1'),dict(id='T2',display_name='B')])
        p = profiles([row, dict(row, publication_date='2026-01-02')], '2026-01-01', {'T1':'A'})['T1']
        self.assertEqual((p['sample'],p['companyCount'],p['authors'],p['cited'],p['hhi']), (1,1,1,1,1))
        self.assertEqual(p['organizations'],[dict(name='Org', count=1)])
        self.assertEqual(p['links'],[dict(id='T2',name='B',count=1)])
        self.assertEqual(profiles([], '2026-01-01', {'T1':'A'})['T1']['hhi'],None)

    def test_hypothesis_requires_evidence(self):
        a = dict(weak=True, popular=False, growth=0)
        p = dict(metrics={}, sample=1, organizationCount=0)
        self.assertFalse(hypotheses(a,p))
        p['metrics']['funding'] = dict(value=100)
        self.assertFalse(hypotheses(a,p))
        p['metrics']['funding']['previous'] = 50
        self.assertEqual(len(hypotheses(a,p)),1)

    def test_economic_pairs_require_same_period(self):
        a = dict(weak=True, popular=False, growth=0)
        trend = dict(value=111, previous=50, period='2025', previousPeriod='2024')
        m = {key: trend.copy() for key in ('patents','investment','public','vacancies')}
        m['specialists'] = dict(value=40, period='2025')
        p = dict(metrics=m, sample=1, organizationCount=0)
        self.assertEqual(len(hypotheses(a,p)),3)
        m['patents']['previousPeriod']='2023'
        m['specialists']['period']='2024'
        self.assertEqual(len(hypotheses(a,p)),1)


    def test_archive_uses_only_requested_topic_and_completed_dates(self):
        import json
        import sqlite3
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from researchworld.insights import archived_profiles

        with TemporaryDirectory() as folder:
            path = Path(folder) / 'archive.sqlite'
            connection = sqlite3.connect(path)
            with connection:
                connection.executescript('CREATE TABLE jobs(topic, years); CREATE TABLE works(topic, year, id, payload);')
                connection.execute("INSERT INTO jobs VALUES ('T1', '2022-2026'), ('T2', '2022-2026')")
                for i, (topic, day) in enumerate([('T1', '2025-01-01'), ('T1', '2026-08-01'), ('T2', '2025-01-01')]):
                    connection.execute('INSERT INTO works VALUES (?,?,?,?)',
                                       (topic, int(day[:4]), i, json.dumps({'publication_date': day, 'cited_by_count': 3})))
            connection.close()
            result = archived_profiles(path, '2026-01-01', {'T1': 'Topic'})
            self.assertEqual(list(result), ['T1'])
            self.assertEqual(result['T1']['sample'], 1)
            self.assertEqual(result['T1']['citations'], 3)
            self.assertEqual(result['T1']['sampleSource'], 'openalex-archive')
