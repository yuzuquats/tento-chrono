#!/usr/bin/env python3
"""Profile equal-output JavaScript peers with independent, pinned Deno runs."""

import argparse
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import statistics
import subprocess

from profile import export_source

ROOT = Path(__file__).resolve().parents[1]
INPUTS = (
    "allocation.ts",
    "filter_workloads.ts",
    "operations_bench.ts",
    "operations-results.json",
    "peer.lock",
    "peer_profile.py",
    "peer_profile.ts",
    "peer_coverage_datetime.ts",
    "peer_coverage_ical.ts",
    "peer_coverage_recurrence.ts",
)


def git(*args):
    return subprocess.check_output(["git", *args], text=True, cwd=ROOT).strip()


def hashes(source):
    return {name: hashlib.sha256((source / "bench" / name).read_bytes()).hexdigest()
            for name in INPUTS}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--partition", choices=["datetime", "recurrence", "filters"], required=True)
    parser.add_argument("--output", type=Path, required=True, help="new evidence directory")
    parser.add_argument("--cpu", type=int, required=True, help="Linux logical CPU to pin")
    parser.add_argument("--revision", default="HEAD")
    parser.add_argument("--deno", default="deno")
    parser.add_argument("--rounds", type=int, default=5)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")

    revision = git("rev-parse", args.revision + "^{commit}")
    output = args.output.resolve()
    output.mkdir(parents=True)
    source = output / "source"
    export_source(revision, source)
    for name in INPUTS:
        shutil.copyfile(ROOT / "bench" / name, source / "bench" / name)
    inputs = hashes(source)
    command = ["taskset", "-c", str(args.cpu), args.deno]
    flags = [
        "--lock=bench/peer.lock", "--frozen", "--allow-read=tests/timezones",
        "--allow-env=CHRONO_OPERATION_ROTATION",
    ]
    environment = {**os.environ, "TZ": "UTC", "NO_COLOR": "1"}
    trial_means = defaultdict(list)
    skipped = None
    for trial in range(args.rounds):
        print(f"{args.partition} round {trial + 1}/{args.rounds}", flush=True)
        name = output / f"round-{trial + 1}.json"
        with name.open("x") as capture:
            subprocess.run(
                [*command, "run", *flags, "bench/peer_profile.ts", args.partition, str(trial)],
                check=True, stdout=capture, cwd=source, env=environment,
            )
        report = json.loads(name.read_text())
        current = {(row["id"], row["engine"]): row for row in report["skipped"]}
        if skipped is not None and current != skipped:
            raise ValueError("Peer eligibility changed across rounds")
        skipped = current
        current_means = {
            (row["id"], row["engine"]): statistics.mean(row["samples"]) for row in report["timing"]
        }
        if len(current_means) != len(report["timing"]) or (trial and current_means.keys() != trial_means.keys()):
            raise ValueError("Timing matrix changed across rounds or contains duplicate rows")
        for key, mean in current_means.items():
            trial_means[key].append(mean)

    print(f"{args.partition} memory", flush=True)
    name = output / "memory.json"
    with name.open("x") as capture:
        subprocess.run(
            [*command, "run", *flags,
             "--v8-flags=--expose-gc,--min-semi-space-size=64,--max-semi-space-size=64",
             "bench/peer_profile.ts", args.partition, "0", "memory"],
            check=True, stdout=capture, cwd=source, env=environment,
        )
    memory_report = json.loads(name.read_text())
    memory = [
        {key: row[key] for key in ("id", "engine", "bytesPerCall")} | {"metric": "allocated"}
        for row in memory_report["memory"]
    ]
    memory_keys = {(row["id"], row["engine"]) for row in memory}
    memory_skipped = {(row["id"], row["engine"]): row for row in memory_report["skipped"]}
    if (memory_keys != trial_means.keys() or len(memory_keys) != len(memory)
            or memory_skipped != skipped):
        raise ValueError("Timing and memory matrices differ")
    if inputs != hashes(source):
        raise ValueError("A measured harness input changed during the profile")

    timing = [
        {"id": id, "engine": engine, "meanNs": statistics.median(samples),
         "roundMeanMinNs": min(samples), "roundMeanMaxNs": max(samples)}
        for (id, engine), samples in sorted(trial_means.items())
    ]
    summary = {
        "revision": revision,
        "host": platform.node(),
        "deno": subprocess.check_output([args.deno, "--version"], text=True).splitlines(),
        "logicalCpu": args.cpu,
        "partition": args.partition,
        "rounds": args.rounds,
        "harnessSha256": inputs,
        "timing": timing,
        "skipped": list(skipped.values()),
        "memory": memory,
        "memoryCalibration": memory_report["calibration"],
        "memoryLogicalCpu": args.cpu,
    }
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(f"{len(timing)} equal-output timings")


if __name__ == "__main__":
    main()
