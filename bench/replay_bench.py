#!/usr/bin/env python3
"""Replay focused Chrono studies against committed implementations and one pinned harness."""

import argparse
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import platform
from statistics import mean, median
import subprocess
import sys
import tarfile

from profile import export_source
from run import ROOT, git

DATE_STUDIES = {
    "iso-start": "ISO week-year start from numeric year",
    "iso-week": "parse civil date and read ISO week",
    "invalid-date": "invalid civil date with Error result",
}
NATIVE_INPUTS = (
    "bench/peer_coverage_native.py",
    "bench/peer_coverage_native.rs",
    "bench/peer-coverage-native.lock",
    "bench/operations-results.json",
    "bench/operations_native.rs",
)
DENO_INPUTS = ("deno.json", "bench/peer.lock", "bench/operations-results.json")
DATE_INPUTS = (
    *DENO_INPUTS,
    "bench/datetime_boundaries.ts",
    "bench/peer_coverage_ical.ts",
    "tests/utils.deno.ts",
    "tests/timezones",
)
ADAPTIVE_INPUTS = (
    *DENO_INPUTS,
    "bench/peer_profile.ts",
    "bench/operations_bench.ts",
    "bench/peer_coverage_recurrence.ts",
    "bench/peer_coverage_ical.ts",
    "tests/utils.deno.ts",
    "tests/timezones",
)
ENGINES = ("Chrono", "ical.js")
RAMP_WINDOWS = (
    ("block 1", 0, 1),
    ("blocks 2–4", 1, 4),
    ("blocks 5–16", 4, 16),
    ("blocks 17–64", 16, 64),
    ("blocks 65–128", 64, 128),
)


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def stage_harness(revision, source, paths):
    names = git("ls-tree", "-r", "--name-only", revision, "--", *paths).splitlines()
    inputs = {}
    for path in paths:
        if path not in names and not any(name.startswith(path + "/") for name in names):
            raise ValueError(f"Harness input {path} is missing at {revision}")
    with subprocess.Popen(["git", "archive", revision, *paths], cwd=ROOT,
                          stdout=subprocess.PIPE) as archive:
        with tarfile.open(fileobj=archive.stdout, mode="r|") as entries:
            for entry in entries:
                if not entry.isfile():
                    continue
                path = source / entry.name
                content = entries.extractfile(entry).read()
                if not path.is_file() or path.read_bytes() != content:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(content)
                inputs[entry.name] = hashlib.sha256(content).hexdigest()
        if archive.wait() or set(inputs) != set(names):
            raise ValueError(f"Incomplete harness archive at {revision}")
    return inputs


def cpu_state(placement):
    topology = Path("/sys/devices/system/cpu")
    siblings = set()
    governors = {}
    for core in placement.split(","):
        folder = topology / f"cpu{int(core)}"
        siblings.update((folder / "topology/thread_siblings_list").read_text().strip().split(","))
        governor = folder / "cpufreq/scaling_governor"
        governors[core] = governor.read_text().strip() if governor.is_file() else None
    turbo = topology / "intel_pstate/no_turbo"
    relevant = {int(core) for core in placement.split(",")}
    for item in siblings:
        bounds = item.split("-")
        relevant.update(range(int(bounds[0]), int(bounds[-1]) + 1))
    stats = Path("/proc/stat").read_text().splitlines()
    return {
        "loadAverage": os.getloadavg(),
        "siblings": sorted(siblings),
        "governors": governors,
        "turboEnabled": turbo.read_text().strip() == "0" if turbo.is_file() else None,
        "cpuTicks": {
            row[0]: [int(value) for value in row[1:]]
            for row in (line.split() for line in stats)
            if row and row[0] in {f"cpu{core}" for core in relevant}
        },
    }


def deno_command(deno, mode, *args):
    flags = ("--json",) if mode == "bench" else ()
    return [deno, mode, *flags, "--lock=bench/peer.lock", "--frozen", *args]


def summarize_pairs(pairs):
    summary = []
    for (revision, cpu, mode), trials in sorted(pairs.items()):
        ratios = [row["chronoNs"] / row["peerNs"] for row in trials]
        ordered = sorted(ratios)
        row = {
            "implementation": revision, "cpu": cpu, "mode": mode,
            "chronoMedianNs": median(trial["chronoNs"] for trial in trials),
            "peerMedianNs": median(trial["peerNs"] for trial in trials),
            "medianPairedRatio": median(ratios),
            "medianInterval95OrBetter": [ordered[3], ordered[12]] if len(ratios) == 16 else None,
            "launchOrderMedians": {
                engine: median(ratio for ratio, trial in zip(ratios, trials)
                               if trial["first"] == engine)
                for engine in {trial["first"] for trial in trials}
            },
            "trials": trials,
        }
        summary.append(row)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new output directory in approved scratch storage")
    parser.add_argument("--revision", action="append", required=True)
    parser.add_argument("--harness", required=True)
    parser.add_argument("--cpu", action="append", required=True, help="logical CPU or comma-separated CPU set")
    parser.add_argument("--trial", type=int, default=0)
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--deno", default=str(Path.home() / ".deno/bin/deno"))
    parser.add_argument(
        "--study", choices=[*DATE_STUDIES, "civil-conversion", "month-next", "month-range", "ical", "rrule", "rrule-ramp", "ical-adaptive"],
        required=True,
    )
    parser.add_argument("--diagnostic", action="store_true", help="record timing-thread scheduler and process CPU time for iCalendar")
    args = parser.parse_args()
    if args.trial < 0 or args.rounds < 1 or (args.diagnostic and args.study != "ical"):
        parser.error("Provide a nonnegative trial, positive rounds, and use diagnostics only for iCalendar")
    placements = [",".join(str(int(core)) for core in cpu.split(",")) for cpu in args.cpu]
    if len(set(placements)) != len(placements):
        parser.error("Specify each CPU placement once")
    revisions = [git("rev-parse", f"{value}^{{commit}}") for value in args.revision]
    if len(set(revisions)) != len(revisions):
        parser.error("Specify each implementation once")
    harness = git("rev-parse", f"{args.harness}^{{commit}}")
    output = args.output.resolve()
    output.mkdir()
    env = {**os.environ, "TZ": "UTC", "NO_COLOR": "1", "PYTHONDONTWRITEBYTECODE": "1"}
    native = args.study in ("civil-conversion", "month-next", "month-range")
    isolated = args.study in ("ical", "rrule", "rrule-ramp")
    rule_flags = ["--rrule"] if args.study in ("rrule", "rrule-ramp") else []
    def capture(placement, command, cwd, path):
        before = cpu_state(placement)
        with path.open("x") as out:
            subprocess.run(["taskset", "-c", placement, *command], cwd=cwd, env=env, check=True, stdout=out)
        context = {"before": before, "after": cpu_state(placement), "command": command}
        path.with_suffix(path.suffix + ".context.json").write_text(json.dumps(context, indent=2) + "\n")

    if native:
        native_harness = output / "harness"
        inputs = stage_harness(harness, native_harness, NATIVE_INPUTS)
        env["GIT_DIR"] = git("rev-parse", "--absolute-git-dir")
    builds = {}
    for revision in revisions:
        directory = output / revision[:12]
        if native:
            subprocess.run(
                [sys.executable, str(native_harness / "bench/peer_coverage_native.py"),
                 "--revision", revision, "--build-dir", str(directory),
                 "--output", str(directory / "coverage.json")],
                env=env, check=True,
            )
            binary = directory / "target/release/chrono-native-peer-coverage"
            executable = {"path": str(binary), "sha256": sha256(binary)}
            if args.study == "month-range":
                fixtures = json.loads((directory / "fixtures.json").read_text())
                selected = [row for row in fixtures if row["id"] == "native.month-range"]
                if len(selected) != 1:
                    raise ValueError("Expected exactly one month-range fixture")
                (directory / "month-range.json").write_text(json.dumps(selected))
        else:
            export_source(revision, directory)
            paths = DATE_INPUTS if args.study in DATE_STUDIES else ADAPTIVE_INPUTS
            if isolated:
                paths = (*DENO_INPUTS, "bench/ical_short_profile.ts")
            inputs = stage_harness(harness, directory, paths)
            executable = {"deno": subprocess.check_output([args.deno, "--version"], text=True).splitlines()}
        receipt = {"implementation": revision, "harness": harness, "inputs": inputs,
                   "host": platform.node(), "executable": executable,
                   "study": args.study, "placements": placements}
        if native:
            receipt["rustc"] = subprocess.check_output(
                [str(Path.home() / ".cargo/bin/rustc"), "+nightly-2026-06-24", "--version"], text=True,
            ).strip()
        (directory / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
        builds[revision] = directory
        if isolated:
            for engine in ENGINES:
                capture(placements[0], deno_command(args.deno, "run", "bench/ical_short_profile.ts", engine, "check", *rule_flags),
                        directory, directory / f"check-{engine}.json")

    pairs = defaultdict(list)
    for trial in range(args.trial, args.trial + args.rounds):
        build_order = revisions if trial % 2 == 0 else revisions[::-1]
        placement_order = placements if trial // 2 % 2 == 0 else placements[::-1]
        print(f"{args.study} trial {trial}", flush=True)
        for placement in placement_order:
            for revision in build_order:
                directory = builds[revision]
                label = f"{placement}-{trial}"
                if native:
                    binary = str(directory / "target/release/chrono-native-peer-coverage")
                    run_args = ["--civil-conversion-study", str(trial)]
                    if args.study == "month-range":
                        run_args = ["month-range.json", "--timing", str(trial)]
                    elif args.study == "month-next":
                        run_args = ["--month-next-study", str(trial)]
                    path = directory / f"{label}.jsonl"
                    capture(placement, [binary, *run_args], directory, path)
                    if args.study == "month-range":
                        rows = [json.loads(line) for line in path.read_text().splitlines()]
                        values = {row["engine"]: row["meanNs"] for row in rows}
                        pairs[revision, placement, "month-range"].append({
                            "trial": trial, "first": rows[0]["engine"],
                            "chronoNs": values["Chrono"], "peerNs": values["Rust chrono"],
                        })
                elif args.study in DATE_STUDIES:
                    command = deno_command(
                        args.deno, "bench", "--allow-read=tests/timezones", "bench/datetime_boundaries.ts",
                        "--", str(trial), DATE_STUDIES[args.study],
                    )
                    capture(placement, command, directory, directory / f"{label}.json")
                elif args.study == "ical-adaptive":
                    command = deno_command(
                        args.deno, "run", "--allow-read=tests/timezones", "--allow-env=CHRONO_OPERATION_ROTATION",
                        "bench/peer_profile.ts", "recurrence", str(trial), "matrix", "wire.ical-raw",
                    )
                    capture(placement, command, directory, directory / f"{label}.json")
                else:
                    engine_order = ENGINES if trial % 2 == 0 else ENGINES[::-1]
                    modes = ("short", "steady") if trial // 2 % 2 == 0 else ("steady", "short")
                    if args.study == "rrule-ramp":
                        modes = ("ramp",)
                    for mode in modes:
                        samples = {}
                        for engine in engine_order:
                            diagnostic = ["--allow-all"] if args.diagnostic else []
                            command = deno_command(
                                args.deno, "run", *diagnostic, "bench/ical_short_profile.ts", engine, mode,
                                *(["--diagnostic"] if args.diagnostic else []), *rule_flags,
                            )
                            path = directory / f"{label}-{mode}-{engine}.json"
                            capture(placement, command, directory, path)
                            samples[engine] = json.loads(path.read_text())["samples"]
                        windows = RAMP_WINDOWS if mode == "ramp" else ((mode, 0, None),)
                        reduce = median if mode == "ramp" else mean
                        for phase, start, end in windows:
                            pairs[revision, placement, phase].append({
                                "trial": trial, "first": engine_order[0],
                                "chronoNs": reduce(samples["Chrono"][start:end]),
                                "peerNs": reduce(samples["ical.js"][start:end]),
                            })

    if pairs:
        (output / "summary.json").write_text(json.dumps(summarize_pairs(pairs), indent=2) + "\n")


if __name__ == "__main__":
    main()
