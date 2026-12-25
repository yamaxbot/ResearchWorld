import os
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"


def load_env():
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            if line.strip() and not line.lstrip().startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_DIRECTIONS = [
    (
        "artificial-intelligence",
        "Искусственный интеллект",
        "artificial intelligence OR machine learning OR neural network",
    ),
    ("robotics", "Робототехника", "robotics OR robotic manipulation OR mobile robot"),
    (
        "quantum-technologies",
        "Квантовые технологии",
        "quantum sensing OR quantum computing hardware OR quantum communication",
    ),
    (
        "computing-technologies",
        "Вычислительные технологии",
        "high performance computing OR computer architecture OR computing accelerator",
    ),
    (
        "information-security",
        "Информационная безопасность",
        "intrusion detection OR malware detection OR secure software",
    ),
    ("energy", "Энергетика", "renewable energy OR energy storage OR smart grid"),
    ("biotechnology", "Биотехнологии", "biotechnology OR synthetic biology OR biomanufacturing"),
    (
        "medical-technologies",
        "Медицинские технологии",
        "medical technology OR medical imaging OR digital health",
    ),
    (
        "space-technologies",
        "Космические технологии",
        "space technology OR satellite system OR spacecraft propulsion",
    ),
    (
        "transport-technologies",
        "Транспортные технологии",
        "autonomous vehicle OR electric vehicle OR intelligent transportation",
    ),
    (
        "telecommunications",
        "Телекоммуникации",
        "wireless communication OR optical communication OR mobile network",
    ),
    (
        "materials-and-nanotechnology",
        "Материаловедение и нанотехнологии",
        "nanotechnology OR advanced materials OR metamaterial",
    ),
    (
        "industrial-technologies",
        "Промышленные технологии",
        "additive manufacturing OR industrial automation OR digital twin",
    ),
    (
        "environmental-technologies",
        "Экологические технологии",
        "carbon capture OR water treatment OR environmental monitoring",
    ),
    (
        "agricultural-technologies",
        "Сельскохозяйственные технологии",
        "precision agriculture OR agricultural technology OR vertical farming",
    ),
    (
        "neurotechnologies",
        "Нейротехнологии",
        "brain computer interface OR neurotechnology OR neural stimulation",
    ),
    (
        "financial-technologies",
        "Финансовые технологии",
        "financial technology OR digital payment OR financial risk management",
    ),
    (
        "educational-technologies",
        "Образовательные технологии",
        "educational technology OR intelligent tutoring OR adaptive learning",
    ),
    (
        "immersive-technologies",
        "Иммерсивные технологии",
        "virtual reality OR augmented reality OR spatial computing",
    ),
    (
        "construction-and-urban-technologies",
        "Строительные и городские технологии",
        "smart city OR building technology OR sustainable construction",
    ),
]
DIRECTIONS = [dict(id=i, name=n, query=q) for i, n, q in _DIRECTIONS]
BY_ID = {d["id"]: d for d in DIRECTIONS}


def year_quotas(total=2000, current_year=None):
    year = current_year or date.today().year
    base, extra = divmod(total, 5)
    return {y: base + (i < extra) for i, y in enumerate(range(year - 4, year + 1))}
