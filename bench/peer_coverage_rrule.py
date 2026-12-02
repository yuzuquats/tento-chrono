#!/usr/bin/env python3
"""Check the pinned Rust rrule peer against the live TS recurrence fixtures."""

import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
from statistics import median
import subprocess

ROOT = Path(__file__).resolve().parents[1]
BENCH = ROOT / "bench"
LOCK = "peer-coverage-rrule.lock"
PACKAGE = "chrono-rrule-peer-coverage"
ENGINE = "rrule (Rust)"
TOOLCHAIN = "+nightly-2026-06-24"
VERSIONS = {
    "rrule": "0.14.0",
    "chrono": "0.4.42",
    "chrono-tz": "0.10.4",
    "serde": "1.0.228",
    "serde_json": "1.0.145",
}
MANIFEST = f"""[package]
name = "{PACKAGE}"
version = "0.0.0"
edition = "2024"

[dependencies]
rrule = "={VERSIONS['rrule']}"
chrono = "={VERSIONS['chrono']}"
serde = {{ version = "={VERSIONS['serde']}", features = ["derive"] }}
serde_json = "={VERSIONS['serde_json']}"

[features]
count-alloc = []
"""
CONTRACT = (
    "Each call runs the fixture query and materializes its normalized output strings "
    "or numeric epoch days. Parse-from-text calls include parsing on every invocation "
    "(wire parse rows and RFC-subset profile reads). Format-only, query, cursor and "
    "expansion calls start with prepared rules and bounds. Cursor calls create a "
    "fresh iterator and drain it through each civil boundary in turn. Neighbor and "
    "between queries use recurrence iteration with the fixture's exact inclusivity. "
    "Lunch expands Fridays with the exception applied, then selects the last "
    "eligible day in each month. Fixture setup, parity and JSON encoding are outside "
    "measurement. The rrule.js profile read compares the shared RFC fixture. "
    "Rust allocation counts requested bytes, including the new size on reallocation."
)
SOURCES = (
    "export_rrule_fixtures.ts",
    "filter_workloads.ts",
    "operations_bench.ts",
    "peer_coverage_recurrence.ts",
    "peer_coverage_rrule.py",
    "peer_coverage_rrule.rs",
    "peer.lock",
    LOCK,
)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n")


def run_rows(command, env):
    run = subprocess.run(command, env=env, text=True, capture_output=True, check=False)
    if run.returncode:
        raise SystemExit(f"{command[0]} failed ({run.returncode}):\n{run.stderr}")
    return [json.loads(line) for line in run.stdout.splitlines()]


def by_id(rows, expected_ids):
    indexed = {row["id"]: row for row in rows}
    if len(indexed) != len(rows) or set(indexed) != expected_ids:
        raise ValueError("rrule returned an incomplete or duplicate workload matrix")
    if any(row["engine"] != ENGINE for row in rows):
        raise ValueError("rrule returned an unexpected engine")
    return indexed


def export_fixtures(path, env):
    with path.open("w") as output:
        subprocess.run(
            [str(Path.home() / ".deno/bin/deno"), "run", "--frozen",
             "--lock=bench/peer.lock", "--allow-read=tests/timezones",
             "--allow-env=CHRONO_OPERATION_ROTATION", "bench/export_rrule_fixtures.ts"],
            cwd=ROOT, env=env, stdout=output, check=True,
        )
    fixtures = json.loads(path.read_text())
    ids = {row["id"] for row in fixtures}
    if len(ids) != len(fixtures) or not ids:
        raise ValueError("Expected unique, nonempty recurrence fixtures")
    return ids


def collect_timing(args, command, matched, build_dir, env):
    runs = []
    for trial in range(args.rounds):
        rotation = [str(trial)] if trial else []
        rows = run_rows(
            ["taskset", "-c", str(args.cpu), *command, "--timing", *rotation],
            env,
        )
        runs.append(by_id(rows, matched))
        write_json(build_dir / f"round-{trial}.json", rows)
    timing = []
    for workload in sorted(matched):
        samples = [run[workload] for run in runs]
        timing.append({
            "id": workload,
            "engine": ENGINE,
            **{key: median(row[key] for row in samples)
               for key in ("meanNs", "p95Ns", "p99Ns")},
            "roundMeanMinNs": min(row["meanNs"] for row in samples),
            "roundMeanMaxNs": max(row["meanNs"] for row in samples),
            "batch": samples[0]["batch"],
            "sampleCount": len(samples[0]["samples"]),
        })
    return {
        "kind": "rust-timing",
        "rounds": args.rounds,
        "cpu": args.cpu,
        "timing": timing,
        "caveats": [
            "Percentiles summarize 101 batch-average samples per process and are "
            "aggregated by median across rounds."
        ],
    }


def collect_memory(command, matched, env):
    calibration, *rows = run_rows([*command, "--memory"], env)
    calibration = calibration["calibration"]
    if calibration != {"none": 0, "bytes1000": 1000}:
        raise ValueError(f"Unexpected allocator calibration: {calibration}")
    by_id(rows, matched)
    print(json.dumps({"calibration": calibration}))
    return {
        "kind": "rust-allocation",
        "metric": "allocated",
        "calibration": calibration,
        "memory": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--revision", default="HEAD",
                        help="ref required at HEAD of the live TS fixture checkout")
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--cpu", type=int, default=12)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--timing", action="store_true")
    mode.add_argument("--memory", action="store_true")
    args = parser.parse_args()
    if args.rounds < 1 or args.cpu < 0:
        parser.error("Provide positive --rounds and a nonnegative --cpu")

    revision = git("rev-parse", "--verify", args.revision + "^{commit}")
    if git("rev-parse", "HEAD") != revision:
        parser.error("--revision must resolve to HEAD because fixtures use this checkout")
    dirty = bool(git("status", "--porcelain", "--", "."))
    env = {
        **os.environ,
        "PATH": str(Path.home() / ".cargo/bin") + os.pathsep + os.environ.get("PATH", ""),
        "TZ": "UTC",
        "NO_COLOR": "1",
    }
    build_dir = args.build_dir.resolve()
    source = build_dir / "src"
    source.mkdir(parents=True, exist_ok=True)
    (build_dir / "Cargo.toml").write_text(MANIFEST)
    shutil.copyfile(BENCH / "peer_coverage_rrule.rs", source / "main.rs")
    shutil.copyfile(BENCH / LOCK, build_dir / "Cargo.lock")
    fixtures = build_dir / "fixtures.json"
    ids = export_fixtures(fixtures, env)
    if git("rev-parse", "HEAD") != revision:
        raise SystemExit("HEAD changed while exporting fixtures. Run again for the new revision.")
    target = build_dir / ("target-count-alloc" if args.memory else "target")
    features = ["--features", "count-alloc"] if args.memory else []
    subprocess.run(
        ["cargo", TOOLCHAIN, "build", "--release", "--locked", "--target-dir",
         str(target), *features],
        cwd=build_dir, env=env, check=True,
    )
    command = [str(target / "release" / PACKAGE), str(fixtures)]
    parity = run_rows(command, env)
    by_id(parity, ids)
    counts = dict.fromkeys(("equal", "different", "unavailable"), 0)
    counts.update(Counter(row["status"] for row in parity))
    matched = {row["id"] for row in parity if row["status"] == "equal"}
    if args.timing:
        result = collect_timing(args, command, matched, build_dir, env)
    elif args.memory:
        result = collect_memory(command, matched, env)
    else:
        result = {"kind": "rust-fixture-parity-no-timing", "rows": parity}
    write_json(args.output, {
        "schemaVersion": 1,
        "revision": revision,
        "rounds": args.rounds,
        "workingTreeDirty": dirty,
        "host": platform.node(),
        "versions": VERSIONS,
        "rustc": subprocess.check_output(["rustc", TOOLCHAIN, "--version"], env=env, text=True).strip(),
        "contract": CONTRACT,
        "fixtureSha256": hashlib.sha256(fixtures.read_bytes()).hexdigest(),
        "sourceSha256": {
            name: hashlib.sha256((BENCH / name).read_bytes()).hexdigest()
            for name in SOURCES
        },
        "counts": counts,
        **result,
    })
    print(json.dumps({"mode": result["kind"], "counts": counts}))


if __name__ == "__main__":
    main()
