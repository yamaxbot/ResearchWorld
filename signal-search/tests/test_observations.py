import unittest
from researchworld.observations import summarize, grants


class Observations(unittest.TestCase):
    def test_missing_fwci_is_not_zero(self):
        self.assertEqual(summarize([{'fwci': None}, {'fwci': 0}, {'fwci': 2}]), (1, 2))
        self.assertEqual(summarize([]), (None, 0))

    def test_grant_scope_and_missing_period(self):
        row = dict(id='G1', primary_topic={'id':'https://openalex.org/T1'}, start_year=2025, amount_usd=10)
        result = grants([row, row, dict(row, id='G2',amount_usd=None)],2025)
        self.assertEqual(result['T1']['value'],10)
        self.assertNotIn('previous', result['T1'])
        self.assertNotIn('T1', grants([dict(row,start_year=2024)],2025))
