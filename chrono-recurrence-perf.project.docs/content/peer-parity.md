# Benchmarks where a peer leads

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

The published benchmark table had 32 deficits among
80 ranked comparisons. The native rows use the updated run at `e568a9d`.
The other rows use `bb13ad8`. Ratios below divide Chrono's time or bytes
by the lowest peer value. These are observations from the captured
workloads. Smaller ratios require a new paired run with the same output
and timing boundary. [Live table](https://tento.lona.so/#tento-chrono-benchmarks)

## Ranked Date and time

| Workload | Best peer | Ratio | Next experiment |
| --- | --- | ---: | --- |
| Parse RFC3339, 256 rotating | Date | 6.52× | Both return epoch arrays. Chrono builds an offset-preserving DateTime and evicts from a 128-entry LRU. Measure fixed-digit scanning, rich construction, first epoch read and eviction independently. |

V8's parser validates the fields, applies the offset and returns an
epoch number. Chrono already scans fixed digits. Its separate cache
sweep rose from 44.7 to 284.1 ns per input at 128 to 129 cycling
strings, with Date staying near 160 ns. Check repeated, mixed-hot
and all-unique inputs before changing cache policy or epoch construction.
Keep written offsets, diagnostics and carry through midnight.
[V8 scanner](https://github.com/v8/v8/blob/15.0.245.2/src/date/dateparser-inl.h#L241) · [Chrono parser](../../chrono/datetime.ts)

### Unranked Date and time observations

These 17 operations have a numerically faster peer. Compare the timed
inputs and outputs before adding a ranking to the table.

| Workload | Fastest observed | Ratio | Contract or experiment |
| --- | --- | ---: | --- |
| `civil.iso-week` | Temporal | 3.30× | Same date input and week output. Compute the ordinal and weekday directly and test both ISO-year boundaries. |
| `civil.reject` | Date | 7.03× | Date normalizes then compares. Chrono creates a diagnostic. Separate validation from error construction. |
| `clock.datetime-parse` | Date | 1.63× | Date parses an instant. Chrono parses wall fields and reparses the date substring. Try a shared single scan for fixed-width inputs. |
| `clock.duration-add` | date-fns | 4.00× | Prepared typed duration versus scalar arithmetic on literals. Use rotating inputs and measure typed construction separately. |
| `clock.duration-build` | date-fns | 20.25× | Typed construction versus constant scalar fields. Require dynamic inputs and observe the typed result before pursuing allocation savings. |
| `clock.parse` | Date | 2.02× | Date starts with a preassembled epoch-day timestamp. Test an ASCII clock path that retains the whitespace and width fallback. |
| `instant.add` | Date | 1.17× | Prepared scalar versus prepared typed UTC input. Separate addition and formatting. |
| `instant.from-epoch` | Date | 1.15× | Both format the epoch. Peer led three of five processes. Separate construction and formatting. |
| `instant.parse-256` | Date | 4.74× | Chrono builds a DateTime array before mapping it. Fuse the adapter or use the ranked rotating batch. |
| `instant.parse-offset` | Date | 1.68× | Repeated offset string. Measure the cost of promoting the most-recent LRU entry. |
| `instant.reject` | Date | 46.85× | NaN versus a diagnostic Error. Compare nonthrowing validation separately. |
| `instant.round` | Date | 1.13× | Scalar flooring and formatting versus typed wall rounding. Peer led three of five. |
| `partial.semantic-read` | Date | 12.37× | Prepared DateTime versus existing string. Match the input key and avoid constructing a known failing partial parse. |
| `range.every-day` | date-fns | 1.18× | Both format 365 dates with different preparation. Separate typed enumeration and date strings. Compare a daily cursor. |
| `timezone.fold-range` | Date | 1.81× | Date subtracts two instants. Chrono projects them to a region and preserves fold offsets. Require those projected values in a region-aware fixture. |
| `timezone.get` | ical.js | 32.86× | Async load or fallback versus synchronous registry lookup. Compare `getLoaded` separately. |
| `timezone.parse-name` | ical.js | 1.86× | Warm cache membership versus registry membership. Both accept the registered LA name. Compare cold and unregistered names separately. |

[Date/time operations](../../bench/operations_bench.ts) · [Peer adapters](../../bench/peer_coverage_datetime.ts) · [Batch adapters](../../bench/peer_bench.ts)

## Ranked recurrence and memory

| Workload | Best peer | Ratio | Mechanism or next experiment |
| --- | --- | ---: | --- |
| `wire.rrule-format` | ical.js | 6.75× | ical.js emits fixed-order values directly. Try direct emission for unique FREQ-first parameters while preserving edits and custom order. |
| `wire.ical-raw` | ical.js | 3.41× | String conversion versus eager typed date-line resolution. Measure a common typed observation and try a no-TZID internal path. |
| `profile.read-rrule-js` | rrule.js | 3.31× | rrule.js builds a single rule. Reuse decoded DTSTART in raw parsing instead of decoding twice. |
| `query.dateutil-replace` | python-dateutil | 3.02× | Python copies constructor fields. Carry a validated count override through construction without reparsing text. |
| `query.dateutil-slice` | python-dateutil | 2.32× | Python uses islice over the rule. Chrono already streams the slice. Isolate overhead below it. |
| `profile.read-google` | rrule.js | 2.08× | Adapter covers the UTC daily subset. Pass the normalized Google rule fields through to construction. |
| `query.dateutil-count` | python-dateutil | 1.95× | Python rules are freshly prepared for each timed count. Bypass the merge heap on standalone queries and compare the actual traversal. |
| `wire.rrule` | ical.js | 1.76× | Both parse and serialize. Test resolving present fields without scanning absent selectors. Preserve duplicate and default behavior. |
| `profile.read-graph` | rrule.js | 1.73× | Graph validates the master, binds zones and calculates duration. Separate these from generating three occurrences. |
| `profile.read-dateutil` | python-dateutil | 1.72× | Fresh import and three emitted strings. Separate parser, bounded expansion and formatting. |
| `profile.read-rfc5545` | rrule.js | 1.66× | Chrono validates RFC types and cardinality. Reuse already-validated rule tokens during construction. |
| `query.dateutil-before` | python-dateutil | 1.64× | Both scan to the threshold. Try direct standalone traversal below the early stop. |
| `query.dateutil-contains` | python-dateutil | 1.38× | Chrono performs fold-sensitive equality. Stream directly while preserving these checks. |
| `wire.ical-format` | ical.js | 1.21× | Chrono joins then the adapter splits, while ical.js returns lines. Compare both producing one string. |
| `query.dateutil-at` | python-dateutil | 1.19× | Both consume 180 candidates. Stream the standalone rule and retain negative-index behavior. |
| Secondly UTC × 5,000, peak growth | ical.js | 1.62× | Peak is 33.23 versus 20.50 MiB. Chrono allocates less per expansion. Test direct one-shot instant collection and compare peak, traffic and retained bytes separately. |

All four ranked recurrence expansion batches lead their peers in the
snapshot. The RFC and rrule.js import rows use the same rrule.js adapter
yet reported 36 and 17 µs respectively. Recheck timing before treating
small changes in either ratio as an implementation effect.
[Recurrence adapters](../../bench/peer_coverage_recurrence.ts) · [Python adapter](../../bench/peer_profile_dateutil.py) · [Python traversal](https://github.com/dateutil/dateutil/blob/2.8.2/dateutil/rrule.py#L149-L210) · [ical.js rule formatting](https://github.com/kewisch/ical.js/blob/277d52c8db379f133a88957793e03997a65307f4/lib/ical/recur.js#L466-L484)

## Ranked native Rust

| Workload | Best peer | Ratio | Mechanism or next experiment |
| --- | --- | ---: | --- |
| `native.epoch-day` | Jiff | 3.83× | Jiff exits its parser after fixed-width date fields. Compare a canonical date scanner before typed epoch arithmetic. |
| `native.midnight` | Jiff | 3.80× | Timed Jiff adapter parses a date and multiplies epoch days by seconds per day. Same scanner comparison. |
| `native.parse-instant` | time | 2.26× | time has a direct fixed-width path. Test Rust chrono 0.4.45's direct RFC3339 scanner separately from the pinned 0.4.42. |
| `native.parse-date` | Jiff | 1.69× | Common canonical scanner, plus formatting and JSON. Include a parse-only control. |
| `native.day-walk` | time | 1.57× | time increments its packed ordinal on ordinary days. Test an exclusive typed cursor against Rust chrono's loop. |
| `native.partial-from-fields` | Rust chrono | 1.47× | Lazily construct errors used only for missing month or invalid date. |
| `native.reject-date` | Rust chrono | 1.21× | Peer observes a Boolean while Chrono preserves diagnostic context. Separate that cost. |
| `native.range-round` | Jiff | 1.15× | Use equivalent dynamic endpoints, full date validation and interval and padding work. |
| `native.round` | Jiff | 1.11× | Peer reads literal year/month fields. Compare the same typed or validated input. |
| `native.month-prev` | Jiff | 1.09× | Align input and optimization barriers using runtime year-month strings. |
| `native.month-next` | Rust chrono | 1.08× | Chrono parses a dynamic year-month. The peer slices literal fields. Align input. |
| `native.month-range` | Jiff | 1.08× | Align construction of the same start and end from one input. |
| `native.day-add` | Rust chrono | 1.05× | The peer retains a typed date while Chrono unpacks then reconstructs for output. Match typed and field-returning boundaries. |
| `native.year-walk` | time | 1.05× | Match output representation and the January 1 endpoint policy first. |
| `native.civil-convert` | Rust chrono | 1.01× | Both build a typed date. Align barriers on the input fields. The direction changes across rounds. |

[Native workload source](../../bench/peer_coverage_native.rs) · [Jiff date parser](https://github.com/BurntSushi/jiff/blob/8842b0fcf7af2651f9d6de5689780d71088a2d7e/src/fmt/temporal/parser.rs#L568) · [Rust chrono 0.4.45 RFC3339 parser](https://github.com/chronotope/chrono/blob/170338250e836976a211e64728ec956e45e78a39/src/format/parse.rs#L192) · [time date increment](https://github.com/time-rs/time/blob/04c0ef283828e25a0c7fc270f28c053ceb26afcf/time/src/date.rs#L615)

## Measured progress

- `f45da54` puts epoch-day, midnight and native date parsing ahead of
  Jiff in all five runs. Partial-date field construction is within 1%
  of the best peer's median. [Paired native results](../../bench/PROFILE.md#rust-date-parsing-and-standalone-dateutil-traversal)
- `3703c94` removes the merge heap from standalone query traversal.
  Median count CPU fell 3.2% in the isolated fixture, with overlapping
  process ranges. The warmed wall-clock comparison against Python was
  240.9 µs versus 630.6 µs. The published short mixed-workload count
  uses a different warmup policy. [Warm count comparison](../../bench/PROFILE.md#warm-count-against-python-dateutil)

The next experiments are the rotating RFC3339 stages and the prepared
RRULE serializer. For native month and rounding workloads, align the
fixture contracts before implementing changes to close the measured gaps.

### Timestamp and RRULE follow-up

- `77fe58e` puts prepared RRULE formatting ahead of ical.js for
  a single rule and a batch of 64 different rules. The implementation
  adopts direct field emission and precomputed frequency prefixes.
- `fbaafc5` closes much of the rotating timestamp gap by protecting
  the cache's reused results from one-off strings. For 256 rotating
  inputs the candidate uses 767 ns per input versus Date.parse at
  257 ns. Separating the numeric scan, typed result construction and
  first-read epoch conversion is the next step on this row.

[Paired benchmark and allocations](../../bench/PROFILE.md#rotate-rfc3339-inputs-and-format-prepared-rrules)

### Scanner and raw calendar follow-up

- `3ca819f` improved the rotating mixed-offset fixture from 592 to
  548 ns per input. Its uncached UTC parse plus epoch read was faster
  than Date.parse in the separate UTC-only fixture.
- `cef1048` improved the four-property raw calendar parse and format
  workload from 28.8 to 16.7 µs. ical.js measured 7.0 µs. The next
  recurrence import work should target the normalized rule handoff
  and measure generation independently.

[Stages and paired benchmarks](../../bench/PROFILE.md#rfc3339-scanner-and-icalendar-date-line-resolution)

### Normalized import, peak heap and aligned native fixtures

- `8bcc329` reuses validated attributes in recurrence import. The focused
  combined Google, RFC 5545 and dateutil medians dropped. Process ranges
  overlapped, and the rrule.js profile showed opposite directions across
  harnesses. Prepared rrule.js-profile expansion remains a priority.
  [Import and expansion stages](../../bench/PROFILE.md#normalized-recurrence-import)
- `5fb6f62` directly collects a plain one-shot RFC 5545 UTC secondly
  recurrence. The 5,000-instance memory fixture now peaks at 16.22 MiB
  against 20.48 MiB for ical.js. Retained bytes and allocation traffic
  also beat ical.js.
  [Memory results](../../bench/PROFILE.md#one-shot-allocation-for-5000-utc-occurrences)
- `00a3e4e` measures all native month and rounding rows against the same
  validated inputs. Chrono leads by median on all five. The gap changed
  with the fixture alignment.
  [Native results](../../bench/PROFILE.md#native-month-and-rounding-fixture-alignment)

### Fixed-field parsing, ISO weeks and dateutil count

- `67f2b58` puts native whole-second RFC 3339 parsing ahead of time
  on the same signed-offset input. Native day-walk still trails time.
  [Native timestamp results](../../bench/PROFILE.md#native-rfc-3339-fixed-width-parse)
- `eaaa580` further reduces rotating mixed-offset RFC 3339 latency.
  Date.parse still leads the scalar epoch observation. `190d638`
  improves single and rotating ISO week reads and leads Temporal in
  the focused harness.
  [Timestamp and week results](../../bench/PROFILE.md#repeated-signed-offsets-and-iso-weeks)
- `579c66b` puts unfiltered 365-day UTC dateutil count ahead of
  Python dateutil in the prepared, uncached diagnostic.
  [Count results](../../bench/PROFILE.md#plain-utc-daily-dateutil-count)
- `37923a0` improves compact iCalendar parsing. The typed four-line
  read and write leads ical.js when both read three epoch values and
  COUNT. ical.js still leads the wire-only round trip.
  [Both calendar contracts](../../bench/PROFILE.md#typed-and-string-only-icalendar-round-trips)

### Dateutil traversal, replacement and wall-clock parsing

- `8225eb5` puts plain UTC daily slice, before and contains ahead
  of Python in the matched observation harness. The other simple daily
  traversal queries and the set controls also improved. Import of a
  fresh dateutil rule still trails Python.
  [Query results](../../bench/PROFILE.md#plain-utc-daily-dateutil-traversal-and-replacement)
- `ad3323c` puts the focused replace-and-count workload ahead of
  dateutil 2.8.2. Import controls remained close across builds.
  [Replacement results](../../bench/PROFILE.md#plain-utc-daily-dateutil-traversal-and-replacement)
- `06f7544` puts canonical clock reads and wall datetime parse and
  format ahead of the Date adapters in the focused diagnostics.
  [Clock results](../../bench/PROFILE.md#fixed-width-clock-and-wall-datetime-parsing)

### RFC and rrule.js-profile one-shot collector

`ac2abea` reduces prepared expansion of the three-occurrence UTC daily
rule to 1.82 µs for RFC and 2.27 µs for the rrule.js profile. End-to-end
read and expansion still trail the shared rrule.js adapter by 1.38× and
1.32×. The next target on these rows is import, including repeated
DTSTART processing in the rrule.js profile. Graph and Google still have
provider-specific preparation gaps. [Prepared and combined timings](../../bench/PROFILE.md#plain-utc-daily-rfc-and-rrulejs-profile-expansion)

### Remaining gaps under the broad benchmark protocol

The latest full TypeScript and Python rerun keeps the Graph, dateutil,
rrule.js-profile and Google import rows open. The rrule.js-profile
microbenchmark narrowed it to 1.32×, and the broader rotation reports
2.27×. ISO week and dateutil replace also show different rankings in
the focused and mixed runs. The rotating mixed-offset RFC 3339 fixture
is still 2.10× against Date.parse in its paired benchmark. Native day
walk remains behind time. The manifest keeps the exact contracts for
the aligned month, clock, and typed calendar comparisons, so their
results can be reproduced separately.
[Current matrix and measurements](../../bench/PROFILE.md#broad-current-matrix-check)

`e8dd77f` puts the focused daily RRULE parse-and-format at
0.83 µs against ical.js at 1.21 µs. The stable
option shape, duplicate precedence and diagnostic order passed the
RRULE differential. [Focused RRULE parse](../../bench/PROFILE.md#resolve-only-supplied-rrule-fields)

### Provider import and recurrence construction

Graph keeps its resolved anchor and uses the plain UTC daily collector
where applicable. Google also reuses the collector for ordinary UTC
daily rules, while the rrule.js profile keeps the decoded unzoned
DTSTART. All three lead their focused adapters in five paired runs.
The broad `b1f71cd` report tracks the remaining mixed-workload gaps.
[Provider timings and validation](../../bench/PROFILE.md#pass-resolved-provider-starts-directly-to-recurrence-assembly)

Compact dateutil dates skip the flexible parser. Single unparameterized
iCalendar date lines skip repeat header work without losing typed date
information. The focused typed calendar case leads ical.js, while the
string-only comparison and dateutil import remain open.
[Calendar and integrated matrix](../../bench/PROFILE.md#compact-dateutil-clocks-and-single-calendar-date-lines)

### Native successor

The aligned 366-day fixture checks all emitted dates and shows a
1.89× gap to time. A year-segmented fold using the safe Rust chrono
ordinal constructor was slower than the existing checked successor.
The fastest peer's packed increment and the dependency's successor
account for the remaining opportunity in the inner loop.
[Matched day walk and discarded experiment](../../bench/PROFILE.md#native-day-walk-with-matched-endpoints)

### Timestamp construction and dateutil one-shot expansion

The 8,192-input mixed-offset timestamp stream is within 10% of
Date.parse, and the 256-input comparison remains at 2.27×. The change
removes intermediate successful validation work without changing
disambiguated offsets or error messages.
[Timestamp controls](../../bench/PROFILE.md#rfc-3339-cache-miss-construction)

Standalone dateutil daily expansion now beats Python by median in two
mixed runs. The combined matrix also puts Graph, Google and RFC 5545
import ahead. The mixed results still show gaps on rrule.js-profile
import, dateutil replacement and RRULE parse and format. Their focused
comparisons showed different rankings.
[Dateutil and integrated timings](../../bench/PROFILE.md#collect-standalone-dateutil-daily-occurrences-directly)

### Calendar formatting and steady recurrence reads

The focused iCalendar string round trip is 1.14× ical.js. With
typed epochs and COUNT checked, Chrono takes about one-third of
the peer's time. The warmed, mixed diagnostic puts the raw calendar
and RRULE round trips within 7% of ical.js. Prepared formatting and
the RFC 5545 and rrule.js-profile readers still have warmed gaps.
[Calendar output and steady recurrence diagnostics](../../bench/PROFILE.md#emit-single-calendar-date-lines-directly)

### RP-02 Require recent reuse before evicting timestamp results

**Agent-chosen, pending operator review.** The previous admission rule
accepted a repeat whenever its key remained in the bounded pending
set. A 256-key cycle could rotate the whole 128-result cache. The
new policy only admits on a repeat within one cache capacity, with
a per-key lookup counter in the pending table.

The 256-key boundary sweep beat Date.parse, and the published
batch was within 3% of Date.parse. The published Chrono batch
slowed from its immediately preceding code in the same comparison.
The earlier pending-set policy costs one scoped revert to restore.
[Cache sweep and published fixture](../../bench/PROFILE.md#rfc-3339-cache-admission-across-working-set-sizes)

### Validated RFC input and packed native successor

The RFC start handoff reduced the warmed import from 34.81 to
25.60 µs against rrule.js at 23.38 µs. The focused runner puts
Chrono ahead. [RFC import reproduction](../../bench/PROFILE.md#carry-the-validated-rfc-5545-start-into-assembly)

A diagnostic dependency patch brought the native walk to 169.0 ns.
The stock dependency takes 296.3 ns in that isolated run. A successor
change in Rust chrono would address the measured gap while retaining
Tento's public `NaiveDate` type.
[Native dependency experiment](../../bench/PROFILE.md#packed-successor-dependency-experiment)

### Prepared RRULE emission and rule identity

Prepared RRULE emission is within 6% of ical.js in the warmed
mixed run and leads in the focused benchmark. Rule identity work
improved focused rrule.js-profile import. The sustained mixed
comparison still favors rrule.js, so profile construction remains
open there. Duplicate EXRULEs now keep the first equivalent rule.
The audit also found a synthetic yearly inclusion with a distinct
internal rule count in rrule.js. No public query difference was
established for that input.
[Prepared rules and identity results](../../bench/PROFILE.md#format-prepared-rrules-and-deduplicate-only-when-needed)

### Latest matrix

The mixed matrix now has four recurrence gaps and one dateutil gap.
The largest are dateutil replacement at 1.89×, the calendar string
round trip at 1.84×, and the rrule.js-profile read at 1.78×. The
prepared RRULE format leads its peer in this protocol. A separate
sustained run puts calendar round trip and prepared RRULE format
near parity and the rrule.js-profile read at 1.16×. The original
256-input timestamp batch is within 3% of Date.parse.
[Current matrix and replay command](../../bench/PROFILE.md#current-mixed-matrix)

### Count replacement and repeated provider imports

The count-only dateutil replacement is ahead of Python in both
mixed runs. Normalizing already separated property lines directly,
constructing calendar date lines during validation, and reusing
resolved provider state lowered sustained import times. On the
combined mixed matrix, Graph and RFC 5545 imports led their adapters.
The rrule.js-profile mixed read still trails, and the iCalendar
mixed gap changed from 1.72× on CPU 18 to 1.06× on CPU 16.
The sustained controls led both peers.
[Replacement and integrated comparisons](../../bench/PROFILE.md#count-only-replacement-and-direct-calendar-parsing)

### Stock native and provider results

Batched day folds beat time with the stock Rust chrono dependency.
Integer year iteration and decoded-field error resolution closed the year
walk and invalid-date gaps on the matched fixtures. The full native run
came within 7.4% of the fastest peer across all 29 workloads.

UTC Graph calendar view and scalar RRULE parsing lead their adapters.
The latest mixed recurrence run has two remaining gaps on CPU 18.
rrule.js-profile import is 1.26× its peer and the iCalendar string
round trip is 1.14× ical.js. Dateutil leads on all 13 CPU 18 rows.
The CPU 12 cached index query is 1.04× Python dateutil.

[Paired results and reproduction commands](../../bench/PROFILE.md#stock-native-iteration-and-short-recurrence-paths)

The fresh batch and heap runs also favor Chrono, including the rotating
256-input timestamp batch and peak growth for 5,000 UTC seconds.
The remaining difference is concentrated in short mixed imports and
string round trips. The batch and mixed protocols are recorded separately.
[Batch check and rejected follow-up experiment](../../bench/PROFILE.md#recheck-of-batch-timing-and-heap-growth)

### Direct UTC binding and clock cadence

Canonical rrule.js import and expansion now leads rrule.js on the short
mixed fixture and a rotation across all seven frequencies. The weekly
collector keeps the cursor at the year 9999 boundary to preserve the
reference's possible January spill. Calendar dispatch and formatting
improved steady typed round trips. In the short mixed matrix, the
remaining small-cell differences were the CPU 14 iCalendar string
round trip and CPU 18 prepared RRULE formatting. Both lead their peer
in focused warm runs. [Source, paired results and replay commands](../../bench/PROFILE.md#direct-utc-profile-binding-and-calendar-wire-costs)

### Matched date and time boundaries and cached dateutil indices

Direct UTC day extraction, optional civil validation and warm timezone
retrieval closed the gaps on those matched paths. Warm `get` resolves
one microtask earlier. The duration and invalid-clock runners show the
cost of typed results and fresh errors separately from scalar or
boolean observations.

Cached dateutil indexing now reads an already visible cache entry
directly. The index-179 query moved from 18.59 µs to 1.03 µs against
Python's 17.14 µs. The reference replays the cached prefix until the
whole series has been read. Chrono still honors the batch boundary on
prefetch failure. All 25 short mixed recurrence rows and all 13
dateutil rows led their matched peers in the latest runs.

Inlining partial-date construction put the full native fixture
slightly ahead of Rust chrono. The remaining native gap is day add at
1.049× Jiff. The month-range result is 1.009× Jiff by the process
medians, with Chrono ahead in three of five trials. Jiff's `tomorrow`
shortcut avoids general span arithmetic. Moving the same branching
idea into the Chrono-backed implementation did not improve the
complete fixture consistently.

[Results and replay commands](../../bench/PROFILE.md#matched-date-and-time-boundaries-and-cached-dateutil-indices)

### RFC 3339 cache recency

**Agent-chosen, pending operator review.** The parser formerly rewrote
the map on each hit to maintain insertion order. The map now indexes
linked entries and maintains exact recency through the links. This is
local to the parser and can be reverted in one commit without data
migration. The bounded node overhead buys faster cache hits, including
a repeated offset read at 37.5 ns against Date.parse at 183.1 ns.
The 512-key sweep still shows a 6.6% median paired slowdown against
the previous implementation, and forced sustained admission trails
Date.parse. A one-entry shortcut was smaller but slowed the rotating
256-input control. [Paired results and reproduction](../../bench/PROFILE.md#rfc-3339-cache-hits-without-rewriting-the-map)

### Single-day civil arithmetic and cache admission stress

The direct native field step closed the fixed leap-day gap and cut
the rotating next-day workload to 1.02× the fastest peer. The final
run observed 1.05× on previous-day shifts and 1.07× on 7- or
17-day shifts. The earlier previous-day probe was faster after the
same implementation change. Both the full-fixture and rotating
results are retained.

The repeated-pair timestamp stress still favors Date.parse when the
result is a scalar epoch. The fuller workload returning the epoch
and written wall timestamp took 1.60 ms in Chrono, 3.57 ms in
Temporal, and 6.04 ms in Luxon. The pending-write and date-prefix
experiments were discarded after the wider-stream controls.

[Matched results and replay commands](../../bench/PROFILE.md#native-one-day-arithmetic-and-timestamp-admission-churn)

### Deferred RFC 3339 admission with reusable validation

**Agent-chosen, pending operator review.** Keep the newest pending
timestamp in one private slot and save its validated scalar fields
and interned timezone. An immediate repeat admits a fresh datetime.
This reduces scanner work and temporary map entries while retaining
the pending capacity, exact eviction order, and mutable object
behavior. A delayed repeat uses the ordinary scanner. The change
can be removed by reverting 3dfbdf1.

The isolated scalar stress now beats Date.parse on CPU 14 and
continues to trail on CPU 18. The last-date prefix trial and
memoized year trial gave weaker results. The latest recurrence
and dateutil controls lead across their full matched grids.
[Measurements and replay](../../bench/PROFILE.md#reuse-validated-rfc-3339-fields-during-cache-admission)

### Google UTC daily overlap and edits

Seek directly to the first possible overlapping day for a plain UTC
daily rule. Seven-day queries starting 120 days after the master went
from 574 to 8 µs with no edits and from 629 to 191 µs with 128 edits.
The new runner checks ordered epochs against rrule.js and ical.js
with fixture-specific edit adapters. In the separate suffix-check
replay, the early 128-edit query fell from 1.23× to 1.09× its fastest
peer. Each ratio uses the peers measured with the respective revision.

The larger scalar timestamp shortcut was dropped after reproducing a
cache eviction difference with a caller-held datetime. The smaller
suffix check keeps shared parsing and passed the Google fixture suite.
Forced-admission parsing and some native civil shifts still trail
their fastest peer in focused runs.
[Replay commands, all nine windows and evidence](../../bench/PROFILE.md#seek-to-the-google-utc-daily-overlap-window)

### Private RFC 3339 cache node reuse

The forced-admission scalar read now leads Date.parse on CPUs 10
and 14. It remains at 1.18× on CPU 18, and an 8,192-key rotating
stream remains at 1.38× on CPU 16. The implementation reuses the
evicted private recency node and keeps each returned datetime fresh.
V8 can return an epoch scalar directly, while Chrono's public parser
also returns civil fields and the written offset. The matched
epoch-plus-wall-time benchmark leads Temporal on the measured
CPU 16 run. The native follow-up should compare offsets with
both field-triple and formatted outputs to isolate the cost of
repacking a civil result for formatting.
[Measurements, controls and replay](../../bench/PROFILE.md#reuse-the-displaced-rfc-3339-cache-node)

### Signed civil fields and same-day clock allocation

The native field-to-field runner confirms parity or a lead on
one-day steps in the paired CPU 12 replay. General signed shifts
went from 1.13× to 1.05× by taking short in-month shifts directly
in the fields. The formatted general-shift fixture still trails
Rust chrono by 5%.

The same-day clock shortcut cut sampled Google edit allocation by
11%. Early 128-edit latency still trails the best adapter by
8–11% across two cores. The latest 8,192-key mixed stream remains
1.72× Date.parse in the focused CPU 16 run. Over half of Chrono's
sampled allocated bytes came from rich result construction.
The offset scanner experiments changed the ranking across stream
types and were discarded. The mixed and signed-only controls
are retained in the runner.
[Native replay](../../bench/PROFILE.md#field-to-field-native-civil-shifts) · [Clock and parser profiles](../../bench/PROFILE.md#same-day-clocks-and-long-rotating-timestamp-streams)

### Parse an RFC 3339 epoch directly

**RFC3339-EPOCH, agent-chosen, pending operator review.** Use a
separate `DateTime.epochFromRfc3339` API for callers that need
the written Unix milliseconds. Share strict scanning and return
the existing Result type to retain diagnostics. The method avoids
rich construction and reads independently of mutable, cached
DateTime objects. A null-returning function in `MsSinceEpoch`
would reduce the result wrapper cost and would lose diagnostic
detail. The chosen method is implemented at `3c868cf`. Reverting
that commit removes the additive method and its benchmark, with
callers able to use the rich entry point again.

The scalar method leads Date.parse on all three 8,192-key streams
in the CPU 10 replay. The rich-to-epoch benchmark retains its own
row and remains 1.24× on the steady 8,192-key CPU 12 comparison.
The short rich cache remains faster than scanning the wire again.
There is a potential bulk caller in the scheduling availability
selector, which currently reads only the epoch from a parsed
semantic timestamp. Adoption would need to preserve partial-key
normalization and should be measured on that caller separately.
[Reproduction and allocation profiles](../../bench/PROFILE.md#parse-an-rfc-3339-epoch-directly)

### Reuse probation slots and cross one month directly

The rich RFC 3339 parser now reuses most probation storage. The
steady 8,192-key gap fell from 1.24× to 1.12× Date.parse, and the
forced-admission control on CPU 18 fell from 1.25× to 1.03×.
Sampled allocation on the long stream fell by 13%. The warm cache
control was within 2%, and identity, collisions and wraparound
matched the old storage.

The general native field workload leads the best peer by 12–13%
on CPUs 10 and 12. The separate long-only row stays at 1.20× time,
and the formatted previous-day replay reached 1.04×. The large
offset path still packs and unpacks the date.

**RFC3339-PROBATION-SLOTS, agent-chosen, pending operator
review.** The deferred table uses lazy fixed slots with a spill
map, allocated only after a distinct pending miss. The former
single Map was simpler and repeatedly allocated new backing
storage. The table preserves its key bound and admission behavior,
and reverting `2a7c10d` restores the old storage.

The complete wall-field benchmark now leads all measured peers
for the mixed, UTC-only, and four-offset streams. The four-offset
rich-to-epoch control remains 1.75× Date.parse in steady CPU 8
runs. The scalar reader leads that control.
[Matched rich fields](../../bench/PROFILE.md#compare-long-timestamp-streams-with-wall-fields-and-offsets)

The published benchmark results predate these measurements.
A closure audit needs a common-revision replay joined by workload
ID, with engine version, setup and exact observed output for each
row. Keep direct format or provider work separate where the peer
adapter uses a different contract. Preserve allocation, peak growth
and retained heap as separate observations.
[Cache controls](../../bench/PROFILE.md#reuse-probation-storage-on-rich-rfc-3339-misses) · [Civil shift controls](../../bench/PROFILE.md#shift-short-signed-spans-across-a-month-boundary)

### Common-revision replay

All 153 site workload IDs and peer sets matched at `2a7c10d`.
Among the 80 ranked rows, raw iCalendar parse and format is
the largest open median gap at 1.21× in the mixed replay and
leads in the isolated replay. The two other median differences
are native month range and civil conversion, both within 2%.
Dateutil, batch timing, allocation and peak heap lead by median.

The largest focused differences remaining are four-offset rich
parsing when the caller observes only its epoch, native long-only
field shifts, early Google edit-heavy queries, and retained heap.
The JavaScript datetime rows still need preparation-matched
comparisons where the current adapters time different operations.
[Current replay](../../bench/PROFILE.md#replay-all-catalog-workloads-at-one-revision)

### Long shifts, rotating offsets and retained arrays

Long-only native shifts now lead time on two cores using direct
Gregorian conversion. The offset memo cut the four-offset rich
projection from 1.71× to 1.17× Date.parse in steady CPU timing.
The elapsed benchmark remains at 1.32×. The early 128-edit query
now leads its fastest fixture adapter on both measured cores,
at 0.86× and 0.92×.

The scaled retained-array measurement puts Chrono and rrule.js
within 6 bytes at 120 outputs and at the same median for 5,000.
The earlier single-array deltas include whole-isolate drift.
[Long-shift and parser results](../../bench/PROFILE.md#long-civil-shifts-through-gregorian-day-numbers) · [Retention replay](../../bench/PROFILE.md#measure-held-recurrence-arrays-by-scaling-the-root-count)

### Compact iCalendar validation and short-block stalls

Valid compact timestamps now construct their civil date after
checking the scanned fields directly. Warm round-trip latency
fell by a median paired 5–7% on two cores and came in at
0.50–0.61× ical.js. The short-mode medians were 1.08× and 0.54×
on those cores. Instrumented baseline runs found that short
stalls were predominantly time spent waiting to run on the CPU.

In the four-offset control, the scalar RFC 3339 reader took
87.52 ns/input against Date.parse at 169.85 ns/input. The rich
parser still costs 198.67 ns/input when followed by a first epoch
read. It remains a regression control for the rich API.
The matched wall-field comparison also checks the written offset
and seven civil fields, and Chrono leads that comparison.
[Measurements and reproduction](../../bench/PROFILE.md#validate-compact-icalendar-dates-without-a-temporary-result)

The remaining two apparent date/time gaps had mismatched setup.
With both sides reading the same offset text and emitting the same
UTC strings, Chrono took 0.73× Date's time. Chrono's scalar parse
followed by UTC formatting took 0.60×. Matching prepared Gregorian
inputs for a Hebrew calendar grid put Chrono at 0.34× Temporal.
[Matched fixtures and reproduction](../../bench/PROFILE.md#match-offset-normalization-and-hebrew-calendar-grids)

### Native week iteration

A full 29-row native replay surfaced a 14.3% shortfall in
the 53-week iterator. Checked day arithmetic and cross-crate
inlining reduced paired time by 23–26%, closing the gap on
both cores. The subsequent full replay led 28 rows. Civil
conversion was 0.69 ns slower on CPU 12 and 1.27 ns faster
in the CPU 16 capture. [Native week results](../../bench/PROFILE.md#step-the-native-week-iterator-with-checked-days)

### Prepared RRULE serialization

The full recurrence replay surfaced a small steady gap on the
single prepared RRULE. Separating selector formatting from the
live COUNT and INTERVAL writes improved the paired medians by
8–13% and brought the steady fixture within 0.83 ns of ical.js
on both cores. The 64-rule fixture improved 14% and came in at
0.51× ical.js. The direct single-parameter return was discarded
after review reproduced changes to live order reads.
[RRULE results](../../bench/PROFILE.md#keep-numeric-rrule-writes-in-the-live-parameter-loop)

The full replay still measured the single prepared RRULE at
1.07× ical.js warm and 1.31× in short blocks on CPU 12.
Raw iCalendar led in both modes. The other 23 recurrence rows
also led in both modes, using the same output checks and peer sets.

### Native civil conversion

Disassembly confirmed a wrapper call in `YearMonthDay::to_nd`;
both engines use Rust chrono's packed date constructor. Inlining
removed the wrapper and cut the paired typed time by 23–25%.
The rotating typed and JSON controls are within 0.34 ns of
Rust chrono, while the original single-date catalog fixture
still varies by core and process layout.
[Native civil conversion results](../../bench/PROFILE.md#inline-native-civil-conversion-at-the-crate-boundary)

### Internalized parameter names

The scalar RRULE parser stores the already-recognized
`COUNT` and `INTERVAL` names as literals. This removes V8's
string-content comparison on the prepared scalar path and
retains the rule's live order. The warm paired row now comes
in at 0.90–0.91× ical.js. Short-block outcomes still vary with
core and process. [Scalar key results](../../bench/PROFILE.md#store-recognized-rrule-parameter-names-as-literals)

### ISO year start

The catalog arms used numeric and string inputs. The matched
numeric-year fixture puts Chrono ahead of Date, and direct
construction of the first ISO Monday cut paired time by 17.2%.
The returned cache and diagnostics matched in 10,010 checks.
[ISO year start results](../../bench/PROFILE.md#compute-the-first-iso-monday-from-januarys-weekday)

### ISO week from civil text

Both catalog adapters parse the input before reading the ISO week.
The rotating cold-date control uses identical strings. The shared
fixed-width ASCII scanner reduced Chrono's paired time by 60% to
0.16× Temporal and preserved the original diagnostics for invalid
input. [Cold ISO week results](../../bench/PROFILE.md#scan-fixed-width-civil-dates-before-reading-the-iso-week)

### Final catalog audit

The all-catalog replay checked 153 comparisons across 151 workload
IDs with the same peer sets. Chrono led all 25 warm recurrence,
13 dateutil, nine batch, and four allocation and peak-heap rows.
Raw iCalendar took longer than ical.js in the short adaptive
replay. In fixed 64-operation blocks, the engine that ran second
was faster in each of the five processes. Native month range was
0.83 ns slower by separate medians and 0.999× by paired ratios on
CPU 16. The CPU 12 capture also changed the build revision. Held recurrence arrays matched rrule.js
within 33 bytes for 120 outputs and exactly at 5,000.

The retained-Error civil control put Chrono at 0.98× and 0.74×
Temporal on the two measured cores after removing redundant
allocation and validation. The prepared iCalendar and UTC-add
date/time controls also led their measured peers.
[Catalog audit and evidence](../../bench/PROFILE.md#catalog-parity-audit)

### Paired verification

At `46da1d4` the isolated first-64 iCalendar workload met the 5%
parity margin on performance and efficiency cores. The warmed
ratios were 0.41× and 0.49× ical.js. With the newer native build,
month range met the margin on the efficiency core. The
performance-core interval of 0.998–1.083× stayed inconclusive.
The two matched catalog replays preserved all measured peers and
produced 153 comparison rows each.
[Focused results, reproduction and catalog evidence](../../bench/PROFILE.md#paired-verification-after-the-benchmark-review)
