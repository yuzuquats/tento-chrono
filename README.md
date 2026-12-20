# tento-chrono

Calendar and time types for TypeScript and Rust, built for calendar apps:

- **TypeScript (`@tento/chrono`)**: dates and times without hidden timezones,
  IANA timezones with daylight-saving rules, partial dates (a whole year,
  month, ISO week or day), RFC 5545 recurrence (`RRULE`, `EXDATE`, `RDATE`)
  and secondary calendars (Hebrew, Islamic, Persian, lunar and others). No
  dependencies; runs in browsers, Deno and other JavaScript runtimes.
- **Rust (`tento-chrono`)**: partial dates, year-month arithmetic and date
  ranges on top of [`chrono`](https://docs.rs/chrono), with the same text
  forms as the TypeScript side so the two can exchange values.

See the [changelog](https://github.com/yuzuquats/tento-chrono/blob/master/CHANGELOG.md) for changes to recurrence behavior.

## TypeScript

```sh
deno add jsr:@tento/chrono
```

```ts
import { assertEquals } from "@std/assert";
import { naivedate, PartialDate, RRule } from "@tento/chrono";

const d = naivedate(2024, 1, 31);
assertEquals(d.add({ days: 30 }).toString(), "2024-03-01");
assertEquals(d.dayOfWeek.label, "Wed");

// A partial date covers a half-open range of days.
const week = PartialDate.parse("yw-2024-5").exp();
assertEquals(week.start.toString(), "2024-01-29");
assertEquals(week.end.toString(), "2024-02-05");

const rule = RRule.parse("FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6").exp();
assertEquals(rule.toReadableDisplay(), "Weekly on Monday, Wednesday and Friday, 6 times");
```

Recurrence rules support every RFC 5545 RRULE part: all seven frequencies,
INTERVAL, COUNT, UNTIL, WKST and BYMONTH, BYWEEKNO, BYYEARDAY, BYMONTHDAY,
BYDAY, BYHOUR, BYMINUTE, BYSECOND and BYSETPOS, plus EXDATE and RDATE.

Expansion has no default work budget. Pass a `generationLimit` when
expanding rules from an external calendar or user input. Start with 10,000
for an interactive query and tune it to your latency and workload. The
budget is a nonnegative safe integer and covers generation work, including
examined candidates and empty or excluded periods. Exhaustion throws
`RecurrenceExpansionLimitError` before the call returns a partial answer.

```ts
import { NaiveDate, RecurrenceExpansionLimitError } from "@tento/chrono";
import { ContentLines, Rfc5545Recurrence } from "@tento/chrono/recurrence";

const lines = ContentLines.make([
  "DTSTART:20260101T090000Z",
  "RRULE:FREQ=SECONDLY",
]).exp();
const series = (await Rfc5545Recurrence.make({ lines })).exp();
const through = NaiveDate.parse("2026-01-01");
try {
  const starts = series.occurrences({ through, generationLimit: 10_000 });
  console.log(starts.length);
} catch (error) {
  if (!(error instanceof RecurrenceExpansionLimitError)) throw error;
  console.log("Recurrence exceeds the work budget. Choose an earlier end date.");
}
```

Cursor budgets accumulate across reads. A cursor can keep previously
generated occurrences and deduplication keys for its lifetime. Use a
bounded cursor and release it when the view closes or after a failed
expansion. For independent queries, use `occurrences()` with a budget.
Google event cursors also accept a lower date bound and can skip old
periods for eligible series.

### Google Calendar events

Pass an event master directly to `GoogleRecurrence.fromEvent`. The reader
uses `start`, `recurrence` and an optional `end` for duration checks. The
`GoogleEvent` interface lets a plain object mix strings and Chrono values.

```ts
import { assertEquals } from "@std/assert";
import { naivedate, naivedatetime, RRule, Weekday } from "@tento/chrono";
import { GoogleEvent, GoogleRecurrence } from "@tento/chrono/recurrence/google";

const master = {
  start: { dateTime: "2026-01-05T09:00:00", timeZone: "UTC" },
  recurrence: ["RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR"],
};
const series = (await GoogleRecurrence.fromEvent(master)).exp();
const event: GoogleEvent = {
  start: { dateTime: naivedatetime(2026, 1, 5, 9), timeZone: "UTC" },
  recurrence: [RRule.weekly({ interval: 2, byDay: [Weekday.MON, Weekday.FRI] })],
};
assertEquals(GoogleEvent.toRaw(event), master);
const typed = (await GoogleRecurrence.fromEvent(event)).exp();
const query = { through: naivedate(2026, 1, 19), generationLimit: 100 };
assertEquals(typed.occurrences(query), series.occurrences(query));
assertEquals(series.occurrences(query).map(String), [
  "2026-01-05T09:00:00Z", "2026-01-09T09:00:00Z", "2026-01-19T09:00:00Z",
]);
```

`GoogleEvent.fromRaw(master).exp()` converts the event times to Chrono values
and keeps the original recurrence lines. Use `{ date: naivedate(2026, 1, 5) }`
for an all-day start. For an imported timed series with hourly, minutely or
secondly rules, pass `{ subDaily: "rfc5545" }` as the second argument to
`fromEvent`. The default Google reader rejects these frequencies.

### Timezones

A `TimezoneRegion` holds an IANA zone's offset transitions. By default they
are built from the platform's own timezone data (`Intl`), with no network
access:

```ts
import { assertEquals } from "@std/assert";
import { naivedatetime, TimezoneRegion, Tzname } from "@tento/chrono";

const ny = await TimezoneRegion.get("America/New_York" as Tzname);
const winter = ny.datetime(naivedatetime(2024, 1, 15, 9)).asWallClock();
assertEquals(winter.toString(), "2024-01-15T09:00:00-05:00");
```

To use other zone data (your own files or server, pinned to a tzdata
version), install a loader with `TimezoneRegion.setLoader`; see
`TimezoneRegion.Loader`. The served loader can use pre-1970 transitions from
the supplied table. Its platform mismatch check samples modern offsets;
different tzdb builds can disagree about historical offsets before 1970.

With `WeakRef` and `FinalizationRegistry`, each region caches up to 512 recent
days for ordinary wall clocks and up to 4,096 for RFC 5545 and dateutil
recurrence, which can revisit several years of days across series. Fixed-offset
parsing caches up to 1,024 recent offsets. Live date values can still share
evicted timezone objects. Weak references can keep additional answers alive
until the current JavaScript job ends, and cleanup of dead entries depends on the
runtime. Without either API, interning retains per-day answers and offsets
strongly for the life of their cache, and table-owned answers are reused
directly from the table.
The recurrence memo is sized for a measured working set of up to 2,697
days per region. A saturated alias retained 1.43 MiB in the V8 churn
fixture. Long sequential scans can cycle past the FIFO capacity and repeat
transition lookups. See [calendar performance budgets](bench/BUDGETS.md)
for the measured memory cost and long-history timings.

### Examples

- [`examples/dates.ts`](examples/dates.ts): dates, times, month arithmetic,
  partial dates.
- [`examples/timezones.ts`](examples/timezones.ts): instants, fixed offsets,
  zones and daylight saving.
- [`examples/recurrence.ts`](examples/recurrence.ts): RRULE/EXDATE series,
  dates and timed instants across a DST change.

```sh
deno run examples/dates.ts
```

## Rust

```toml
[dependencies]
tento-chrono = "0.1"
```

```rust
use tento_chrono::{PartialDate, naivedate, year_month::YearMonth};

# fn main() -> anyhow::Result<()> {
let month = PartialDate::parse("ym-2024-2")?;
assert_eq!(month.start(), Some(naivedate("2024-02-01")?));
assert_eq!(month.end(), naivedate("2024-03-01")?); // exclusive
assert_eq!(month.to_string(), "ym-2024-02");

let dec = YearMonth::parse("2024-12")?;
assert_eq!(dec.succ().to_string(), "2025-01");
# Ok(())
# }
```

Partial dates have the same text form on both sides (`y-`, `ym-`, `yw-`,
`ymd-`), except that Rust writes months, weeks and days zero-padded
(`ym-2024-02`) and TypeScript does not (`ym-2024-2`). For exchange, use
`parsePartialDateWire(text)` in TypeScript and `PartialDate::parse(text)`
(or deserialization) in Rust. Both accept either spelling, including signed
years and year zero, and require a real Gregorian period or ISO week. Compare
parsed values rather than strings. The first day must fit Rust chrono's
calendar, from −262143-01-01 through +262142-12-31. The end is ordinarily
exclusive and stops at chrono's last day when the following bound is outside
that range.

`PartialDate.parse(text)` checks the whole string and validates the calendar
period before returning success. `PartialDate.parseOptional(text)` returns
`null` for the same invalid inputs. Older versions accepted some missing,
extra or malformed fields and impossible dates such as `ym-2026-13` and
`ymd-2026-2-30`. Handle these errors at parse time. Valid signed years,
year zero and optional zero padding still work. The year must leave room
for a full ISO week-year within JavaScript's safe integer day range. Use
`parsePartialDateWire` for Rust's narrower range and final-period end bound.

The crate needs a nightly toolchain (it uses coroutines); `rust-toolchain.toml`
pins one.

Features:

- `arbitrary`: `arbitrary::Arbitrary` for `DateTimeRange`.

OpenAPI schemas for `PartialDate`, `SemanticTime` and `YearMonth` are provided
by `tento-openapi` with its `tento-chrono` feature enabled.

Examples: [`examples/partial_dates.rs`](examples/partial_dates.rs) and
[`examples/months.rs`](examples/months.rs).

```sh
cargo run --example partial_dates
```

## Development

Run from the package root. The qualified Deno release is 2.9.8, recorded
in `.deno-version`. Install that version and confirm it with `deno --version`.
The initial bootstrap can download the pinned test dependencies. The following
checks then run from the same cache with the committed lock unchanged.

```sh
deno task bootstrap  # once per empty Deno cache or dependency update
deno task check      # cached, frozen type checking
deno task test       # cached, frozen doc, unit and integration suites
```

Direct Deno commands still use the network when needed. The package lock
defaults to frozen. Pass `--frozen=false` for an intentional dependency
update. Use the benchmark scope and locks for comparison libraries.

Qualification runs `deno task test` under `TZ=UTC`, `TZ=Asia/Tokyo` and
`TZ=Asia/Kathmandu` to exercise the recurrence reader's process-local clock
at zero, whole-hour and fractional-hour offsets.

### Full Date range performance

The ordinary suite checks New York's transition values across the full
JavaScript `Date` range. Measure the same scan separately with the pinned Deno
and frozen dependency cache. Use a quiet machine and run three fresh processes
serially with UTC and no concurrent build. On Linux use `taskset -c "$cpu"`
before `deno` to select one allowed logical CPU. For controlled qualification,
check `/proc/stat` over one second before each process and start only when the
selected CPU and any SMT siblings are each at least 90% idle. Record the Deno
version, CPU, admission readings and each JSON result. Keep all admitted
results. Each scan must take strictly less than 10,000 ms.

```sh
TZ=UTC deno run --cached-only --frozen tests/timezone_full_date_range.deno.ts
```

### Rust integration suite

The locked Rust and Boa integration checks use the enclosing
[`yuzuquats/tento` Cargo workspace](https://github.com/yuzuquats/tento).
Obtain a Chrono-bearing source export of that workspace from the maintainers.
The export supplies the Cargo workspace, lockfile and vendored dependency
patch. Run these commands from its `tento-chrono/` member to select the
nightly pinned in `rust-toolchain.toml`. The build-script checks run as a
Cargo test target, including the subprocess timeout on Unix.

```sh
cargo test --locked -p tento-chrono -p tento-chrono-bindings --all-features
cargo test --locked -p tento-chrono-bindings --test test_package_build
```

For release validation, run the parity check against the release candidate's
committed sources. It requires Cargo to discover and execute the strict
mismatch self-test.

```sh
sh tests/check_naivedate_parity.sh
```

The Rust tests that run TypeScript in Boa need `deno` on `PATH`. Cargo
generates their bundle from cached dependencies and checks the Deno lockfile.

Before the first Rust test run with an empty Deno cache, populate that cache
with the pinned generator and its esbuild executable. Run this once with
network access from the repository root:

```sh
bootstrap_output=$(mktemp -d)
(
  cd bindings
  OUTPUT_DIR="$bootstrap_output" deno run --frozen --no-prompt \
    --node-modules-dir=none --allow-all build.deno.ts
)
```

The bootstrap writes a throwaway bundle outside the checkout. Run `cargo test`
with the same Deno cache afterward. If you set `DENO_DIR`, use the same value
for both commands. Rerun the bootstrap after switching to an empty cache or
when updated generator dependencies are missing.

See [the test inventory](tests/README.md) for fixture ownership and
[the benchmark index](bench/README.md) for separate benchmark locks,
memory profiles and recorded results.

## Editing the guides

The documentation provider reads [`.docs/content/`](.docs/content/), with
navigation in [`.docs/toc.json`](.docs/toc.json). Edit those Markdown sources
for current API guidance. Lona registers this package's `.docs` root in
`lona/docs.toml`; `tento-ssr` resolves each slug under that root's `content/`
directory. Generated route content is build output and is overwritten.

The Markdown files directly under `.docs/` are retained older guide copies;
they are not the provider's page inputs and can describe superseded APIs.
They are not generated mirrors: there is no required synchronization step
from `content/` back to those copies. Put fixes in `content/`, update the TOC
when adding navigation, and use links to the current guide when directing a
reader from an older copy. Do not copy older API examples over current pages.
If a consumer still needs an older guide, verify that caller before changing
its content or retiring its path.

## Licenses

[LICENSE](LICENSE) covers Chrono under MIT. Both packages include the
following third-party notices.

| Notice | Covered TypeScript code |
| --- | --- |
| [LICENSE-CLDR](LICENSE-CLDR) | The CLDR Windows-to-IANA timezone mapping in `chrono/recurrence/graph-windows-zones.ts`. |
| [LICENSE-WEEKDAY](LICENSE-WEEKDAY) | The weekday algorithm in `chrono/units/weekday.ts`. |

The TypeScript package contains both implementations. The Rust crate ships
the notices alongside its license.
