import unittest

from researchworld.config import BY_ID
from researchworld.specialization import SUBJECTS, specialize


class SpecializationTests(unittest.TestCase):
    def test_dictionary_covers_catalog(self):
        self.assertEqual(set(SUBJECTS), set(BY_ID))

    def test_method_mention_does_not_make_a_topic_relevant(self):
        topic = dict(id='T1', originalName='Plant Stress and Agriculture', sampleCount=28)
        result = specialize({'robotics': [topic], 'agricultural-technologies': [dict(topic,sampleCount=6)]})
        self.assertFalse(result['robotics'])
        self.assertEqual(result['agricultural-technologies'][0]['sampleCount'], 6)

    def test_one_owner_independent_of_iteration_order(self):
        topic = dict(id='T2', originalName='Machine Learning for Robotics', sampleCount=12)
        for count in (12, 19):
            groups = {'artificial-intelligence':[topic], 'robotics':[dict(topic,sampleCount=count)]}
            result = specialize(groups)
            self.assertEqual(sum(map(len,result.values())), 1)
            self.assertEqual(result, specialize(dict(reversed(list(groups.items())))))
            if count > 12:
                self.assertTrue(result['robotics'])
