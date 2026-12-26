import unittest
from researchworld.jobs import summarize


class JobTests(unittest.TestCase):
    def test_no_vacancies(self):
        result = summarize('test', {'status':'200','meta':{'total':0},'results':{}}, '2026-12-26')
        self.assertEqual(result['vacancies']['value'],0)
        self.assertNotIn('salary', result)

    def test_separate_search_total_from_known_salaries(self):
        vacancies = [{'vacancy':dict(currency='«руб.»', salary_min=x)} for x in (0, 100, 200)]
        r = summarize('test', {'status':'200','meta':{'total':6},'results':{'vacancies':vacancies}}, '2026-12-26')
        self.assertEqual(r['salary']['value'],150)
        self.assertEqual(r['vacancies']['value'],6)
