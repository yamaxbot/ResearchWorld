"""Keep one eligible, topically supported placement per OpenAlex primary topic."""
import re

# Explicit subject vocabulary. A hit in a paper alone is insufficient:
# broad full-text queries routinely return papers that only use a method.
SUBJECTS = {
    'artificial-intelligence': r'artificial intelligence|\bAI\b|machine learning|neural network|deep learning|language model|gradient optim|computer vision|image (recognition|segmentation|classification)|domain adaptation|few-shot|reinforcement learning|anomaly detection|recommender|natural language|text recognition|sentiment analysis|image fusion|learning algorithm',
    'robotics': r'robot|manipulator|autonomous navigation|mechatronic|exoskeleton',
    'quantum-technologies': r'quantum|qubit|entangle|superconduct|photon|spintron|topological material',
    'computing-technologies': r'computing|processor|software engineering|embedded system|data visualiz|data mining|computer architecture|parallel|database|information retrieval|programming|distributed system|hardware|circuit|semiconductor|fpga',
    'information-security': r'security|malware|intrusion|privacy|phishing|cyber|authentication|encryption|cryptograph|spam|adversarial',
    'energy': r'energy|solar|photovoltaic|batter|power system|electric power|electricity|wind turbine|supercapacitor|fuel cell|hydrogen|electroly|power grid',
    'biotechnology': r'genom|genetic|gene |crispr|protein|biotech|biomol|microb|microorganism|enzyme|bacter|antimicrobial|bioprocess|cellular|stem cell|drug discovery|rna\b|dna\b|bioinform|fermentation|biosens|biopolymer',
    'medical-technologies': r'medic|clinical|surg|health|diagnos|therapy|disease|cancer|tumor|patient|cardi|diabet|rehabilitat|ecg|heart rate|treatment|radiol|imaging|ultrasound|drug |hospit|prosthe|dental|infection',
    'space-technologies': r'astron|satellite|space plasma|space exploration|spacecraft|aerospace|planet|cosmic|cosmolog|ionosphere|solar wind|remote sensing|galax|stellar|lunar|black hole|astrophys|earth observation|gravitational',
    'transport-technologies': r'vehicle|transport|traffic|aviation|railway|automotive|driving|road |mobility|navigation|logistics|aircraft|maritime',
    'telecommunications': r'communication system|telecom|wireless|antenna|radio frequency|millimeter-wave|5g|6g|optical fiber|optical communication|iot\b|internet of things|sensor network|mobile network|network routing|network protocol|signal processing',
    'materials-and-nanotechnology': r'material|nano|thin film|alloy|coating|polymer|composite|metasurface|graphene|membrane|ceramic|crystal|catalyst|corrosion|adsorp|fabrication',
    'industrial-technologies': r'industr|manufactur|3d print|production system|supply chain|machin(ing|ery)|digital twin|process control|automation|fault diagno|maintenance|quality control|topology optimization|weld|factory',
    'environmental-technologies': r'environment|stormwater|climate|waste|recycl|water treatment|pollut|sustainab|biodiversity|ecolog|emission|ecosystem|hydrolog|drought|flood|air quality|soil erosion|water quality|carbon |conservation',
    'agricultural-technologies': r'agricultur|farm|soil|\bplant |crop|livestock|ruminant|animal nutrition|food|dairy|irrigat|aquacultur|pest |fruit|seed |forestry|rice |wheat',
    'neurotechnologies': r'neuro|brain|cognitive|eeg|fmri|transcranial|stroke|epilep|alzheimer|parkinson|cortical|autism|nervous system',
    'financial-technologies': r'financ|bank|credit|stock |trading|market dynamics|blockchain|cryptocurrenc|payment|monetary|investment|insurance|fintech|bitcoin',
    'educational-technologies': r'educat|teaching|pedagog|student|learning analytics|online learning|e-learning|curricul|classroom|school|literacy|instructional',
    'immersive-technologies': r'virtual reality|augmented reality|mixed reality|immersive|visual perception|computer graphics|3d shape|human-technology interaction|human-computer interaction|metaverse|haptic|virtual environment|virtual world|activity recognition|video gam|motion capture',
    'construction-and-urban-technologies': r'urban|seismic performance|construction|smart cit|building|concrete|civil engineer|architectural|housing|structural health|structural engineering|infrastructure|bridge |city planning|cities|pavement',
}


def specialize(candidates):
    winners = {}
    result = {key: [] for key in candidates}
    for key, topics in candidates.items():
        for topic in topics:
            if not re.search(SUBJECTS[key], topic['originalName'], re.I):
                continue
            rank = (topic['sampleCount'], key)
            previous = winners.get(topic['id'])
            if previous is None or rank > previous[0]:
                winners[topic['id']] = (rank, topic)
    for (_, key), topic in winners.values():
        result[key].append(topic)
    return result


def catalog(store):
    from .config import DIRECTIONS
    from .metrics import classify_topics

    groups = specialize({d['id']: store.get('topics:'+d['id'], []) for d in DIRECTIONS})
    references = {}
    for key, topics in groups.items():
        volumes = sorted(t['analytics']['recentVolume'] for t in topics)
        ref = dict(store.get('reference:'+key) or {})
        ref.update(version='subject-v1', maxVolume=max(volumes, default=100),
                   popularCut=max(100, volumes[int((len(volumes)-1)*.65)] if volumes else 100))
        reference_key = 'subject-v1:reference:' + key
        frozen = store.get(reference_key)
        if frozen:
            ref = frozen
        elif topics:
            store.put(reference_key, ref)
        classify_topics(topics, ref)
        references[key] = ref
    return groups, references
