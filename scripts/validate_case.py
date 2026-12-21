"""Validate clinical branching case JSON files (State Machine graph integrity).

Checks:
1. Required top-level structure & startNode existence.
2. No broken `next` links (dead links) in `choices` or `timeoutChoice`.
3. No orphan (unreachable) nodes from `startNode`.
4. At least 1 reachable success/survival end node (`end: true, success: true`).
5. At least 1 reachable failure/death end node (`end: true, success: false`).
6. Valid ECG pattern names & required node fields.

Usage:
    python scripts/validate_case.py                         # validate all cases/*.json
    python scripts/validate_case.py cases/bradycardia_chb.json
"""

from __future__ import annotations

import json
import sys
from collections import deque
from pathlib import Path
from typing import Any

VALID_ECG_PATTERNS = {
    "chb",
    "chb_faster",
    "pacer_no_capture",
    "pacer_intermittent",
    "paced_capture",
    "sinus_paced",
    "sinus_normal",
    "sinus_tachy",
    "stemi",
    "svt",
    "hyperkalemia",
    "tdp",
    "vt",
    "afib_rvr",
    "afib_controlled",
    "asystole",
    "vf",
}

VALID_TAGS = {"optimal", "suboptimal", "critical"}


def load_case(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError("Root JSON must be an object.")
    return data


def validate_case(path: Path) -> tuple[list[str], list[str], dict[str, Any]]:
    errors: list[str] = []
    warnings: list[str] = []

    try:
        data = load_case(path)
    except Exception as exc:
        return [f"JSON parse error: {exc}"], [], {}

    nodes = data.get("nodes")
    start_node = data.get("startNode", "start")

    if not isinstance(nodes, dict) or not nodes:
        errors.append("Missing or empty 'nodes' object.")
        return errors, warnings, {}

    if start_node not in nodes:
        errors.append(f"startNode '{start_node}' does not exist in 'nodes'.")
        return errors, warnings, {}

    # 1. Per-node schema & dead-link checks
    adjacency: dict[str, list[str]] = {nid: [] for nid in nodes}
    end_nodes_success: set[str] = set()
    end_nodes_fail: set[str] = set()

    for nid, node in nodes.items():
        if not isinstance(node, dict):
            errors.append(f"Node '{nid}' must be an object.")
            continue

        vitals = node.get("vitals")
        if not isinstance(vitals, dict):
            errors.append(f"Node '{nid}' missing 'vitals'.")
        else:
            ecg = vitals.get("ecg")
            if ecg not in VALID_ECG_PATTERNS:
                errors.append(
                    f"Node '{nid}' has unsupported ECG pattern '{ecg}'. "
                    f"Supported: {sorted(VALID_ECG_PATTERNS)}"
                )

        if not node.get("scene"):
            warnings.append(f"Node '{nid}' missing 'scene' key.")

        if node.get("end") is True:
            if node.get("success") is True:
                end_nodes_success.add(nid)
            elif node.get("success") is False:
                end_nodes_fail.add(nid)
            else:
                errors.append(f"End node '{nid}' must specify boolean 'success'.")
            continue

        # Non-end node must have choices
        choices = node.get("choices")
        if not isinstance(choices, list) or len(choices) == 0:
            errors.append(f"Non-end node '{nid}' has no 'choices'.")
        else:
            seen_ids: set[str] = set()
            for idx, ch in enumerate(choices):
                cid = ch.get("id", f"#{idx}")
                if cid in seen_ids:
                    errors.append(f"Node '{nid}' has duplicate choice id '{cid}'.")
                seen_ids.add(cid)

                nxt = ch.get("next")
                if not nxt or nxt not in nodes:
                    errors.append(
                        f"Dead link: node '{nid}' choice '{cid}' -> next '{nxt}' does not exist."
                    )
                else:
                    adjacency[nid].append(nxt)

                tag = ch.get("tag")
                if tag not in VALID_TAGS:
                    warnings.append(f"Node '{nid}' choice '{cid}' has unknown tag '{tag}'.")

                if not ch.get("feedback"):
                    warnings.append(f"Node '{nid}' choice '{cid}' is missing 'feedback'.")

        # Check timeoutChoice if present
        timeout = node.get("timeoutChoice")
        if timeout is not None:
            nxt = timeout.get("next")
            if not nxt or nxt not in nodes:
                errors.append(
                    f"Dead link: node '{nid}' timeoutChoice -> next '{nxt}' does not exist."
                )
            else:
                adjacency[nid].append(nxt)

        timer_sec = node.get("timerSec")
        if timer_sec is not None and (not isinstance(timer_sec, (int, float)) or timer_sec <= 0):
            errors.append(f"Node '{nid}' has invalid timerSec '{timer_sec}'.")

    # 2. Reachability (BFS from startNode) -> detect orphan nodes & shortest paths
    visited: set[str] = {start_node}
    parent: dict[str, str | None] = {start_node: None}
    queue: deque[str] = deque([start_node])

    while queue:
        cur = queue.popleft()
        for nxt in adjacency.get(cur, []):
            if nxt not in visited:
                visited.add(nxt)
                parent[nxt] = cur
                queue.append(nxt)

    orphans = sorted(set(nodes.keys()) - visited)
    for orphan in orphans:
        errors.append(f"Orphan node: '{orphan}' is unreachable from '{start_node}'.")

    # 3. Check reachability to at least 1 survival/success end & 1 failure/death end
    reachable_success = sorted(end_nodes_success & visited)
    reachable_fail = sorted(end_nodes_fail & visited)

    if not reachable_success:
        errors.append(
            f"No reachable survival/success end node (`end: true, success: true`) from '{start_node}'."
        )
    if not reachable_fail:
        errors.append(
            f"No reachable failure end node (`end: true, success: false`) from '{start_node}'."
        )

    def reconstruct_path(target: str) -> list[str]:
        p: list[str] = []
        cur: str | None = target
        while cur is not None:
            p.append(cur)
            cur = parent.get(cur)
        return list(reversed(p))

    stats = {
        "case_id": data.get("id", path.stem),
        "total_nodes": len(nodes),
        "reachable_nodes": len(visited),
        "orphan_nodes": orphans,
        "reachable_success": reachable_success,
        "reachable_fail": reachable_fail,
        "sample_success_path": reconstruct_path(reachable_success[0]) if reachable_success else [],
        "sample_fail_path": reconstruct_path(reachable_fail[0]) if reachable_fail else [],
    }
    return errors, warnings, stats


def discover_case_files(root: Path) -> list[Path]:
    cases_dir = root / "cases"
    if not cases_dir.exists():
        return []
    files = []
    for p in sorted(cases_dir.glob("*.json")):
        if p.name == "index.json" or "selected_path" in p.name:
            continue
        files.append(p)
    return files


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    if len(sys.argv) > 1:
        targets = [Path(arg) for arg in sys.argv[1:]]
    else:
        targets = discover_case_files(root)

    if not targets:
        print("[ERROR] No case JSON files found to validate.")
        return 1

    has_error = False
    for path in targets:
        print("=" * 68)
        print(f"Validating: {path}")
        errors, warnings, stats = validate_case(path)

        if stats:
            print(
                f"  Case ID       : {stats['case_id']}\n"
                f"  Total nodes   : {stats['total_nodes']} (reachable: {stats['reachable_nodes']})\n"
                f"  Success ends  : {stats['reachable_success']}\n"
                f"  Failure ends  : {stats['reachable_fail']}"
            )
            if stats["sample_success_path"]:
                print(f"  Shortest win  : {' -> '.join(stats['sample_success_path'])}")
            if stats["sample_fail_path"]:
                print(f"  Shortest fail : {' -> '.join(stats['sample_fail_path'])}")

        for w in warnings:
            print(f"  [WARN]  {w}")
        for e in errors:
            print(f"  [ERROR] {e}")

        if errors:
            has_error = True
            print("  RESULT: FAILED")
        else:
            print("  RESULT: PASSED")

    print("=" * 68)
    return 1 if has_error else 0


if __name__ == "__main__":
    raise SystemExit(main())
