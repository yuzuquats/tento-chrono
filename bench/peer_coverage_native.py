#!/usr/bin/env python3
"""Check Rust fixture parity, optionally profile matched full-fixture queries."""

import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
from statistics import median
import tarfile
import io
import subprocess


ROOT = Path(__file__).resolve().parents[1]
BENCH = ROOT / "bench"
LOCK = "peer-coverage-native.lock"
VERSIONS = {"chrono": "0.4.42", "jiff": "0.2.15", "time": "0.3.44"}
PACKAGE = "chrono-native-peer-coverage"
MANIFEST = f"""[package]
name = "{PACKAGE}"
version = "0.0.0"
edition = "2024"

[dependencies]
chrono = "={VERSIONS['chrono']}"
jiff = "={VERSIONS['jiff']}"
time = {{ version = "={VERSIONS['time']}", features = ["parsing", "formatting"] }}
serde_json = "=1.0.145"
"""
# After the path dependency the caller appends, so it ends the dependency table.
FEATURES = """
[features]
count-alloc = []
"""
# Normalize dates to YYYY-MM-DD, instants to Unix seconds, and ranges to
# [start, end]. Partial dates and range rounding use explicit adapters.
EXPECTED = {
    'native.parse-date': '2024-02-29',
    'native.reject-date': True,
    'native.epoch-day': 19782,
    'native.midnight': 1709164800,
    'native.parse-instant': 1709204400,
    'native.parse-month': '2024-02',
    'native.month-format': '2024-02',
    'native.month-next': '2024-02',
    'native.month-prev': '2024-01',
    'native.month-range': ['2024-02-01', '2024-03-01'],
    'native.month-walk': '2033-12',
    'native.day-add': '2024-03-01',
    'native.month-add': [2024, 2, 31],
    'native.month-add-negative': '2022-12-31',
    'native.civil-convert': '2024-02-29',
    'native.partial-parse-day': '2024-02-29',
    'native.partial-parse-week': '2020-12-28',
    'native.partial-from-fields': '2024-02-29',
    'native.partial-format': 'yw-2020-53',
    'native.partial-start': '2020-12-28',
    'native.partial-end': '2024-03-01',
    'native.semantic-parse': ['2024-02-01', '2024-03-01'],
    'native.semantic-bounds': ['2024-02-01', '2024-03-01'],
    'native.day-walk': 366,
    'native.week-walk': 53,
    'native.month-pairs': 12,
    'native.year-walk': 5,
    'native.round': '2024-06-01',
    'native.range-round': ['2024-03-01', '2024-06-01'],
}


def build_identity(revision, binary):
    library_tree = subprocess.check_output(
        ["git", "rev-parse", f"{revision}:src"], cwd=ROOT, text=True,
    ).strip()
    return {
        "revision": revision,
        "libraryTree": library_tree,
        "binarySha256": hashlib.sha256(binary.read_bytes()).hexdigest(),
    }


def collect_timing(args, binary, fixtures, revision, env):
    all_runs = []
    for r in range(args.rounds):
        run = subprocess.run(["taskset", "-c", str(args.cpu), str(binary), str(fixtures), "--timing", str(r)],
                             check=True, capture_output=True, text=True, env=env)
        rows = [json.loads(line) for line in run.stdout.splitlines()]
        (args.build_dir / f"round-{r}.json").write_text(json.dumps(rows, indent=2)+"\n")
        indexed = {(row["id"], row["engine"]): row for row in rows}
        if len(indexed) != len(rows):
            raise ValueError("Duplicate native timing rows")
        all_runs.append(indexed)
    keys = set(all_runs[0])
    if any(set(run) != keys for run in all_runs):
        raise ValueError("inconsistent run matrix")
    timing = []
    for key in sorted(keys):
        samples = [run[key] for run in all_runs]
        timing.append({"id":key[0],"engine":key[1],
                       **{k:median(row[k] for row in samples) for k in ["meanNs","p95Ns","p99Ns"]},
                       "roundMeanMinNs":min(row["meanNs"] for row in samples),
                       "roundMeanMaxNs":max(row["meanNs"] for row in samples)})
    report = {**build_identity(revision, binary), "rounds": args.rounds, "timing": timing,
              "contract":"Full fixture query from stated text/fields through JSON Value normalization. Setup and formatting inside calls unless explicitly constant. Timings differ from isolated operations-results baseline and must never be mixed.",
              "cpu":args.cpu,"smtSiblings":Path(f"/sys/devices/system/cpu/cpu{args.cpu}/topology/thread_siblings_list").read_text().strip(),
              "versions":VERSIONS,"host":platform.node(),
              "rustc":subprocess.check_output(["rustc","+nightly-2026-06-24","--version"],env=env,text=True).strip(),
              "unavailable":[],
              "directDateUnsupported":[{"id":"native.month-add","engine":engine,"reason":"invalid 2024-02-31 cannot be represented as a native Date; timed composite carries anchor separately"} for engine in ["Rust chrono","Jiff","time"]],
              "caveats":["native.month-add uses explicit composite [year,month,anchor] records: chrono/Jiff shift valid month starts via calendar arithmetic; time advances supported Month fields; the original day remains separate. This is fixture equivalence, not native invalid-Date support.",
                         "Peers use explicit calendar compositions for partial dates, ranges and rounding; this measures complete fixture queries, not equivalent native API support.",
                         "Each operation materializes serde_json::Value; intermediate allocations and algorithm choices remain part of each implementation.",
                         "Percentiles describe 101 batch-average samples per process, aggregated by median across independent processes, not individual call latency."],
              "sourceSha256":{name:hashlib.sha256((BENCH/name).read_bytes()).hexdigest() for name in ["peer_coverage_native.rs","peer_coverage_native.py",LOCK]}}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({"timing":len(timing),"rounds":args.rounds}))

def collect_memory(args, build_dir, fixtures, revision, env):
    """Build the counting-allocator variant in its own target, so the timing
    binary is never the instrumented one, and record one pass per engine."""
    target = build_dir / "target-count-alloc"
    subprocess.run(
        ["cargo", "+nightly-2026-06-24", "build", "--release", "--locked",
         "--features", "count-alloc", "--target-dir", str(target)],
        cwd=build_dir, env=env, check=True,
    )
    binary = target / "release" / PACKAGE
    run = subprocess.run([str(binary), str(fixtures), "--memory"],
                         check=True, capture_output=True, text=True, env=env)
    lines = [json.loads(line) for line in run.stdout.splitlines()]
    calibration, rows = lines[0]["calibration"], lines[1:]
    keys = {(row["id"], row["engine"]) for row in rows}
    if len(keys) != len(rows):
        raise ValueError("Duplicate native memory rows")
    report = {
        **build_identity(revision, binary),
        "rounds": args.rounds, "kind": "rust-allocation", "metric": "allocated",
        "contract": "Bytes requested from the global allocator per full fixture query, "
                    "including serde_json::Value materialization; a realloc counts its new size.",
        "calibration": calibration, "versions": VERSIONS, "host": platform.node(),
        "memory": rows,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({"memory": len(rows)}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-dir", type=Path, required=True,
                        help="approved scratch directory for Cargo and its output")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--timing", action="store_true", help="fresh matched full-fixture query timings; includes normalization")
    parser.add_argument("--revision", default="HEAD")
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--cpu", type=int, default=12)
    parser.add_argument("--memory", action="store_true",
                        help="build with the counting allocator and record bytes allocated per call")
    args = parser.parse_args()

    baseline = json.loads((BENCH / "operations-results.json").read_text())
    ids = re.findall(r'"(native\.[a-z-]+)"', (BENCH / "operations_native.rs").read_text())
    if len(ids) != len(set(ids)) or set(ids) != set(EXPECTED):
        raise ValueError("Native benchmark ids changed. Review the coverage fixtures.")
    if set(ids) != {row["name"] for row in baseline["rust"]}:
        raise ValueError("Native benchmark ids differ from the recorded baseline.")

    revision = subprocess.check_output(
        ["git", "rev-parse", "--verify", "--end-of-options", args.revision + "^{commit}"],
        cwd=ROOT, text=True,
    ).strip()
    build_dir = args.build_dir.resolve()
    source = build_dir / "src"
    source.mkdir(parents=True, exist_ok=True)
    archive = subprocess.check_output(["git","archive",revision],cwd=ROOT)
    # Git archives restore commit timestamps. Extracting over the same path can
    # make Cargo reuse a library built for a different revision in this cache.
    snapshot = build_dir / f"source-{revision}"
    snapshot.mkdir(exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
        tar.extractall(snapshot, filter="data")
    manifest = MANIFEST + '\ntento-chrono = { path = ' + json.dumps(str(snapshot)) + ' }\n' + FEATURES
    (build_dir / "Cargo.toml").write_text(manifest)
    shutil.copyfile(BENCH / "peer_coverage_native.rs", source / "main.rs")
    shutil.copyfile(BENCH / LOCK, build_dir / "Cargo.lock")
    fixtures = build_dir / "fixtures.json"
    fixtures.write_text(json.dumps([{"id": name, "expected": EXPECTED[name]} for name in ids]))
    tool_env = {
        **os.environ,
        "PATH": str(Path.home() / ".cargo" / "bin") + os.pathsep + os.environ.get("PATH", ""),
    }
    if args.memory:
        return collect_memory(args, build_dir, fixtures, revision, tool_env)
    target = build_dir / "target"
    subprocess.run(
        ["cargo", "+nightly-2026-06-24", "build", "--release", "--locked", "--target-dir", str(target)],
        cwd=build_dir, env=tool_env, check=True,
    )
    if args.timing:
        return collect_timing(args, target / "release" / PACKAGE, fixtures, revision, tool_env)
    run = subprocess.run(
        [str(target / "release" / PACKAGE), str(fixtures)],
        text=True, capture_output=True, check=True,
    )
    rows = [json.loads(line) for line in run.stdout.splitlines()]
    pairs = {(row["id"], row["peer"]) for row in rows}
    if len(rows) != len(pairs) or pairs != {(name, peer) for name in ids for peer in VERSIONS}:
        raise ValueError("Native coverage returned an incomplete or duplicate workload matrix.")

    inputs = ("operations_native.rs", "peer_coverage_native.rs", "peer_coverage_native.py", LOCK)
    counts = {
        peer: dict(Counter(row["status"] for row in rows if row["peer"] == peer))
        for peer in VERSIONS
    }
    report = {
        **build_identity(revision, target / "release" / PACKAGE),
        "schemaVersion": 1,
        "kind": "rust-fixture-parity-no-timing",
        "workloadBaseline": baseline["revision"],
        "host": platform.node(),
        "versions": VERSIONS,
        "rustc": subprocess.check_output(["rustc", "--version"], env=tool_env, text=True).strip(),
        "sourceSha256": {
            name: hashlib.sha256((BENCH / name).read_bytes()).hexdigest() for name in inputs
        },
        "counts": counts,
        "rows": rows,
        "stderr": run.stderr,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(counts))


if __name__ == "__main__":
    main()
