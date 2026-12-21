"""Extract embedded base64 JPEG scenes from reference/acls_branching_simulator.html."""
import base64
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML_PATH = ROOT / "reference" / "acls_branching_simulator.html"
OUT_DIR = ROOT / "public" / "assets" / "scenes"


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    html = HTML_PATH.read_text(encoding="utf-8")
    scenes = ["bradycardia", "pacing", "arrest", "stable"]
    for name in scenes:
        pattern = rf"{name}:\s*'data:image/jpeg;base64,([^']+)'"
        match = re.search(pattern, html)
        if not match:
            print(f"[WARN] Scene '{name}' not found in {HTML_PATH}")
            continue
        raw = base64.b64decode(match.group(1))
        out_path = OUT_DIR / f"{name}.jpg"
        out_path.write_bytes(raw)
        print(f"[OK] Extracted {out_path.relative_to(ROOT)} ({len(raw):,} bytes)")


if __name__ == "__main__":
    main()
