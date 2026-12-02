#!/usr/bin/env python3
"""Profile the TypeScript API and recurrence on one or more committed revisions."""
import argparse
from collections import defaultdict
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
from statistics import median
import tarfile
from time import perf_counter_ns

from run import ROOT, cpu_sites, git, medians, memory_summary, sites


def export_source(revision, source):
    source.mkdir()
    archive = subprocess.Popen(["git", "-C", ROOT, "archive", revision], stdout=subprocess.PIPE)
    with tarfile.open(fileobj=archive.stdout, mode="r|") as entries:
        entries.extractall(source, filter="data")
    if archive.wait() != 0:
        raise RuntimeError(f"Could not export {revision}")
    # Use the same public API workloads for each revision.
    (source / "bench/library_profile.ts").write_bytes(
        (ROOT / "bench/library_profile.ts").read_bytes()
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory for captures")
    parser.add_argument("--revision", action="append", help="commit to measure, repeat to compare")
    parser.add_argument("--rounds", type=int, default=3)
    parser.add_argument("--cpu", type=int, help="pin to a Linux logical CPU")
    parser.add_argument("--deno", default="deno")
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("--rounds must be positive")

    revisions = [git("rev-parse", "--verify", "--end-of-options", item + "^{commit}") for item in args.revision or ["HEAD"]]
    if len(revisions) != len(set(revisions)):
        parser.error("Specify each revision once")
    reader = "chrono/recurrence/core.ts"
    helper = "tests/recurrence-readers.deno.ts"
    for revision in revisions:
        if any(subprocess.run(
            ["git", "-C", ROOT, "cat-file", "-e", f"{revision}:{path}"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        ).returncode for path in (reader, helper)):
            parser.error(
                f"revision {revision} predates the supported recurrence-reader API "
                f"(requires {reader} and {helper})"
            )
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    repo = {revision: output / revision[:12] for revision in revisions}
    for revision, source in repo.items():
        export_source(revision, source)
    executable = [args.deno]
    if args.cpu is not None:
        executable = ["taskset", "-c", str(args.cpu), *executable]
    flags = ["--lock=bench/deno.lock", "--frozen"]
    env = {**os.environ, "TZ": "UTC", "NO_COLOR": "1", "CHRONO_YEARS": "100"}

    def capture(revision, arguments, filename, *, years=100, stderr=None):
        path = output / f"{revision[:12]}-{filename}"
        with path.open("xb") as out:
            subprocess.run([*executable, *arguments], cwd=repo[revision], stdout=out,
                           stderr=stderr, env={**env, "CHRONO_YEARS": str(years)}, check=True)
        return path

    report = {
        "deno": subprocess.check_output([args.deno, "--version"], text=True).splitlines(),
        "logicalCpu": args.cpu,
        "rounds": args.rounds,
        "harnessSha256": {
            p: hashlib.sha256((ROOT / "bench" / p).read_bytes()).hexdigest()
            for p in ("profile.py", "library_profile.ts")
        },
        "revisions": {},
    }
    timing = defaultdict(list)
    memory = defaultdict(list)
    for round_no in range(1, args.rounds + 1):
        order = revisions if round_no % 2 else list(reversed(revisions))
        for revision in order:
            print(f"{revision[:12]} round {round_no}/{args.rounds}", flush=True)
            for name, entry, permission, years in [
                ("library", "library_profile.ts", "--allow-read=tests/timezones", 100),
                ("article-1y", "recurrence_bench.ts", "--allow-env=CHRONO_YEARS", 1),
                ("article-100y", "recurrence_bench.ts", "--allow-env=CHRONO_YEARS", 100),
            ]:
                raw = capture(revision, ["bench", *flags, permission, "--json", f"bench/{entry}"],
                              f"{name}-{round_no}.json", years=years)
                benches = json.loads(raw.read_text())["benches"]
                if not benches:
                    raise ValueError(f"No measurements in {raw}")
                for bench in benches:
                    stats = bench["results"][0]["ok"]
                    key = (revision, name, bench["group"], bench["name"])
                    timing[key].append({k: stats[k] for k in ("n", "avg", "p75", "p99")})

            for name, engine, result in [
                ("last-friday", "chrono", "normalized"),
                ("last-friday", "rrule", "normalized"),
                ("all-days", "chrono", "normalized"),
                ("all-days", "chrono", "stream"),
                ("all-days", "rrule", "normalized"),
            ]:
                stem = f"{name}-{engine}-{result}-{round_no}"
                phases = output / f"{revision[:12]}-{stem}.jsonl"
                with phases.open("xb") as stderr:
                    trace = capture(revision, ["run", "--quiet", *flags, "--allow-env=CHRONO_YEARS",
                                                "--v8-flags=--expose-gc,--trace-gc-nvp",
                                                "bench/recurrence_memory.ts", name, engine, result],
                                    stem + ".gc.log", stderr=stderr)
                memory[revision, name, engine, result].append(memory_summary(trace, phases))

    for revision in revisions:
        print(f"{revision[:12]} process, CPU, and allocation profiles", flush=True)
        entry = report["revisions"][revision] = {
            "tree": git("rev-parse", revision + "^{tree}"),
            "timing": [{"suite": suite, "group": group, "name": name, **medians(samples)}
                       for (rev, suite, group, name), samples in timing.items() if rev == revision],
            "memory": [{"case": name, "engine": engine, "result": result, **medians(samples)}
                       for (rev, name, engine, result), samples in memory.items() if rev == revision],
            "profiles": [],
        }
        for workload in ("last-friday", "all-days"):
            for mode, suffix, summarize in [
                ("cpu", "cpuprofile", cpu_sites),
                ("sample", "heapprofile", sites),
            ]:
                path = capture(revision, ["run", *flags, "--allow-env=CHRONO_YEARS",
                                           "--allow-sys=inspector", "--inspect=127.0.0.1:0",
                                           "--v8-flags=--expose-gc", "bench/recurrence_memory.ts",
                                           workload, "chrono", "normalized", mode],
                               f"{workload}.{suffix}")
                entry["profiles"].append({"case": workload, "mode": mode, "sites": summarize(path)})

        graph = capture(revision, ["info", "--json", "chrono/mod.ts"], "module-graph.json")
        modules = [m for m in json.loads(graph.read_text())["modules"] if "size" in m]
        entry["moduleGraph"] = {"modules": len(modules), "sourceBytes": sum(m["size"] for m in modules)}
        entry["startup"] = {}
        for kind, expression in [("empty", "void 0"), ("import", 'await import("./chrono/mod.ts")')]:
            wall, rss, cpu = [], [], []
            # Prime the local disk and the runtime's persisted module cache.
            subprocess.run([*executable, "eval", "--no-lock", expression], cwd=repo[revision],
                           env=env, check=True, stdout=subprocess.DEVNULL)
            for i in range(11):
                usage = output / f"{revision[:12]}-{kind}-startup-{i}.time"
                start = perf_counter_ns()
                subprocess.run(
                    ["/usr/bin/time", "-f", "%U %S %M", "-o", usage, *executable,
                     "eval", "--no-lock", expression], cwd=repo[revision], env=env, check=True,
                    stdout=subprocess.DEVNULL,
                )
                wall.append((perf_counter_ns() - start) / 1_000_000)
                user_time, sys_time, maximum_rss = map(float, usage.read_text().split())
                rss.append(maximum_rss)
                cpu.append((user_time + sys_time) * 1000)
            entry["startup"][kind] = {
                "samples": len(wall), "wallMsMedian": median(wall),
                "wallMsP90": sorted(wall)[math.ceil(0.9 * len(wall)) - 1],
                "peakRssKiBMedian": median(rss), "cpuMsMedian": median(cpu),
                "wallMsByRun": wall,
            }
    (output / "summary.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
