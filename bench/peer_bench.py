#!/usr/bin/env python3
"""Run locked, matched Chrono and JavaScript library benchmarks."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess

from profile import export_source
from run import ROOT, git, medians, memory_summary

HEAP_WORKLOADS = ("last weekday × 120", "secondly UTC × 5,000")
HEAP_ENGINES = ("Chrono", "rrule.js", "ical.js")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory for raw evidence and summary.json")
    parser.add_argument("--revision", default="HEAD", help="Chrono implementation to benchmark")
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--cpu", type=int, help="pin Deno processes with Linux taskset")
    parser.add_argument("--deno", default="deno")
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")

    revision = git("rev-parse", args.revision + "^{commit}")
    output = args.output.resolve()
    output.mkdir(parents=True)
    source = output / "source"
    export_source(revision, source)
    harness_names = ("peer_bench.ts", "peer_coverage_ical.ts", "peer.lock")
    for name in harness_names:
        shutil.copyfile(ROOT / "bench" / name, source / "bench" / name)
    command = [args.deno]
    if args.cpu is not None:
        command = ["taskset", "-c", str(args.cpu), *command]
    flags = ["--lock=bench/peer.lock", "--frozen", "--allow-read=tests/timezones",
             "--allow-env=CHRONO_PEER_ROTATION"]
    env = {**os.environ, "TZ": "UTC", "NO_COLOR": "1"}
    entry = "bench/peer_bench.ts"

    def run(mode, options, destination, *, extra=(), trial=0, stderr=None):
        with destination.open("xb") as capture:
            subprocess.run([*command, mode, *flags, *options, entry, *extra],
                           check=True, cwd=source, stdout=capture, stderr=stderr,
                           env={**env, "CHRONO_PEER_ROTATION": str(trial)})

    diagnostic = output / "dst.json"
    run("run", [], diagnostic, extra=["--dst"])

    timings = {}
    for trial in range(args.rounds):
        print(f"warm timing round {trial + 1}/{args.rounds}", flush=True)
        raw = output / f"timing-{trial + 1}.json"
        run("bench", ["--json"], raw, trial=trial)
        for row in json.loads(raw.read_text())["benches"]:
            stats = row["results"][0]["ok"]
            timings.setdefault((row["group"], row["name"]), []).append({
                key: stats[key] for key in ("n", "avg", "p75", "p99")
            })

    heap = {}
    for trial in range(args.rounds):
        print(f"heap round {trial + 1}/{args.rounds}", flush=True)
        engine_start = trial % len(HEAP_ENGINES)
        for index, workload in enumerate(HEAP_WORKLOADS, start=1):
            for engine in HEAP_ENGINES[engine_start:] + HEAP_ENGINES[:engine_start]:
                name = f"heap-{trial + 1}-{index}-{engine.lower()}"
                marks = output / f"{name}.jsonl"
                trace = output / f"{name}.gc.log"
                with marks.open("xb") as stderr:
                    run("run", ["--v8-flags=--expose-gc,--trace-gc-nvp"], trace,
                        extra=[f"Recurrence · {workload}", engine], stderr=stderr)
                heap.setdefault((workload, engine), []).append(memory_summary(trace, marks))

    def rows(values):
        if any(len(samples) != args.rounds for samples in values.values()):
            raise ValueError("Incomplete sample set")
        return [{"workload": workload, "engine": engine, **medians(samples)}
                for (workload, engine), samples in values.items()]

    report = {
        "schemaVersion": 1,
        "revision": revision,
        "tree": git("rev-parse", revision + "^{tree}"),
        "host": platform.node(),
        "platform": platform.platform(),
        "logicalCpu": args.cpu,
        "deno": subprocess.check_output([*command, "--version"], text=True).splitlines(),
        "rounds": args.rounds,
        "harnessSha256": {name: hashlib.sha256((source / "bench" / name).read_bytes()).hexdigest()
                          for name in harness_names},
        "timing": rows(timings),
        "heap": rows(heap),
        "losAngelesDaily0900Differences": json.loads(diagnostic.read_text()),
    }
    (output / "summary.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
