"""Generate 2-voice Vietnamese TTS audio (female situation + male question/explanation)
for a selected branching path using edge-tts, and output an audio_manifest.json with
exact durations and timeline timestamps for Remotion.

Usage:
    python scripts/generate_audio.py \
        --case cases/bradycardia_chb.json \
        --path cases/sample_selected_path.json \
        --out public/assets/audio/bradycardia_chb
"""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path
from typing import Any

import edge_tts

from medical_tts_lexicon import normalize_medical_vi

FEMALE_VOICE = "vi-VN-HoaiMyNeural"   # Nữ: báo cáo tình huống lâm sàng
MALE_VOICE = "vi-VN-NamMinhNeural"    # Nam: đặt câu hỏi & giải thích can thiệp

COUNTDOWN_SEC = 4.0  # 4-3-2-1 countdown window in Remotion


def normalize_for_tts(text: str) -> str:
    return normalize_medical_vi(text)


def estimate_mp3_duration_from_bytes(mp3_bytes: bytes) -> float:
    """Fallback pure-Python MP3 duration estimator (MPEG1/2 Layer III)."""
    # MPEG1 Layer 3 bitrate table (kbps)
    bitrates_mpeg1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
    bitrates_mpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0]
    samplerates_mpeg1 = [44100, 48000, 32000, 0]
    samplerates_mpeg2 = [22050, 24000, 16000, 0]

    i = 0
    n = len(mp3_bytes)
    # Skip ID3v2 header if present
    if n > 10 and mp3_bytes[:3] == b"ID3":
        size = (
            ((mp3_bytes[6] & 0x7F) << 21)
            | ((mp3_bytes[7] & 0x7F) << 14)
            | ((mp3_bytes[8] & 0x7F) << 7)
            | (mp3_bytes[9] & 0x7F)
        )
        i = 10 + size

    total_sec = 0.0
    while i + 4 <= n:
        b0, b1, b2 = mp3_bytes[i], mp3_bytes[i + 1], mp3_bytes[i + 2]
        if b0 == 0xFF and (b1 & 0xE0) == 0xE0:
            version_bits = (b1 >> 3) & 0x03
            layer_bits = (b1 >> 1) & 0x03
            if layer_bits != 1 or version_bits == 1:
                i += 1
                continue
            bitrate_idx = (b2 >> 4) & 0x0F
            sr_idx = (b2 >> 2) & 0x03
            padding = (b2 >> 1) & 0x01

            is_mpeg1 = version_bits == 3
            bitrate = (bitrates_mpeg1 if is_mpeg1 else bitrates_mpeg2)[bitrate_idx] * 1000
            sr = (samplerates_mpeg1 if is_mpeg1 else samplerates_mpeg2)[sr_idx]
            if bitrate == 0 or sr == 0:
                i += 1
                continue

            samples = 1152 if is_mpeg1 else 576
            frame_len = int((samples // 8) * bitrate / sr) + padding
            if frame_len <= 0:
                i += 1
                continue
            total_sec += samples / sr
            i += frame_len
        else:
            i += 1

    return round(total_sec, 3)


async def synthesize_line(text: str, voice: str, out_path: Path, rate: str = "+5%") -> dict[str, Any]:
    """Synthesize a single TTS clip and capture exact duration + word cues."""
    spoken_text = normalize_for_tts(text)
    communicate = edge_tts.Communicate(text=spoken_text, voice=voice, rate=rate)
    audio_chunks = bytearray()
    last_end_sec = 0.0
    cues: list[dict[str, Any]] = []

    async for chunk in communicate.stream():
        ctype = chunk.get("type")
        if ctype == "audio":
            audio_chunks.extend(chunk["data"])
        elif ctype in ("WordBoundary", "SentenceBoundary"):
            offset_sec = chunk.get("offset", 0) / 10_000_000.0
            dur_sec = chunk.get("duration", 0) / 10_000_000.0
            end_sec = offset_sec + dur_sec
            if end_sec > last_end_sec:
                last_end_sec = end_sec
            cues.append(
                {
                    "text": chunk.get("text", ""),
                    "startSec": round(offset_sec, 3),
                    "endSec": round(end_sec, 3),
                }
            )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(bytes(audio_chunks))

    mp3_dur = estimate_mp3_duration_from_bytes(bytes(audio_chunks))
    duration_sec = round(max(mp3_dur, last_end_sec, 0.8), 3)

    return {
        "file": out_path.name,
        "voice": voice,
        "text": text,
        "durationSec": duration_sec,
        "cues": cues,
    }


def split_situation_and_question(node: dict[str, Any]) -> tuple[str, str]:
    """Split a node's narration into female (clinical situation) & male (question)."""
    vitals = node.get("vitals", {})
    hr = vitals.get("hr", 0)
    bp = vitals.get("bp", "--/--")
    spo2 = vitals.get("spo2", 0)
    prompt = node.get("prompt", "").strip()

    # If the prompt ends with a question sentence, split the last sentence as the male question.
    if "?" in prompt:
        parts = [p.strip() for p in prompt.replace("!", ".").split(".") if p.strip()]
        if len(parts) >= 2:
            question_text = parts[-1]
            situation_body = ". ".join(parts[:-1]) + "."
        else:
            situation_body = f"{node.get('title', '')}. Mạch {hr} lần trên phút, huyết áp {bp}, SpO2 {spo2} phần trăm."
            question_text = prompt
    else:
        situation_body = prompt or node.get("title", "")
        question_text = "Bạn sẽ xử trí như thế nào ngay lúc này?"

    situation_text = f"{node.get('title', '')}. {situation_body}"
    return situation_text.strip(), question_text.strip()


async def generate_for_path(
    case_path: Path,
    selected_path_file: Path,
    out_dir: Path,
    female_voice: str,
    male_voice: str,
) -> Path:
    case_data = json.loads(case_path.read_text(encoding="utf-8"))
    selected_data = json.loads(selected_path_file.read_text(encoding="utf-8"))
    nodes = case_data["nodes"]
    path_steps = selected_data.get("path", [])

    out_dir.mkdir(parents=True, exist_ok=True)
    rel_public_prefix = out_dir.as_posix()
    if "public/" in rel_public_prefix:
        rel_public_prefix = rel_public_prefix.split("public/", 1)[1]

    timeline_cursor = 0.0
    step_manifests: list[dict[str, Any]] = []

    for idx, step in enumerate(path_steps):
        node_id = step["node"]
        node = nodes[node_id]
        choice_id = step.get("choice", "")
        choice_label = step.get("label", "")

        # Resolve feedback from case JSON
        feedback_text = ""
        if choice_id == "⏱" and node.get("timeoutChoice"):
            feedback_text = node["timeoutChoice"].get("feedback", "")
        else:
            for ch in node.get("choices", []):
                if ch.get("id") == choice_id:
                    feedback_text = ch.get("feedback", "")
                    break

        situation_text, question_text = split_situation_and_question(node)
        explain_text = f"Đáp án {choice_id}: {choice_label}. {feedback_text}".strip()

        prefix = f"step_{idx + 1:02d}_{node_id}"
        print(f"[{idx + 1}/{len(path_steps)}] Synthesizing {prefix} ...")

        sit_clip = await synthesize_line(
            situation_text, female_voice, out_dir / f"{prefix}_situation.mp3"
        )
        q_clip = await synthesize_line(
            question_text, male_voice, out_dir / f"{prefix}_question.mp3"
        )
        fb_clip = await synthesize_line(
            explain_text, male_voice, out_dir / f"{prefix}_feedback.mp3"
        )

        # Compute exact timestamps within this step
        step_start = round(timeline_cursor, 3)
        sit_start = step_start
        sit_end = round(sit_start + sit_clip["durationSec"] + 0.25, 3)

        q_start = sit_end
        q_end = round(q_start + q_clip["durationSec"] + 0.2, 3)

        cd_start = q_end
        cd_end = round(cd_start + COUNTDOWN_SEC, 3)

        fb_start = cd_end
        fb_end = round(fb_start + fb_clip["durationSec"] + 0.4, 3)

        step_duration = round(fb_end - step_start, 3)
        timeline_cursor = fb_end

        step_manifests.append(
            {
                "stepIndex": idx,
                "nodeId": node_id,
                "choiceId": choice_id,
                "startSec": step_start,
                "endSec": fb_end,
                "durationSec": step_duration,
                "segments": {
                    "situation": {
                        **sit_clip,
                        "src": f"{rel_public_prefix}/{sit_clip['file']}",
                        "startSec": sit_start,
                        "endSec": sit_end,
                    },
                    "question": {
                        **q_clip,
                        "src": f"{rel_public_prefix}/{q_clip['file']}",
                        "startSec": q_start,
                        "endSec": q_end,
                    },
                    "countdown": {
                        "startSec": cd_start,
                        "endSec": cd_end,
                        "durationSec": COUNTDOWN_SEC,
                    },
                    "feedback": {
                        **fb_clip,
                        "src": f"{rel_public_prefix}/{fb_clip['file']}",
                        "startSec": fb_start,
                        "endSec": fb_end,
                    },
                },
            }
        )

    # Final outcome node narration (female voice)
    outcome_id = selected_data.get("outcome")
    outcome_manifest = None
    if outcome_id and outcome_id in nodes:
        end_node = nodes[outcome_id]
        outcome_text = f"{end_node.get('title', '')}. {end_node.get('summary', '')}".strip()
        print(f"[END] Synthesizing outcome_{outcome_id} ...")
        out_clip = await synthesize_line(
            outcome_text, female_voice, out_dir / f"outcome_{outcome_id}.mp3"
        )
        out_start = round(timeline_cursor, 3)
        out_end = round(out_start + out_clip["durationSec"] + 1.0, 3)
        timeline_cursor = out_end
        outcome_manifest = {
            **out_clip,
            "nodeId": outcome_id,
            "src": f"{rel_public_prefix}/{out_clip['file']}",
            "startSec": out_start,
            "endSec": out_end,
            "durationSec": round(out_end - out_start, 3),
        }

    manifest = {
        "case_id": case_data.get("id", case_path.stem),
        "voices": {
            "female_situation": female_voice,
            "male_question_feedback": male_voice,
        },
        "totalDurationSec": round(timeline_cursor, 3),
        "steps": step_manifests,
        "outcome": outcome_manifest,
    }

    manifest_path = out_dir / "audio_manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] Wrote manifest: {manifest_path} (total {manifest['totalDurationSec']}s)")
    return manifest_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate 2-voice edge-tts audio for ED-SIM.")
    parser.add_argument("--case", default="cases/bradycardia_chb.json", help="Path to case JSON")
    parser.add_argument(
        "--path", default="cases/sample_selected_path.json", help="Path to selected_path.json"
    )
    parser.add_argument(
        "--out", default="public/assets/audio/bradycardia_chb", help="Output directory for MP3 & manifest"
    )
    parser.add_argument("--female-voice", default=FEMALE_VOICE, help="Female narrator voice")
    parser.add_argument("--male-voice", default=MALE_VOICE, help="Male question/feedback voice")
    args = parser.parse_args()

    asyncio.run(
        generate_for_path(
            Path(args.case),
            Path(args.path),
            Path(args.out),
            args.female_voice,
            args.male_voice,
        )
    )


if __name__ == "__main__":
    main()
