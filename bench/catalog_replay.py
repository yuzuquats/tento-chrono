#!/usr/bin/env python3
"""Validate a matched catalog replay and calculate each run's gap to its fastest peer."""

import argparse
from collections import defaultdict
import hashlib
import json
import math
import subprocess
from pathlib import Path
from statistics import mean, median

from peer_bench import HEAP_ENGINES, HEAP_WORKLOADS
from run import memory_summary

PARTITIONS = ("recurrence", "python-dateutil", "datetime", "native")
DIRECTORIES = {"python-dateutil": "dateutil"}
HEAP_METRICS = ("allocatedBytesPerExpansion", "observedPeakBytesAboveBaseline")


def read(path):
    return json.loads(path.read_text())


def digest(value):
    encoded = json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()
    return hashlib.sha256(encoded).hexdigest()


def native_summary(path, revision):
    rounds = []
    for file in sorted((path / "native").glob("round-*.jsonl")):
        rows = [json.loads(line) for line in file.read_text().splitlines()]
        by_engine = {(row["id"], row["engine"]): row for row in rows}
        if len(rows) != len(by_engine):
            raise ValueError(f"Duplicate native timings in {file}")
        rounds.append(by_engine)
    if len(rounds) != 5 or any(run.keys() != rounds[0].keys() for run in rounds):
        raise ValueError("Expected five native rounds with identical peer sets")
    return {
        "partition": "native",
        "rounds": len(rounds),
        "logicalCpu": 16,
        "measuredRevision": revision,
        "harnessSha256": read(path / "native-build/coverage.json")["sourceSha256"],
        "timing": [
            {"id": id, "engine": engine,
             **{name: median(run[id, engine][name] for run in rounds)
                for name in ("meanNs", "p95Ns", "p99Ns")}}
            for id, engine in sorted(rounds[0])
        ],
    }


def require_same_inputs(before, after, paths):
    subprocess.run(
        ["git", "-C", str(Path(__file__).resolve().parents[1]), "diff", "--exit-code",
         before, after, "--", *paths],
        check=True, stdout=subprocess.DEVNULL,
    )


def load_replay(path, native, revision=None):
    batch = read(path / "batch/summary.json")
    typescript_revision = batch["revision"]
    revision = revision or typescript_revision
    require_same_inputs(revision, native["measuredRevision"], ("src", "Cargo.toml", "Cargo.lock"))
    require_same_inputs(
        typescript_revision, revision,
        ("chrono", "deno.json", "tests/utils.deno.ts", "tests/timezones"),
    )
    if native["rounds"] != batch["rounds"]:
        raise ValueError(f"Round count differs for native measurements in {path}")
    if typescript_revision != revision:
        batch = {**batch, "revision": revision, "measuredRevision": typescript_revision}
    runs = []
    for partition in PARTITIONS:
        if partition == "native":
            runs.append({**native, "revision": revision})
            continue
        summary = read(path / DIRECTORIES.get(partition, partition) / "summary.json")
        if summary["revision"] != typescript_revision or summary["rounds"] != batch["rounds"]:
            raise ValueError(f"Source revision or round count differs for {partition} in {path}")
        if typescript_revision != revision:
            summary = {**summary, "revision": revision, "measuredRevision": typescript_revision}
        runs.append({**summary, "partition": partition})
    return {"runs": runs, "batch": batch}


def catalog_rows(profile):
    rows = defaultdict(dict)

    def add(partition, records, id_key, metric):
        for row in records:
            key = (partition, row[id_key], metric)
            engine = row["engine"]
            value = row[metric]
            if engine in rows[key]:
                raise ValueError(f"Duplicate {key} for {engine}")
            if type(value) not in (int, float) or value <= 0 or not math.isfinite(value):
                raise ValueError(f"Invalid {metric} for {key} and {engine}")
            rows[key][engine] = value

    if sorted(run["partition"] for run in profile["runs"]) != sorted(PARTITIONS):
        raise ValueError("Catalog partitions differ from the pinned layout")
    for partition in profile["runs"]:
        add(partition["partition"], partition["timing"], "id", "meanNs")
    batch = profile["batch"]
    add("batch", batch["timing"], "workload", "avg")
    # held-result bytes have their own scaled control outside the site catalog
    for metric in HEAP_METRICS:
        add("heap", batch["heap"], "workload", metric)
    return rows


def observation_hashes(replay, native_fixtures):
    result = {}
    for partition in PARTITIONS:
        if partition == "native":
            result[partition] = {
                row["id"]: digest(row["expected"]) for row in native_fixtures
            }
        else:
            path = replay / DIRECTORIES.get(partition, partition) / "source/bench/operations-results.json"
            result[partition] = {
                row["name"]: row["outputSha256"] for row in read(path)["typescript"]
            }
    batch = read(replay / "batch/observations.json")
    names = {row["workload"]: row for row in batch}
    if len(names) != len(batch):
        raise ValueError(f"Duplicate batch observation in {replay}")
    for partition in ("batch", "heap"):
        result[partition] = {
            name.removeprefix("Recurrence · ") if partition == "heap" else name: row["outputSha256"]
            for name, row in names.items()
            if partition == "batch" or name.startswith("Recurrence · ")
        }
    return result, {name: set(row["engines"]) for name, row in names.items()}


def round_rows(path, native, rounds):
    captures = []
    for trial in range(rounds):
        runs = []
        for partition in ("recurrence", "datetime"):
            capture = read(path / partition / f"round-{trial + 1}.json")
            runs.append({
                "partition": partition,
                "timing": [{**row, "meanNs": mean(row["samples"])} for row in capture["timing"]],
            })
        dateutil = path / "dateutil"
        python_and_chrono = [
            row
            for engine in ("chrono", "python")
            for row in read(dateutil / f"{engine}-{trial}.json")["timing"]
        ]
        runs.append({
            "partition": "python-dateutil",
            "timing": [{**row, "meanNs": mean(row["samples"])} for row in python_and_chrono],
        })
        runs.append({
            "partition": "native",
            "timing": [json.loads(line) for line in
                       (native / "native" / f"round-{trial}.jsonl").read_text().splitlines()],
        })

        batch = path / "batch"
        timing = [
            {"workload": row["group"], "engine": row["name"], "avg": row["results"][0]["ok"]["avg"]}
            for row in read(batch / f"timing-{trial + 1}.json")["benches"]
        ]
        heap = []
        for index, workload in enumerate(HEAP_WORKLOADS, start=1):
            for engine in HEAP_ENGINES:
                stem = batch / f"heap-{trial + 1}-{index}-{engine.lower()}"
                stats = memory_summary(
                    stem.with_name(stem.name + ".gc.log"),
                    stem.with_name(stem.name + ".jsonl"),
                )
                heap.append({"workload": workload, "engine": engine, **stats})
        captures.append(catalog_rows({"runs": runs, "batch": {"timing": timing, "heap": heap}}))
    return captures


def relative_to_peer(values, paired=()):
    peers = [(value, engine) for engine, value in values.items() if engine != "Chrono"]
    if not peers or "Chrono" not in values:
        raise ValueError(f"Missing Chrono or a comparable peer: {values}")
    peer, engine = min(peers)
    result = {"values": values, "bestPeer": engine, "ratioToBestPeer": values["Chrono"] / peer}
    if paired:
        if any(run.keys() != values.keys() for run in paired):
            raise ValueError("A paired trial changed the peer set")
        result["medianPairedRatioToBestPeer"] = median(run["Chrono"] / run[engine] for run in paired)
    return result


def compare(frozen, baseline, updated, baseline_path, updated_path, baseline_native, updated_native):
    historical_rows = catalog_rows(frozen)
    before_rows = catalog_rows(baseline)
    after_rows = catalog_rows(updated)
    expected = set(historical_rows)
    for label, rows in (("baseline", before_rows), ("updated", after_rows)):
        if rows.keys() != expected:
            raise ValueError(f"{label} catalog differs. Missing {expected - rows.keys()}, extra {rows.keys() - expected}")
    before_trials = round_rows(baseline_path, baseline_native, baseline["batch"]["rounds"])
    after_trials = round_rows(updated_path, updated_native, updated["batch"]["rounds"])
    if any(trial.keys() != expected for trial in (*before_trials, *after_trials)):
        raise ValueError("Paired trial workload IDs differ from the catalog")
    before_hashes, before_batch = observation_hashes(
        baseline_path, read(baseline_native / "native-build/fixtures.json"),
    )
    after_hashes, after_batch = observation_hashes(
        updated_path, read(updated_native / "native-build/fixtures.json"),
    )
    rows = []
    for key in sorted(expected):
        partition, id, metric = key
        peer_set = set(historical_rows[key])
        if set(before_rows[key]) != peer_set or set(after_rows[key]) != peer_set:
            raise ValueError(f"Peer set changed for {key}")
        if partition == "batch" and (before_batch[id] != peer_set or after_batch[id] != peer_set):
            raise ValueError(f"Batch preflight peer set changed for {id}")
        if partition == "heap":
            batch_name = f"Recurrence · {id}"
            if before_batch[batch_name] != peer_set or after_batch[batch_name] != peer_set:
                raise ValueError(f"Heap preflight peer set changed for {id}")
        expected_hash = before_hashes[partition][id]
        if after_hashes[partition][id] != expected_hash:
            raise ValueError(f"Fixture output changed for {key}")
        unit = "bytes" if partition == "heap" else "ns"
        rows.append({
            "partition": partition, "id": id, "metric": metric, "unit": unit,
            "ranked": partition != "datetime", "outputSha256": expected_hash,
            "baseline": relative_to_peer(before_rows[key], [trial[key] for trial in before_trials]),
            "updated": relative_to_peer(after_rows[key], [trial[key] for trial in after_trials]),
            "historical": relative_to_peer(historical_rows[key]),
        })
    counts = (len(rows), len({row["id"] for row in rows}), sum(row["ranked"] for row in rows))
    if counts != (153, 151, 80):
        raise ValueError(f"Unexpected catalog counts: {counts}")
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frozen", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--updated", type=Path, required=True)
    parser.add_argument("--native", type=Path, required=True, help="baseline or shared native build and five CPU 16 runs")
    parser.add_argument("--native-revision", required=True, help="source commit of the baseline or shared native executable")
    parser.add_argument("--updated-native", type=Path, help="separate updated native build and five CPU 16 runs")
    parser.add_argument("--updated-native-revision", help="source commit of the updated native executable")
    parser.add_argument("--output", type=Path, required=True, help="new evidence directory")
    args = parser.parse_args()
    if bool(args.updated_native) != bool(args.updated_native_revision):
        parser.error("Provide both the updated native capture and its revision")
    before_native = native_summary(args.native, args.native_revision)
    updated_path = args.updated_native or args.native
    after_native = (
        native_summary(updated_path, args.updated_native_revision)
        if args.updated_native else before_native
    )
    baseline = load_replay(args.baseline, before_native)
    updated = load_replay(args.updated, after_native, args.updated_native_revision)
    frozen = read(args.frozen)
    rows = compare(frozen, baseline, updated, args.baseline, args.updated, args.native, updated_path)
    args.output.mkdir()
    for name, value in (("baseline", baseline), ("updated", updated)):
        (args.output / f"{name}-profile.json").write_text(json.dumps(value, indent=2) + "\n")
    manifest = [
        {key: row[key] for key in ("partition", "id", "metric", "unit", "ranked", "outputSha256")}
        | {"engines": sorted(row["baseline"]["values"])}
        for row in rows
    ]
    (args.output / "catalog-fixtures.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (args.output / "catalog-comparison.json").write_text(json.dumps(rows, indent=2) + "\n")
    for series in ("baseline", "updated"):
        slower = [row for row in rows if row["ranked"] and (row[series]["ratioToBestPeer"] or 0) > 1]
        print(f"{series}: {80 - len(slower)}/80 ranked comparisons at or below the peer median")
        for row in slower:
            value = row[series]
            print(f"  {row['id']}: {value['ratioToBestPeer']:.3f}× {value['bestPeer']}")


if __name__ == "__main__":
    main()
