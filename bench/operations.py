#!/usr/bin/env python3
"""Measure the public TypeScript and Rust operations at a fixed Git revision."""
import argparse
import csv
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
from statistics import median
import subprocess
import sys
import tomllib

from profile import export_source
from run import ROOT, git

TS_COLUMNS = {"avg": "meanNs", "p75": "p75Ns", "p99": "p99Ns"}
RUST_COLUMNS = {"avg": "meanNs", "p50": "p50Ns", "p95": "p95Ns", "p99": "p99Ns"}
SOURCE_NAMES = ("operations.py", "operations_bench.ts", "operations_native.rs", "operations-native.lock")


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_native(source, output, cargo, env, target):
    native = output / "native"
    (native / "src").mkdir(parents=True)
    shutil.copyfile(ROOT / "bench/operations_native.rs", native / "src/main.rs")
    shutil.copyfile(ROOT / "bench/operations-native.lock", native / "Cargo.lock")
    # The lockfile uses the same probe package name as the absolute baseline.
    (native / "Cargo.toml").write_text(
        '[package]\nname = "chrono-native-profile"\nversion = "0.0.0"\nedition = "2024"\n'
        '[dependencies]\ntento-chrono = { path = ' + json.dumps(str(source)) + " }\n"
    )
    toolchain = tomllib.loads((source / "rust-toolchain.toml").read_text())["toolchain"]["channel"]
    suffix = ".exe" if os.name == "nt" else ""
    subprocess.run([cargo, "+" + toolchain, "build", "--release", "--locked",
                    "--target-dir", str(target)],
                   cwd=native, env=env, check=True)
    return target / "release" / ("chrono-native-profile" + suffix), toolchain


def stats(samples, columns):
    return {
        **{name: median(run[key] for run in samples) for key, name in columns.items()},
        "roundMeanMinNs": min(run["avg"] for run in samples),
        "roundMeanMaxNs": max(run["avg"] for run in samples),
    }


def collect_typescript(output, rounds):
    manifest = json.loads((output / "manifest.json").read_text())
    by_id = {row["name"]: row for row in manifest}
    if len(by_id) != len(manifest):
        raise ValueError("Duplicate TypeScript workload IDs")
    runs = []
    for i in range(rounds):
        benches = json.loads((output / f"typescript-{i}.json").read_text())["benches"]
        if len(benches) != len(manifest) or {row["name"] for row in benches} != by_id.keys():
            raise ValueError(f"TypeScript run {i} differs from the manifest")
        if any(row["group"] != by_id[row["name"]]["group"] for row in benches):
            raise ValueError(f"TypeScript run {i} has a different group assignment")
        runs.append({row["name"]: row["results"][0]["ok"] for row in benches})
    return [
        {**entry, **stats([run[entry["name"]] for run in runs], TS_COLUMNS)}
        for entry in manifest
    ]


def collect_native(output, rounds):
    runs = []
    for i in range(rounds):
        rows = [json.loads(line) for line in (output / f"native-{i}.jsonl").read_text().splitlines()]
        run = {row["name"]: row for row in rows}
        if len(run) != len(rows) or (runs and run.keys() != runs[0].keys()):
            raise ValueError(f"Native run {i} differs from its manifest")
        runs.append(run)

    result = []
    for name, first in runs[0].items():
        samples = [run[name] for run in runs]
        fields = ("api", "input", "checked", "batch")
        if any(any(run[key] != first[key] for key in fields) for run in samples):
            raise ValueError(f"Native workload {name} changed between runs")
        result.append({
            "name": name, "group": "Native Rust",
            **{key: first[key] for key in ("api", "input", "batch")},
            "outputSha256": hashlib.sha256(first["checked"].encode()).hexdigest(),
            **stats(samples, RUST_COLUMNS),
        })
    return result


def summarize(output, source, revision, rounds, cpu, deno_version, rustc):
    report = {
        "schemaVersion": 1,
        "units": {"timing": "ns per benchmark call or batch described by input"},
        "revision": revision,
        "tree": git("rev-parse", revision + "^{tree}"),
        "host": platform.node(),
        "platform": platform.platform(),
        "logicalCpu": cpu,
        "rounds": rounds,
        "deno": deno_version,
        "rustc": rustc,
        "harnessSha256": {
            **{name: sha256(ROOT / "bench" / name) for name in SOURCE_NAMES},
            "deno.lock": sha256(source / "bench/deno.lock"),
        },
        "typescript": collect_typescript(output, rounds),
        "rust": collect_native(output, rounds),
    }
    peer_summary = output / "peers/summary.json"
    if peer_summary.is_file():
        peers = json.loads(peer_summary.read_text())
        for key in ("revision", "tree", "host", "logicalCpu", "rounds", "deno"):
            if peers[key] != report[key]:
                raise ValueError(f"Peer and operation runs differ in {key}")
        report["harnessSha256"]["peer_bench.py"] = sha256(ROOT / "bench/peer_bench.py")
        report["peerComparison"] = peers
    (output / "summary.json").write_text(json.dumps(report, indent=2) + "\n")
    with (output / "operations.csv").open("w", newline="") as stream:
        columns = ("runtime", "group", "name", "api", "input", "batch", "meanNs", "p50Ns", "p75Ns",
                   "p95Ns", "p99Ns", "roundMeanMinNs", "roundMeanMaxNs", "outputSha256")
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader()
        for runtime in ("typescript", "rust"):
            writer.writerows({"runtime": runtime, **row} for row in report[runtime])
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory for raw captures and summary tables")
    parser.add_argument("--revision", default="HEAD")
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--cpu", type=int, help="pin timing processes with Linux taskset")
    parser.add_argument("--deno", default="deno")
    parser.add_argument("--cargo", default="cargo")
    parser.add_argument("--rustc", default="rustc")
    parser.add_argument("--build-dir", type=Path, help="Cargo target directory")
    parser.add_argument("--with-peers", action="store_true",
                        help="also run matched JavaScript library timings and heap probes")
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")

    revision = git("rev-parse", args.revision + "^{commit}")
    output = args.output.resolve()
    output.mkdir(parents=True)
    source = output / "source"
    export_source(revision, source)
    entry = "bench/operations_bench.ts"
    shutil.copyfile(ROOT / entry, source / entry)
    env = {**os.environ, "TZ": "UTC", "NO_COLOR": "1"}
    pinned = [] if args.cpu is None else ["taskset", "-c", str(args.cpu)]
    deno = [*pinned, args.deno]
    flags = ["--lock=bench/deno.lock", "--frozen", "--allow-read=tests/timezones"]

    with (output / "manifest.json").open("x") as manifest:
        subprocess.run([*deno, "run", *flags, entry, "--manifest"],
                       cwd=source, env=env, stdout=manifest, check=True)
    for i in range(args.rounds):
        print(f"TypeScript timing round {i + 1}/{args.rounds}", flush=True)
        with (output / f"typescript-{i}.json").open("x") as capture:
            subprocess.run(
                [*deno, "bench", "--json", *flags, "--allow-env=CHRONO_OPERATION_ROTATION", entry],
                cwd=source, env={**env, "CHRONO_OPERATION_ROTATION": str(i * 21)},
                stdout=capture, check=True,
            )

    target = args.build_dir.resolve() if args.build_dir else output / "native/target"
    binary, toolchain = build_native(source, output, args.cargo, env, target)
    for i in range(args.rounds):
        print(f"Rust timing round {i + 1}/{args.rounds}", flush=True)
        with (output / f"native-{i}.jsonl").open("x") as capture:
            subprocess.run([*pinned, str(binary)], cwd=source, env=env, stdout=capture, check=True)

    if args.with_peers:
        peer_command = [
            sys.executable, "-B", str(ROOT / "bench/peer_bench.py"), str(output / "peers"),
            "--revision", revision, "--rounds", str(args.rounds), "--deno", args.deno,
        ]
        if args.cpu is not None:
            peer_command += ["--cpu", str(args.cpu)]
        subprocess.run(peer_command, check=True)
    deno_version = subprocess.check_output([args.deno, "--version"], text=True).splitlines()
    rustc = subprocess.check_output([args.rustc, "+" + toolchain, "--version"], text=True).strip()
    summarize(output, source, revision, args.rounds, args.cpu, deno_version, rustc)


if __name__ == "__main__":
    main()
