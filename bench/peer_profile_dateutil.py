#!/usr/bin/env python3
"""Compare the same recurrence observations in Python dateutil and Chrono."""

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import statistics
import subprocess
import sys
import tarfile
import time
import gc
import tracemalloc

import dateutil
from dateutil.rrule import rruleset, rrulestr

ROOT = Path(__file__).resolve().parents[1]
ENGINE = "python-dateutil"
VERSION = "2.8.2"
COUNT = "query.dateutil-count"
LINES = "DTSTART:20260101T090000Z\nRRULE:FREQ=DAILY;COUNT=365"
SHORT = "DTSTART:20260101T090000Z\nRRULE:FREQ=DAILY;COUNT=3"
LOW = datetime(2026, 3, 1, 9, tzinfo=timezone.utc)
HIGH = datetime(2026, 3, 8, 9, tzinfo=timezone.utc)
EXCEPTION = datetime(2026, 1, 2, 9, tzinfo=timezone.utc)
INPUTS = (
    "peer_profile_dateutil.py", "peer_profile_dateutil.ts", "operations_bench.ts",
    "operations-results.json", "allocation.ts",
)


def stamp(value):
    return value.isoformat().replace("+00:00", "Z")


def uncached_rule():
    return rrulestr(LINES, cache=False)


def cases():
    rule = uncached_rule()
    cached = rrulestr(LINES, cache=True)

    def build():
        prepared = rruleset(cache=False)
        prepared.rrule(rule)
        prepared.exdate(EXCEPTION)
        return prepared

    prepared_set = build()
    return {
        "profile.read-dateutil": lambda: [stamp(x) for x in rrulestr(SHORT, cache=False)],
        "query.dateutil-at": lambda: stamp(rule[179]),
        "query.dateutil-at-cached": lambda: stamp(cached[179]),
        "query.dateutil-slice": lambda: [stamp(x) for x in rule[59:67:2]],
        COUNT: lambda: uncached_rule().count(),
        "query.dateutil-contains": lambda: LOW in rule,
        "query.dateutil-before": lambda: stamp(rule.before(LOW)),
        "query.dateutil-after": lambda: stamp(rule.after(LOW)),
        "query.dateutil-between": lambda: [stamp(x) for x in rule.between(LOW, HIGH, inc=True)],
        "query.dateutil-xafter": lambda: [stamp(x) for x in rule.xafter(LOW, count=7)],
        "query.dateutil-replace": lambda: rule.replace(count=3).count(),
        "query.dateutil-set-build": lambda: build().count(),
        "query.dateutil-set-traverse": lambda: [stamp(x) for x in prepared_set],
    }


def timed_block(workload, run, iterations):
    if workload == COUNT:
        # dateutil memoizes the length even with cache=False. Prepare one rule
        # per call outside the timer so the no-cache fixture counts each time.
        rules = [uncached_rule() for _ in range(iterations)]
        start = time.perf_counter_ns()
        for rule in rules:
            rule.count()
    else:
        start = time.perf_counter_ns()
        for _ in range(iterations):
            run()
    return time.perf_counter_ns() - start


def warm_count():
    """Match the isolated warm count in dateutil_count_profile.ts."""

    def prepare(iterations):
        return [uncached_rule() for _ in range(iterations)]

    def count_block(rules):
        total = 0
        for rule in rules:
            total += rule.count()
        if total != len(rules) * 365:
            raise ValueError("Different count output")

    count_block(prepare(1200))
    iterations = 200
    samples = []
    for _ in range(8):
        rules = prepare(iterations)
        cpu_start = time.process_time_ns()
        wall_start = time.perf_counter_ns()
        count_block(rules)
        wall_us = (time.perf_counter_ns() - wall_start) / 1000
        cpu_us = (time.process_time_ns() - cpu_start) / 1000
        samples.append({"cpuUs": cpu_us / iterations, "wallUs": wall_us / iterations})
    return {"iterations": iterations, "samples": samples}


def peak_block(workload, run):
    """Peak traced bytes above the starting level during one call.

    CPython frees by reference count as it goes and tracemalloc keeps only the
    current and peak totals, so this is the call's working set, not the bytes
    it allocated in total. The catalog labels it as a peak (BT-4)."""
    rule = uncached_rule() if workload == COUNT else None
    gc.collect()
    tracemalloc.reset_peak()
    start, _ = tracemalloc.get_traced_memory()
    if rule is None:
        result = run()
    else:
        result = rule.count()
    _, peak = tracemalloc.get_traced_memory()
    del result
    return peak - start


def calibrate_peak():
    """No call has no peak, and a 100,000-int list has at least its 800 KB of slots."""
    tracemalloc.reset_peak()
    start, _ = tracemalloc.get_traced_memory()
    _, none = tracemalloc.get_traced_memory()
    tracemalloc.reset_peak()
    start, _ = tracemalloc.get_traced_memory()
    held = list(range(100_000))
    _, peak = tracemalloc.get_traced_memory()
    del held
    result = {"none": none - start if none > start else 0, "list100000": peak - start}
    if result["list100000"] < 800_000:
        raise ValueError(f"tracemalloc calibration failed: {result}")
    return result


def memory_worker(expected):
    tracemalloc.start()
    calibration = calibrate_peak()
    memory = []
    for workload, run in cases().items():
        result = run()
        if result != expected[workload]["result"]:
            raise ValueError(f"Different output on {workload}")
        for _ in range(64):
            run()
        samples = sorted(peak_block(workload, run) for _ in range(15))
        memory.append({
            "id": workload, "engine": ENGINE, "metric": "peak",
            "bytesPerCall": samples[len(samples) // 2], "samples": samples,
        })
    tracemalloc.stop()
    return {"mode": "memory", "calibration": calibration, "memory": memory}


def worker(trial, expected):
    entries = list(cases().items())
    offset = trial % len(entries)
    timing = []
    for workload, run in entries[offset:] + entries[:offset]:
        result = run()
        ref = expected[workload]
        encoded = json.dumps(result, separators=(",", ":"), ensure_ascii=False).encode()
        digest = hashlib.sha256(encoded).hexdigest()
        if result != ref["result"] or digest != ref["outputSha256"]:
            raise ValueError(f"Different output on {workload}")
        iterations = 1
        while timed_block(workload, run, iterations) < 750_000 and iterations < 262_144:
            iterations *= 2
        timed_block(workload, run, iterations)
        samples = [timed_block(workload, run, iterations) / iterations for _ in range(15)]
        timing.append({
            "id": workload, "engine": ENGINE, "iterations": iterations,
            "samples": samples, "outputSha256": digest,
        })
    return {"trial": trial, "timing": timing}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--cpu", type=int, default=14)
    parser.add_argument("--deno", default=str(Path.home() / ".deno" / "bin" / "deno"))
    parser.add_argument("--revision", default="HEAD")
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--worker", type=int)
    parser.add_argument("--warm-count", action="store_true", help="run only the isolated warm count")
    parser.add_argument("--expected", type=Path)
    parser.add_argument("--memory", action="store_true",
                        help="also record V8 allocated bytes and CPython peak traced bytes")
    args = parser.parse_args()
    if dateutil.__version__ != VERSION:
        raise SystemExit(f"Expected {ENGINE} {VERSION}, found {dateutil.__version__}")
    if args.warm_count:
        print(json.dumps(warm_count()))
        return
    if args.worker is not None:
        report = json.loads(args.expected.read_text())
        expected = {row["id"]: row for row in report["timing"]}
        print(json.dumps(memory_worker(expected) if args.memory else worker(args.worker, expected)))
        return
    if args.output is None or args.rounds < 1:
        parser.error("Provide a new --output directory and positive --rounds")

    revision = subprocess.check_output(
        ["git", "rev-parse", "--verify", "--end-of-options", args.revision + "^{commit}"],
        cwd=ROOT, text=True,
    ).strip()
    output = args.output.resolve()
    output.mkdir(parents=True)
    source = output / "source"
    source.mkdir()
    archive = subprocess.Popen(["git", "archive", revision], cwd=ROOT, stdout=subprocess.PIPE)
    with tarfile.open(fileobj=archive.stdout, mode="r|") as tar:
        tar.extractall(source, filter="data")
    if archive.wait():
        raise RuntimeError(f"Failed to export {revision}")
    for name in INPUTS:
        shutil.copyfile(ROOT / "bench" / name, source / "bench" / name)
    env = {**os.environ, "TZ": "UTC", "NO_COLOR": "1"}
    means = defaultdict(list)
    for trial in range(args.rounds):
        chrono = output / f"chrono-{trial}.json"
        python = output / f"python-{trial}.json"
        commands = (
            (chrono, [
                args.deno, "run", "--lock=bench/deno.lock", "--frozen",
                "--allow-read=tests/timezones", "--allow-env=CHRONO_OPERATION_ROTATION",
                "bench/peer_profile_dateutil.ts", str(trial),
            ]),
            (python, [
                sys.executable, "bench/peer_profile_dateutil.py",
                "--worker", str(trial), "--expected", str(chrono),
            ]),
        )
        for path, command in commands:
            with path.open("x") as capture:
                subprocess.run(
                    ["taskset", "-c", str(args.cpu), *command],
                    cwd=source, env=env, stdout=capture, check=True,
                )
            for row in json.loads(path.read_text())["timing"]:
                means[row["id"], row["engine"]].append(statistics.mean(row["samples"]))
    if len(means) != 26 or any(len(samples) != args.rounds for samples in means.values()):
        raise ValueError("Incomplete dateutil timing matrix")

    report = {
        "revision": revision,
        "rounds": args.rounds,
        "host": platform.node(),
        "logicalCpu": args.cpu,
        "python": sys.version,
        "dateutil": dateutil.__version__,
        "deno": subprocess.check_output([args.deno, "--version"], text=True).splitlines(),
        "contract": (
            "Equal task observations through scalar/string/list materialization. "
            "Imports and prepared fixtures are outside timing. The no-cache count "
            "uses freshly prepared Python rules and excludes their construction. "
            "Async Chrono includes await overhead. Means are medians of process means."
        ),
        "harnessSha256": {
            name: hashlib.sha256((source / "bench" / name).read_bytes()).hexdigest()
            for name in (*INPUTS, "deno.lock")
        },
        "timing": [
            {
                "id": workload, "engine": engine, "meanNs": statistics.median(samples),
                "roundMeanMinNs": min(samples), "roundMeanMaxNs": max(samples),
            }
            for (workload, engine), samples in sorted(means.items())
        ],
    }
    if args.memory:
        memory = []
        calibration = {}
        commands = (
            ("Chrono", [
                args.deno, "run", "--lock=bench/deno.lock", "--frozen",
                "--allow-read=tests/timezones", "--allow-env=CHRONO_OPERATION_ROTATION",
                "--v8-flags=--expose-gc,--min-semi-space-size=64,--max-semi-space-size=64",
                "bench/peer_profile_dateutil.ts", "0", "memory",
            ]),
            (ENGINE, [
                sys.executable, "bench/peer_profile_dateutil.py", "--worker", "0",
                "--expected", str(output / "chrono-0.json"), "--memory",
            ]),
        )
        for index, (engine, command) in enumerate(commands):
            path = output / f"memory-{index}.json"
            with path.open("x") as capture:
                subprocess.run(command, cwd=source, env=env, stdout=capture, check=True)
            result = json.loads(path.read_text())
            calibration[engine] = result["calibration"]
            memory.extend(
                {"metric": "allocated", **row} if engine == "Chrono" else row
                for row in result["memory"]
            )
        if len(memory) != len(means) or {(row["id"], row["engine"]) for row in memory} != means.keys():
            raise ValueError("Dateutil timing and memory matrices differ")
        report.update(memory=memory, memoryCalibration=calibration)
    (output / "summary.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"{len(means)} equal-output timing rows: {output / 'summary.json'}")


if __name__ == "__main__":
    main()
