"""
Catálogo central de avatares predefinidos da plataforma.
Usa DiceBear API v9 para geração de SVGs determinísticos por seed.

Nenhum upload de arquivo - apenas URLs do catálogo são aceitas.
"""

_BASE = "https://api.dicebear.com/9.x"


def _u(style: str, seed: str, bg: str = "e8eaf6") -> str:
    return f"{_BASE}/{style}/svg?seed={seed}&backgroundColor={bg}&backgroundType=solid&radius=50"


AVATAR_CATALOG: list[dict] = [
    # ── Masculinos (avataaars) ────────────────────────────────────────────────
    {"id": "M01", "category": "masculino", "label": "Masculino 1",  "url": _u("avataaars", "Luca",     "bbdefb")},
    {"id": "M02", "category": "masculino", "label": "Masculino 2",  "url": _u("avataaars", "Marco",    "c8e6c9")},
    {"id": "M03", "category": "masculino", "label": "Masculino 3",  "url": _u("avataaars", "Pedro",    "fff9c4")},
    {"id": "M04", "category": "masculino", "label": "Masculino 4",  "url": _u("avataaars", "Ricardo",  "fce4ec")},
    {"id": "M05", "category": "masculino", "label": "Masculino 5",  "url": _u("avataaars", "Sandro",   "f3e5f5")},
    {"id": "M06", "category": "masculino", "label": "Masculino 6",  "url": _u("avataaars", "Thiago",   "e0f7fa")},
    {"id": "M07", "category": "masculino", "label": "Masculino 7",  "url": _u("avataaars", "Victor",   "fff3e0")},
    {"id": "M08", "category": "masculino", "label": "Masculino 8",  "url": _u("avataaars", "Wagner",   "e8f5e9")},
    {"id": "M09", "category": "masculino", "label": "Masculino 9",  "url": _u("avataaars", "Xavier",   "ede7f6")},
    {"id": "M10", "category": "masculino", "label": "Masculino 10", "url": _u("avataaars", "Yuri",     "e3f2fd")},

    # ── Femininos (avataaars) ─────────────────────────────────────────────────
    {"id": "F01", "category": "feminino", "label": "Feminino 1",   "url": _u("avataaars", "Alice",    "fce4ec")},
    {"id": "F02", "category": "feminino", "label": "Feminino 2",   "url": _u("avataaars", "Beatriz",  "f3e5f5")},
    {"id": "F03", "category": "feminino", "label": "Feminino 3",   "url": _u("avataaars", "Carla",    "e1f5fe")},
    {"id": "F04", "category": "feminino", "label": "Feminino 4",   "url": _u("avataaars", "Dalva",    "e8f5e9")},
    {"id": "F05", "category": "feminino", "label": "Feminino 5",   "url": _u("avataaars", "Elena",    "fff8e1")},
    {"id": "F06", "category": "feminino", "label": "Feminino 6",   "url": _u("avataaars", "Flavia",   "efebe9")},
    {"id": "F07", "category": "feminino", "label": "Feminino 7",   "url": _u("avataaars", "Gisele",   "fce4ec")},
    {"id": "F08", "category": "feminino", "label": "Feminino 8",   "url": _u("avataaars", "Helena",   "e8eaf6")},
    {"id": "F09", "category": "feminino", "label": "Feminino 9",   "url": _u("avataaars", "Irene",    "f1f8e9")},
    {"id": "F10", "category": "feminino", "label": "Feminino 10",  "url": _u("avataaars", "Juliana",  "fff3e0")},

    # ── Neutros (micah) ───────────────────────────────────────────────────────
    {"id": "N01", "category": "neutro", "label": "Neutro 1",  "url": _u("micah", "Neutro1",  "e8eaf6")},
    {"id": "N02", "category": "neutro", "label": "Neutro 2",  "url": _u("micah", "Neutro2",  "e0f2f1")},
    {"id": "N03", "category": "neutro", "label": "Neutro 3",  "url": _u("micah", "Neutro3",  "fbe9e7")},
    {"id": "N04", "category": "neutro", "label": "Neutro 4",  "url": _u("micah", "Neutro4",  "f3e5f5")},
    {"id": "N05", "category": "neutro", "label": "Neutro 5",  "url": _u("micah", "Neutro5",  "e1f5fe")},
    {"id": "N06", "category": "neutro", "label": "Neutro 6",  "url": _u("micah", "Neutro6",  "f9fbe7")},
    {"id": "N07", "category": "neutro", "label": "Neutro 7",  "url": _u("micah", "Neutro7",  "fff9c4")},
    {"id": "N08", "category": "neutro", "label": "Neutro 8",  "url": _u("micah", "Neutro8",  "e8f5e9")},
    {"id": "N09", "category": "neutro", "label": "Neutro 9",  "url": _u("micah", "Neutro9",  "ede7f6")},
    {"id": "N10", "category": "neutro", "label": "Neutro 10", "url": _u("micah", "Neutro10", "e3f2fd")},

    # ── Profissionais (personas) ───────────────────────────────────────────────
    {"id": "P01", "category": "profissional", "label": "Profissional 1",  "url": _u("personas", "Prof1",  "e3f2fd")},
    {"id": "P02", "category": "profissional", "label": "Profissional 2",  "url": _u("personas", "Prof2",  "f3e5f5")},
    {"id": "P03", "category": "profissional", "label": "Profissional 3",  "url": _u("personas", "Prof3",  "e8f5e9")},
    {"id": "P04", "category": "profissional", "label": "Profissional 4",  "url": _u("personas", "Prof4",  "fff8e1")},
    {"id": "P05", "category": "profissional", "label": "Profissional 5",  "url": _u("personas", "Prof5",  "fce4ec")},
    {"id": "P06", "category": "profissional", "label": "Profissional 6",  "url": _u("personas", "Prof6",  "e0f7fa")},
    {"id": "P07", "category": "profissional", "label": "Profissional 7",  "url": _u("personas", "Prof7",  "fff3e0")},
    {"id": "P08", "category": "profissional", "label": "Profissional 8",  "url": _u("personas", "Prof8",  "e8eaf6")},
    {"id": "P09", "category": "profissional", "label": "Profissional 9",  "url": _u("personas", "Prof9",  "f1f8e9")},
    {"id": "P10", "category": "profissional", "label": "Profissional 10", "url": _u("personas", "Prof10", "bbdefb")},

    # ── Tecnologia (bottts) ────────────────────────────────────────────────────
    {"id": "T01", "category": "tecnologia", "label": "Tech 1",  "url": _u("bottts", "Tech1",  "e3f2fd")},
    {"id": "T02", "category": "tecnologia", "label": "Tech 2",  "url": _u("bottts", "Tech2",  "e8f5e9")},
    {"id": "T03", "category": "tecnologia", "label": "Tech 3",  "url": _u("bottts", "Tech3",  "fff9c4")},
    {"id": "T04", "category": "tecnologia", "label": "Tech 4",  "url": _u("bottts", "Tech4",  "fce4ec")},
    {"id": "T05", "category": "tecnologia", "label": "Tech 5",  "url": _u("bottts", "Tech5",  "f3e5f5")},
    {"id": "T06", "category": "tecnologia", "label": "Tech 6",  "url": _u("bottts", "Tech6",  "e0f7fa")},
    {"id": "T07", "category": "tecnologia", "label": "Tech 7",  "url": _u("bottts", "Tech7",  "ede7f6")},
    {"id": "T08", "category": "tecnologia", "label": "Tech 8",  "url": _u("bottts", "Tech8",  "efebe9")},
    {"id": "T09", "category": "tecnologia", "label": "Tech 9",  "url": _u("bottts", "Tech9",  "e8eaf6")},
    {"id": "T10", "category": "tecnologia", "label": "Tech 10", "url": _u("bottts", "Tech10", "fff3e0")},

    # ── Acadêmicos (lorelei) ───────────────────────────────────────────────────
    {"id": "A01", "category": "academico", "label": "Acadêmico 1",  "url": _u("lorelei", "Acad1",  "e8f5e9")},
    {"id": "A02", "category": "academico", "label": "Acadêmico 2",  "url": _u("lorelei", "Acad2",  "f3e5f5")},
    {"id": "A03", "category": "academico", "label": "Acadêmico 3",  "url": _u("lorelei", "Acad3",  "e3f2fd")},
    {"id": "A04", "category": "academico", "label": "Acadêmico 4",  "url": _u("lorelei", "Acad4",  "fff8e1")},
    {"id": "A05", "category": "academico", "label": "Acadêmico 5",  "url": _u("lorelei", "Acad5",  "fce4ec")},
    {"id": "A06", "category": "academico", "label": "Acadêmico 6",  "url": _u("lorelei", "Acad6",  "e0f7fa")},
    {"id": "A07", "category": "academico", "label": "Acadêmico 7",  "url": _u("lorelei", "Acad7",  "fff3e0")},
    {"id": "A08", "category": "academico", "label": "Acadêmico 8",  "url": _u("lorelei", "Acad8",  "e1f5fe")},
    {"id": "A09", "category": "academico", "label": "Acadêmico 9",  "url": _u("lorelei", "Acad9",  "f9fbe7")},
    {"id": "A10", "category": "academico", "label": "Acadêmico 10", "url": _u("lorelei", "Acad10", "ede7f6")},

    # ── Corporativos (pixel-art) ───────────────────────────────────────────────
    {"id": "C01", "category": "corporativo", "label": "Corporativo 1",  "url": _u("pixel-art", "Corp1",  "e8eaf6")},
    {"id": "C02", "category": "corporativo", "label": "Corporativo 2",  "url": _u("pixel-art", "Corp2",  "e8f5e9")},
    {"id": "C03", "category": "corporativo", "label": "Corporativo 3",  "url": _u("pixel-art", "Corp3",  "fce4ec")},
    {"id": "C04", "category": "corporativo", "label": "Corporativo 4",  "url": _u("pixel-art", "Corp4",  "fff9c4")},
    {"id": "C05", "category": "corporativo", "label": "Corporativo 5",  "url": _u("pixel-art", "Corp5",  "f3e5f5")},
    {"id": "C06", "category": "corporativo", "label": "Corporativo 6",  "url": _u("pixel-art", "Corp6",  "e0f7fa")},
    {"id": "C07", "category": "corporativo", "label": "Corporativo 7",  "url": _u("pixel-art", "Corp7",  "e3f2fd")},
    {"id": "C08", "category": "corporativo", "label": "Corporativo 8",  "url": _u("pixel-art", "Corp8",  "efebe9")},
    {"id": "C09", "category": "corporativo", "label": "Corporativo 9",  "url": _u("pixel-art", "Corp9",  "fff3e0")},
    {"id": "C10", "category": "corporativo", "label": "Corporativo 10", "url": _u("pixel-art", "Corp10", "e1f5fe")},
]

# Lookup helpers
CATALOG_BY_ID: dict[str, dict] = {a["id"]: a for a in AVATAR_CATALOG}
CATALOG_URLS:  frozenset[str]  = frozenset(a["url"] for a in AVATAR_CATALOG)
DEFAULT_AVATAR: dict           = CATALOG_BY_ID["M01"]

CATEGORY_LABELS: dict[str, str] = {
    "masculino":   "Masculinos",
    "feminino":    "Femininos",
    "neutro":      "Neutros",
    "profissional":"Profissionais",
    "tecnologia":  "Tecnologia",
    "academico":   "Acadêmicos",
    "corporativo": "Corporativos",
}

CATEGORY_ORDER = list(CATEGORY_LABELS.keys())
