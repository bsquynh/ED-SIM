"""Shared Vietnamese Medical TTS Pronunciation Library (Python).

Loads `shared/medical_tts_lexicon.json` and normalizes clinical lab units
(mmol/L, mg/dL, g/dL, mmHg, ms, mA...), electrolytes (K+, Mg2+, SpO2...),
cardiology acronyms (QTc, QRS, ECG, ST, ROSC, CPR...), and abbreviations
(NB, HA, IV, l/p...) into natural spoken Vietnamese.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

LEXICON_PATH = Path(__file__).resolve().parent.parent / "shared" / "medical_tts_lexicon.json"


@lru_cache(maxsize=1)
def _load_compiled_rules() -> list[tuple[re.Pattern[str], str]]:
    data = json.loads(LEXICON_PATH.read_text(encoding="utf-8"))
    compiled: list[tuple[re.Pattern[str], str]] = []
    for item in data.get("rules", []):
        flags = re.IGNORECASE if "i" in item.get("flags", "") else 0
        # Convert JS-style $1, $2 capture refs into Python \g<1>, \g<2>
        repl = re.sub(r"\$(\d+)", r"\\g<\1>", item["replace"])
        compiled.append((re.compile(item["pattern"], flags), repl))
    return compiled


def normalize_medical_vi(text: str) -> str:
    """Convert raw Vietnamese clinical text with abbreviations/units into natural TTS text."""
    out = text.strip()
    for pattern, repl in _load_compiled_rules():
        out = pattern.sub(repl, out)
    return out.strip()


if __name__ == "__main__":
    samples = [
        "Đã cắt cơn, người bệnh tỉnh lại. Xét nghiệm K+ 2.6 mmol/L, Mg2+ 1.1 mg/dL, QTc 560 ms. Xử trí phòng tái phát?",
        "Sau Atropine 1 mg IV, HA 68/40 mmHg, Hb 9.5 g/dL, SpO₂ 91%, ECG 12 chuyển đạo ST chênh lên V1–V4.",
        "NB nam 58 tuổi, đang ép tim 110 l/p, truyền MgSO4 2 g IV và đánh giá CHA₂DS₂-VASc ≥ 2.",
    ]
    for s in samples:
        print("IN :", s)
        print("OUT:", normalize_medical_vi(s))
        print("-" * 70)
