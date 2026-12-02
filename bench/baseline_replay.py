#!/usr/bin/env python3
"""Record a baseline replay using a committed Chrono tree and isolated build output."""

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile

from run import ROOT, git

# Match the current catalog placements where available.
CPUS = {
    "operations": 8, "datetime": 18, "recurrence": 12, "filters": 12,
    "python-dateutil": 14, "native": 16, "rrule": 12, "batch": 16,
}
TOOLCHAIN = "+nightly-2026-06-24"


def read(path):
    return json.loads(path.read_text())


def write(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def skip_rows(rows):
    result = []
    for row in rows:
        status = row["status"]
        if status not in ("unavailable", "different"):
            raise ValueError(f"Unexpected peer status: {row}")
        reason = row.get("reason")
        if not reason and status == "different":
            difference = row.get("firstDifference")
            reason = "Fixture output differs"
            if difference is not None:
                reason += " at " + json.dumps(difference, ensure_ascii=False)
        result.append({**row, "reason": reason})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="new evidence directory")
    parser.add_argument("--revision", required=True)
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--max-load", type=float, default=4)
    parser.add_argument("--build-dir", type=Path, help="new directory for build outputs")
    parser.add_argument("--cpus", nargs="+", default=[], metavar="PARTITION=CPU",
                        help="override one or more placements; defaults: " + str(CPUS))
    args = parser.parse_args()
    if args.rounds < 1 or not math.isfinite(args.max_load) or args.max_load < 0:
        parser.error("Provide positive rounds and a finite nonnegative max load")
    cpus = CPUS.copy()
    for override in args.cpus:
        part, _, value = override.partition("=")
        if part not in cpus or not value.isascii() or not value.isdecimal():
            parser.error(f"Invalid CPU override: {override}")
        cpus[part] = int(value)
    if not set(cpus.values()) <= os.sched_getaffinity(0):
        parser.error("Each timing CPU must be available to this process")

    load = os.getloadavg()[0]
    if load > args.max_load:
        parser.exit(1, f"Load {load:.2f} exceeds --max-load {args.max_load:g}\n")
    revision = git("rev-parse", "--verify", args.revision + "^{commit}")
    output = args.output.resolve()
    build = args.build_dir.resolve() if args.build_dir else output / "build"
    if any(path.is_relative_to(ROOT) for path in (output, build)):
        parser.error("Put evidence and build output outside the repository")
    output.mkdir(parents=True)
    build.mkdir(parents=True)

    source = output / "source"
    source.mkdir()
    with subprocess.Popen(["git", "archive", revision], cwd=ROOT, stdout=subprocess.PIPE) as archive:
        with tarfile.open(fileobj=archive.stdout, mode="r|") as entries:
            entries.extractall(source, filter="data")
        if archive.wait():
            raise RuntimeError(f"Could not export {revision}")
    # Only the phase 6 tooling overlays the selected revision. Keep the drivers,
    # fixtures and locks from that revision otherwise.
    for name in ("baseline_replay.py", "operations.py", "peer_profile.py",
                 "peer_profile_dateutil.py", "peer_coverage_native.py", "peer_coverage_rrule.py"):
        shutil.copyfile(ROOT / "bench" / name, source / "bench" / name)

    deno = str(Path.home() / ".deno/bin/deno")
    cargo = str(Path.home() / ".cargo/bin/cargo")
    rustc = str(Path.home() / ".cargo/bin/rustc")
    # Some drivers archive the revision again or require it at HEAD. Give the
    # exported tree a detached Git context with read-only access to the objects.
    git_dir = build / "git"
    subprocess.run(["git", "init", "--quiet", "--bare", str(git_dir)], check=True)
    (git_dir / "HEAD").write_text(revision + "\n")
    env = {
        **os.environ,
        "GIT_DIR": str(git_dir),
        "GIT_WORK_TREE": str(source),
        "GIT_INDEX_FILE": str(git_dir / "index"),
        "GIT_OBJECT_DIRECTORY": str(git_dir / "objects"),
        "GIT_ALTERNATE_OBJECT_DIRECTORIES": git("rev-parse", "--path-format=absolute", "--git-path", "objects"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "DENO_DIR": str(build / "deno"),
        "CARGO_BUILD_JOBS": "2",
        "TZ": "UTC",
        "NO_COLOR": "1",
    }
    subprocess.run(["git", "read-tree", revision], cwd=source, env=env, check=True)

    def version(*command):
        return subprocess.check_output(command, env=env, text=True).strip()

    metadata = {
        "revision": revision, "rounds": args.rounds, "host": platform.node(),
        "platform": platform.platform(), "startedLoad1": load, "maxLoad": args.max_load,
        "toolchains": {"deno": version(deno, "--version"), "python": sys.version,
                       "cargo": version(cargo, TOOLCHAIN, "--version"),
                       "rustc": version(rustc, TOOLCHAIN, "--version")},
        "harnessSha256": {p.name: digest(p)
                          for p in sorted((source / "bench").iterdir()) if p.is_file()},
        "partitions": {},
    }

    def driver(script, part, *options, deno_flag=True):
        command = [sys.executable, "-B", "bench/" + script, *map(str, options),
                   "--revision", revision, "--rounds", str(args.rounds),
                   "--cpu", str(cpus[part])]
        if deno_flag:
            command += ["--deno", deno]
        subprocess.run(command, cwd=source, env=env, check=True)

    def capture(part, action):
        entry = metadata["partitions"][part] = {
            "cpu": cpus[part], "loadBefore": os.getloadavg()[0],
        }
        write(output / "replay.json", metadata)
        print(f"{part}: CPU {cpus[part]}, load {entry['loadBefore']:.2f}", flush=True)
        try:
            report = action()
            if (report["revision"], report["rounds"]) != (revision, args.rounds):
                raise ValueError(f"Revision or round count differs for {part}")
            entry["summary"] = f"{part}/summary.json"
        finally:
            entry["loadAfter"] = os.getloadavg()[0]
            write(output / "replay.json", metadata)

    def operations():
        path = output / "operations"
        driver("operations.py", "operations", path, "--cargo", cargo, "--rustc", rustc,
               "--build-dir", build / "operations")
        report = read(path / "summary.json")
        shutil.copyfile(path / "summary.json", source / "bench/operations-results.json")
        shutil.copyfile(path / "summary.json", output / "operations-results.json")
        metadata["harnessSha256"]["operations-results.json"] = digest(output / "operations-results.json")
        return report

    def ts(part):
        path = output / part
        driver("peer_profile.py", part, "--partition", part, "--output", path)
        report = read(path / "summary.json")
        report["skipped"] = skip_rows(report["skipped"])
        write(path / "summary.json", report)
        return report

    def dateutil():
        path = output / "python-dateutil"
        driver("peer_profile_dateutil.py", "python-dateutil", "--output", path, "--memory")
        return read(path / "summary.json")

    def rust(part, script):
        path = output / part
        path.mkdir()
        modes = ("parity", "timing", "memory") if part == "rrule" else ("timing", "memory")
        reports = {}
        for mode in modes:
            result = path / f"{mode}.json"
            driver(script, part, "--build-dir", build / part, "--output", result,
                   *([] if mode == "parity" else ["--" + mode]), deno_flag=False)
            reports[mode] = read(result)
            if (reports[mode]["revision"], reports[mode]["rounds"]) != (revision, args.rounds):
                raise ValueError(f"Revision or round count differs for {part} {mode}")
        for raw in sorted((build / part).glob("round-*.json")):
            shutil.copyfile(raw, path / raw.name)
        shutil.copyfile(build / part / "fixtures.json", path / "fixtures.json")
        report = reports["timing"]
        report.update(memory=reports["memory"]["memory"],
                      memoryCalibration=reports["memory"]["calibration"], skipped=[])
        if part == "rrule":
            if len({item["fixtureSha256"] for item in reports.values()}) != 1:
                raise ValueError("rrule fixtures changed between modes")
            rows = reports["parity"]["rows"]
            report["skipped"] = skip_rows(row for row in rows if row["status"] != "equal")
            fixtures = read(path / "fixtures.json")
            write(output / "filters.json", [
                {"id": row["id"], "label": row["label"], "source": row["source"],
                 "rule": "\n".join(row["lines"])}
                for row in fixtures if row["id"].startswith("filters.")
            ])
        write(path / "summary.json", report)
        return report

    def batch():
        path = output / "batch"
        driver("peer_bench.py", "batch", path)
        return read(path / "summary.json")

    capture("operations", operations)
    for part in ("datetime", "recurrence", "filters"):
        capture(part, lambda: ts(part))
    capture("python-dateutil", dateutil)
    capture("native", lambda: rust("native", "peer_coverage_native.py"))
    capture("rrule", lambda: rust("rrule", "peer_coverage_rrule.py"))
    capture("batch", batch)
    print(f"Replay complete: {output}", flush=True)


if __name__ == "__main__":
    main()
