#!/usr/bin/env python3
"""Measure startup profile reads, split bundles, and native Rust workloads."""
import argparse
import gzip
import json
import math
import os
from pathlib import Path
import platform
import shutil
from statistics import median
import subprocess
import tomllib
from urllib.parse import unquote, urlparse

from profile import export_source
from run import ROOT, git, medians

PROFILES = ("rfc5545", "google", "graph", "dateutil", "rrule-js")
# Each profile is read through its reader's own entry, imported inside the
# timed first read, so firstMs includes loading that reader.
READ_PROFILE = """
const [root, profile] = Deno.args;
const { NaiveDate } = await import(root + "naive-date.ts");
const { ContentLines } = await import(root + "recurrence/core.ts");
const lines = ["DTSTART:20260101T090000Z", "RRULE:FREQ=DAILY;COUNT=3"];
const expected = "2026-01-01T09:00:00Z,2026-01-02T09:00:00Z,2026-01-03T09:00:00Z";
const through = NaiveDate.parse("2026-01-03");
const master = {
  start: {dateTime: "2026-01-01T09:00:00", timeZone: "UTC"},
  end: {dateTime: "2026-01-01T10:00:00", timeZone: "UTC"},
  recurrence: {
    pattern: {type: "daily", interval: 1},
    range: {type: "numbered", startDate: "2026-01-01", numberOfOccurrences: 3},
  },
};
const readers = {
  "rfc5545": async () => (await import(root + "recurrence/core.ts")).Rfc5545Recurrence
    .make({ lines: ContentLines.make(lines).exp() }),
  "google": async () => (await import(root + "recurrence/google.ts")).GoogleRecurrence
    .make({ lines: ContentLines.make(lines).exp() }),
  "graph": async () => (await import(root + "recurrence/graph.ts")).GraphRecurrence.make(master),
  "dateutil": async () => (await import(root + "recurrence/dateutil.ts")).DateutilRecurrence
    .make({ source: lines }),
  "rrule-js": async () => (await import(root + "recurrence/rrule-js.ts")).RruleJsRecurrence
    .make({ source: lines }),
};
async function read() {
  const start = performance.now();
  const series = (await readers[profile]()).exp();
  const elapsed = performance.now() - start;
  const actual = series.occurrences({ through }).map(String).join(",");
  if (actual !== expected) throw Error(profile + ": " + actual);
  return elapsed;
}
console.log(JSON.stringify({firstMs: await read(), repeatMs: await read()}));
"""


def static_modules(document):
    modules = {module["specifier"]: module for module in document["modules"]}
    pending, seen = list(document["roots"]), set()
    while pending:
        specifier = pending.pop()
        if specifier in seen:
            continue
        seen.add(specifier)
        for edge in modules[specifier].get("dependencies", []):
            if not edge.get("isDynamic") and edge.get("code"):
                pending.append(edge["code"]["specifier"])
    return [modules[specifier] for specifier in sorted(seen)]


def run_native(args, source, output, pinned, env):
    native = output / "native"
    (native / "src").mkdir(parents=True)
    shutil.copyfile(ROOT / "bench/native_profile.rs", native / "src/main.rs")
    (native / "Cargo.toml").write_text(
        '[package]\nname = "chrono-native-profile"\nversion = "0.0.0"\nedition = "2024"\n'
        '[dependencies]\ntento-chrono = { path = ' + json.dumps(str(source)) + " }\n"
    )
    if args.native_lock is not None:
        shutil.copyfile(args.native_lock, native / "Cargo.lock")
    toolchain = tomllib.loads((source / "rust-toolchain.toml").read_text())["toolchain"]["channel"]
    tool = ["+" + toolchain]
    target = native / "target"
    cargo = [args.cargo, *tool, "build", "--release", "--target-dir", str(target)]
    if args.native_lock is not None:
        cargo.append("--locked")
    if args.offline:
        cargo.append("--offline")
    subprocess.run(cargo, cwd=native, env=env, check=True)
    binary = target / "release/chrono-native-profile"
    rounds = []
    for i in range(5):
        raw = subprocess.check_output([*pinned, str(binary)], cwd=native, env=env, text=True)
        (output / f"native-{i}.jsonl").write_text(raw)
        rounds.append({row["name"]: row for row in map(json.loads, raw.splitlines())})
    assert all(rows.keys() == rounds[0].keys() for rows in rounds)
    rows = [{
        "name": name, **medians([
            {key: run[name][key] for key in ("batch", "n", "avg", "p50", "p95", "p99")}
            for run in rounds
        ])
    } for name in rounds[0]]
    return {
        "rustc": subprocess.check_output(["rustc", *tool, "--version"], text=True).strip(),
        "profile": "release",
        "binaryBytes": binary.stat().st_size,
        "rounds": len(rounds),
        "timing": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory for captures")
    parser.add_argument("--revision", default="HEAD")
    parser.add_argument("--cpu", type=int, help="pin runtime probes using Linux taskset")
    parser.add_argument("--deno", default="deno")
    parser.add_argument("--cargo", default="cargo")
    parser.add_argument("--native-lock", type=Path, help="Cargo.lock from a prior native run")
    parser.add_argument("--offline", action="store_true", help="use cached Rust dependencies")
    args = parser.parse_args()

    revision = git("rev-parse", args.revision + "^{commit}")
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    source = output / "source"
    export_source(revision, source)
    pinned = [] if args.cpu is None else ["taskset", "-c", str(args.cpu)]
    env = {**os.environ, "TZ": "UTC", "NO_COLOR": "1"}

    def deno(*options):
        return subprocess.check_output([*pinned, args.deno, *options], cwd=source, env=env, text=True)

    def graph(entry, filename):
        raw = deno("info", "--no-lock", "--json", entry)
        (output / filename).write_text(raw)
        return static_modules(json.loads(raw))

    static = graph("chrono/mod.ts", "source-graph.json")
    deno("bundle", "--no-lock", "--platform=browser", "--minify", "--code-splitting",
         "--outdir", "browser", "chrono/mod.ts")
    bundle = source / "browser"
    entry, = bundle.rglob("mod.js")
    relative = "./" + str(entry.relative_to(source))
    static_bundle = graph(relative, "bundle-graph.json")
    files = [Path(unquote(urlparse(module["specifier"]).path)) for module in static_bundle]
    chunks = list(bundle.rglob("*.js"))

    def gzip_size(paths):
        return sum(len(gzip.compress(path.read_bytes(), mtime=0)) for path in paths)

    measurements = {}
    for profile in PROFILES:
        deno("eval", "--no-lock", READ_PROFILE, "./chrono/", profile)
        rows = [json.loads(deno("eval", "--no-lock", READ_PROFILE, "./chrono/", profile))
                for _ in range(11)]
        measurements[profile] = {
            "samples": rows,
            "p50": medians(rows),
            "p90": {key: sorted(row[key] for row in rows)[math.ceil(0.9 * len(rows)) - 1]
                    for key in rows[0]},
        }
    report = {
        "revision": revision,
        "tree": git("rev-parse", revision + "^{tree}"),
        "host": platform.node(),
        "platform": platform.platform(),
        "logicalCpu": args.cpu,
        "deno": deno("--version").splitlines(),
        "staticSource": {"modules": len(static), "bytes": sum(m["size"] for m in static)},
        "bundle": {
            "initialFiles": len(files),
            "initialBytes": sum(p.stat().st_size for p in files),
            "initialGzipBytes": gzip_size(files),
            "allFiles": len(chunks),
            "allBytes": sum(p.stat().st_size for p in chunks),
            "allGzipBytes": gzip_size(chunks),
        },
        "profileReads": measurements,
        "native": run_native(args, source, output, pinned, env),
    }
    (output / "summary.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
