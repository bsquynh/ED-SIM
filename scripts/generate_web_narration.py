"""Generate natural Vietnamese neural TTS (vi-VN-HoaiMyNeural) MP3 narration clips
for every active node of every case in cases/*.json so the Web App plays authentic
Vietnamese voice regardless of OS/browser SpeechSynthesis voices.

Output:
    public/assets/audio/narration/<case_id>/<node_id>.mp3

Usage:
    python scripts/generate_web_narration.py
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import sys
from pathlib import Path

import edge_tts

from medical_tts_lexicon import normalize_medical_vi

VOICE = "vi-VN-HoaiMyNeural"
RATE = "+15%"
HASH_FILE = Path(__file__).resolve().parent.parent / "public" / "assets" / "audio" / "narration" / ".text_hashes.json"


def normalize_for_tts(text: str) -> str:
    return normalize_medical_vi(text)

ROOT = Path(__file__).resolve().parent.parent
CASES_DIR = ROOT / "cases"
OUT_ROOT = ROOT / "public" / "assets" / "audio" / "narration"


def discover_case_files() -> list[Path]:
    files = []
    for p in sorted(CASES_DIR.glob("*.json")):
        if p.name == "index.json" or "selected_path" in p.name:
            continue
        files.append(p)
    return files


async def generate_clip(text: str, out_path: Path, retries: int = 6) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(".mp3.tmp")
    voices_cycle = [VOICE, "vi-VN-NamMinhNeural"]
    for attempt in range(1, retries + 1):
        voice = voices_cycle[(attempt - 1) % len(voices_cycle)]
        try:
            spoken = normalize_for_tts(text)
            communicate = edge_tts.Communicate(text=spoken, voice=voice, rate=RATE)
            await asyncio.wait_for(communicate.save(str(tmp_path)), timeout=18.0)
            if tmp_path.exists() and tmp_path.stat().st_size > 8000:
                tmp_path.replace(out_path)
                return
            raise RuntimeError(f"Audio too small ({tmp_path.stat().st_size if tmp_path.exists() else 0} bytes)")
        except Exception as exc:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            if attempt == retries:
                raise
            wait_sec = min(8.0, 2.0 * attempt)
            print(f"  [RETRY {attempt}/{retries}] {out_path.name} ({voice}): {exc} (waiting {wait_sec}s)", flush=True)
            await asyncio.sleep(wait_sec)


async def main() -> None:
    case_files = discover_case_files()
    tasks: list[tuple[str, str, str, Path]] = []

    for cf in case_files:
        data = json.loads(cf.read_text(encoding="utf-8"))
        case_id = data.get("id", cf.stem)
        nodes = data.get("nodes", {})
        for nid, node in nodes.items():
            if node.get("end"):
                continue
            text = (node.get("clinicalText") or node.get("prompt") or "").strip()
            if not text:
                continue
            out_path = OUT_ROOT / case_id / f"{nid}.mp3"
            tasks.append((case_id, nid, text, out_path))

    force = "--force" in sys.argv
    hashes: dict[str, str] = {}
    if HASH_FILE.exists():
        try:
            hashes = json.loads(HASH_FILE.read_text(encoding="utf-8"))
        except Exception:
            hashes = {}

    print(f"Generating {len(tasks)} Vietnamese narration clips ({VOICE}, rate={RATE})...", flush=True)
    failed: list[tuple[int, str, str, str, Path]] = []

    for idx, (case_id, nid, text, out_path) in enumerate(tasks, 1):
        key = f"{case_id}/{nid}"
        sig = hashlib.sha1(f"{VOICE}|{RATE}|{normalize_for_tts(text)}".encode("utf-8")).hexdigest()[:12]
        if not force and hashes.get(key) == sig and out_path.exists() and out_path.stat().st_size > 8000:
            print(f"  [{idx}/{len(tasks)}] [SKIP] {key}.mp3 (up-to-date)", flush=True)
            continue
        try:
            await generate_clip(text, out_path, retries=4)
            hashes[key] = sig
            HASH_FILE.parent.mkdir(parents=True, exist_ok=True)
            HASH_FILE.write_text(json.dumps(hashes, indent=2), encoding="utf-8")
            print(f"  [{idx}/{len(tasks)}] [OK]   {key}.mp3 ({out_path.stat().st_size:,} B)", flush=True)
        except Exception as exc:
            print(f"  [{idx}/{len(tasks)}] [DEFER] {key}.mp3: {exc}", flush=True)
            failed.append((idx, case_id, nid, text, out_path))
        await asyncio.sleep(0.8)

    if failed:
        print(f"Retrying {len(failed)} deferred clips after cooldown...", flush=True)
        await asyncio.sleep(5.0)
        still_failed = 0
        for idx, case_id, nid, text, out_path in failed:
            key = f"{case_id}/{nid}"
            sig = hashlib.sha1(f"{VOICE}|{RATE}|{normalize_for_tts(text)}".encode("utf-8")).hexdigest()[:12]
            try:
                await generate_clip(text, out_path, retries=5)
                hashes[key] = sig
                HASH_FILE.parent.mkdir(parents=True, exist_ok=True)
                HASH_FILE.write_text(json.dumps(hashes, indent=2), encoding="utf-8")
                print(f"  [RETRY-OK] {key}.mp3 ({out_path.stat().st_size:,} B)", flush=True)
            except Exception as exc:
                still_failed += 1
                print(f"  [FAIL] {key}.mp3: {exc}", flush=True)
            await asyncio.sleep(1.0)
        print(f"Done! Remaining failed: {still_failed}", flush=True)
    else:
        print("Done! All clips up-to-date.", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
