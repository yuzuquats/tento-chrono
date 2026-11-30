# Recurrence readers depend on the core, and the core depends on none of them

Status: design draft r3, with the operator's CRL-1 to CRL-4 answers (2026-11-28), CRL-5 and CRL-6 confirmed and CRL-7 decided, and CRL-4 and CRL-8 to CRL-13 answered (2026-11-29). r2 passed reviews by Fable and gpt-6.2-astra. r3
then fixes nine correctness findings from checking the API sketch against the
code before phase 1; they are listed under "Findings carried as tests". Phases 1
and 2 are in, and published to tento-chrono master at `29bcf89` (2026-11-29). Phase 1 dropped the barrel import, and the eager-size gate now
measures with code splitting, covers `mod.ts` and has a read-and-query
benchmark beside it. Its measurement moved one item to phase 3 (see "Why
splitting does not help `mod.ts` yet"). Phase 2 left the shared generator
with no dialect imports, and a gate holds it there (CRL-5, CRL-6). Phase 3 is
in locally: the core entry `@tento/chrono/recurrence` holds the `Recurrence`
base, `ContentLines` and `Rfc5545Recurrence`, and the series' `rfc5545` profile
answers through it. Phases 4a–4d are in locally: `GraphRecurrence` at
`@tento/chrono/recurrence/graph`, `GoogleRecurrence` at
`@tento/chrono/recurrence/google`, `RruleJsRecurrence` at
`@tento/chrono/recurrence/rrule-js` and `DateutilRecurrence` at
`@tento/chrono/recurrence/dateutil` (CRL-8, operator-confirmed), and the series'
`outlook`, `google`, `rrule-js` and `dateutil` profiles answer through them.
The series imports the dateutil reader statically (CRL-9, moot since phase 5).
Chrono's phase-5 changes are in locally: the series, `fromICalendar`, the `profile` string and
the one-rule `Recurrence` are gone, and `mod.ts` exports no reader class.
CRL-10 to CRL-13 record the API shapes the removal needed (answered). Phase 6 measured the TS namespaces; they stay (CRL-4,
operator-confirmed). `GoogleEventGenerator.fromLines()` parses the lines, looks up the
zone and constructs the generator in one call. r3 adds two rrule.js
fixture cases. Sizes
come from an export of the development tree before phase 1, and line
references are to that tree; r3's own sections use a slightly later one. The class naming is operator-chosen
(see "Decisions").

Today one call reads every iCalendar dialect Chrono emulates:
`Recurrence.fromICalendar(lines, { profile: "google" })`. The profile is a
string the series compares throughout its read and query paths, so the series
imports every dialect's code, and the shared rule and instance code carries
about 30 vendor-named behaviour flags. A caller that wants only RFC 5545, or
only date filters, still loads all of it up front.

This plan inverts the dependency. Each dialect becomes a class in its own
module that reads its own native input and owns its query behaviour. The core
holds RFC 5545 and the shared traversal, and imports no dialect.

It changes the public TypeScript API of `tento-chrono` and adds an entry
point. It does not change what any dialect returns: every fixture suite must
give identical results before and after.

## What a caller loads today

Bundled with `deno bundle --minify --platform=browser` from an export of
that tree (both reviewers reproduced these within a few bytes):

```review-table
| Snippet imports                              | Bytes, minified | Includes dateutil TZif and Windows zones |
| -------------------------------------------- | --------------- | ---------------------------------------- |
| NaiveDate.Filter walk, from naive-date.ts     | 66,927          | no                                       |
| the same walk, from mod.ts                    | 616,494         | yes                                      |
| RRule.parse only, from recurrence/rrule.ts    | 616,438         | yes                                      |
| Recurrence.fromICalendar, RFC 5545 only       | 616,473         | yes                                      |
```

These are single-file bundles. The TZif data (`dateutil-tzif-data.ts`),
`dateutil-dates.ts`, `graph.ts` and `graph-timezones.ts` are already dynamic
imports (`series.ts:1654`, `:1792`, `:1811`; `recurrence.ts:1407`). With
`--code-splitting`, Fable measured the TZif data as its own 253 KB chunk,
`dateutil-dates` at 25 KB and `graph` at 18 KB; the eager shared chunks are
214 + 67 + 22 KB. So the measure that matters is the **eager** graph, and the
existing lazy imports must stay lazy.

Three mechanisms keep the eager graph large:

1. **The core imports the barrel.** `chrono/recurrence/rrule.ts:11` imports
   `../mod.ts`, so any importer of `RRule` statically reaches the whole package.
2. **Shared code calls dialect helpers through vendor flags.** Phase 2
   removed these imports; the sites below are as the plan found them.
   - `rrule.ts:15,17` and `instances.ts:27`, `:29-35` value-import Google
     Julian-calendar, Google yearly-wrap and dateutil clock helpers, selected by
     flags such as `googleJulianCalendar`, `dateutilBoundedCalendar` and
     `rruleJsClock`. (`instances.ts:26` imports `rrule-js-calendar` as a type
     only.)
   - `recurrence.ts:18-38` value-imports `google-calendar-utils`,
     `google-julian-calendar`, `google-timezones` and `rrule-js-calendar`,
     re-exports `DateutilTzif` and `DateutilPosixZone` (`:43-44`), and holds
     `GoogleEventGenerator` (`:1098`) and `RecurrenceComposition.GOOGLE`.
   - `ical-attributes.ts:110` and `ical.ts:84` take a profile argument.
   - 40 top-level variable initializers in production recurrence files are
     headed by a call or `new` (for example `graph-timezones.ts:13`
     `const SAMOA_SKIP = NaiveDate.parse(...)`). That counts what a bundler
     must assume may have effects, not observed effects. Phase 1 measured
     them with value namespaces stripped. Across nine recurrence modules,
     neutralizing any single top-level statement shrinks the `mod.ts` eager
     graph by less than 3 KB, and marking every single-line call initializer
     pure saves 217 bytes.
3. **The series dispatches on a name.**
   - `RecurrenceSeries` (`series.ts:289`, 158,798 bytes) has 151 lines that
     contain a quoted dialect name (including `"outlook"`, Graph's internal
     name), 131 of them direct `profile` comparisons.
   - `ICalendarRecurrenceOptions` (`series.ts:125`) is one bag of prefixed
     options. `read` (`series.ts:1565`) forwards them as
     `profile === "x" ? option : undefined` (`:1614-1629`), and some of them
     change tokenization: `dateutilUnfold: dateutilCompatible || dateutilUnfold`
     (`:1620`) and the rrule.js unfold default derived from `compatible` and
     `forceSet` (`:1624`).
   - Profile-only queries throw on another dialect's series (`series.ts:677`,
     `:797`, `:926`).
   - 21 `this.profile` branches run at query time, outside the read:
     fast paths (`:348` dateutil UTC daily; `:370-426` rrule.js clock units,
     Google's 2099 clamp, RFC secondly, Graph UTC), the RFC coverage wrapper
     (`:1190`), the rrule.js invalid-TZID throw (`:1236`), the RFC fold override
     (`:1252`), Google's yearly wrap (`:1263`), the written-form path (`:1266`)
     and the dedup rule (`:1386`).
   - Google passes the query cutoff and an `includesRdate` predicate into
     traversal, rrule.js walks candidates in reference order for neighbour
     queries, and dateutil has its own cursor (`series.ts:995`, `:1201`,
     `:1310`, `:1340`).
   - `compositionFor` (`series.ts:2386`) builds a policy that closes over
     per-read state, and the constructor (`series.ts:295`) takes about 20
     positional slots of it.

The third mechanism is why a profile *value* (an object of hooks, as an
earlier layering proposal suggested) does not go far enough: the dialect differences sit
in the query paths and the shared generator as much as in the read.

### Why splitting does not help `mod.ts` yet

Phase 1 bundled `import { NaiveDate } from "mod.ts"` with esbuild 0.25.12
code splitting, and counted the entry chunk plus every chunk it imports
statically. `deno bundle --code-splitting` gives 288,540 bytes for the same
unmodified tree. The variants below strip or neutralize code in esbuild's
input, so they are not reachable through `deno bundle`. Three things each keep
the series in that eager graph, and removing one alone saves at most 100 KB:

```review-table
| Symbol-keyed static removed | Core's `import("./graph.ts")` removed | Value namespaces removed | Eager bytes |
| --------------------------- | ------------------------------------- | ------------------------ | ----------- |
| no                          | no                                    | no                       | 286,920     |
| no                          | no                                    | yes                      | 187,334     |
| no                          | yes                                   | yes                      | 187,046     |
| yes                         | no                                    | yes                      | 187,309     |
| yes                         | yes                                   | no                       | 160,647     |
| yes                         | yes                                   | yes                      | 58,288      |
```

- **A computed class key.** `RecurrenceSeries` declares
  `static [readBoundGraphSeries](…)` (`series.ts:1664`), keyed by a `Symbol`
  held in a variable (`:280`). A bundler cannot prove that evaluating the key
  has no effects, so the class, and the roughly 150 KB it references, is kept
  for any importer of `series.ts`. With the namespaces and dynamic imports
  stripped, making this one class removable shrinks the eager graph from
  187,007 to 33,459 bytes.
- **A lazy import from the core does not make its target's dependencies
  lazy.** Splitting assigns live code to chunks by which entries reach its
  *file* statically. `graph.ts` is lazy, but the `series.ts` code it uses is
  live, and `series.ts` is statically reachable from `mod.ts`, so that code
  lands in a chunk the entry imports. CRL-1's "the core imports no dialect"
  is what fixes this, not a dynamic import.
- **Value namespaces.** They compile to closures the bundler keeps, and they
  reference their classes. Stripping all of them takes the `mod.ts` graph
  from 286,920 to 187,334 bytes, and the deep `NaiveDate` graph from 66,483
  to 17,952.

Phase 1 therefore cannot move the `mod.ts` number without the API change, and
the symbol fix would have no measurable effect on its own. It is a phase 3
requirement, gated when it can be.

## The library dialects read text, not iCalendar

RFC 5545 and Google read content lines with `calendarContentLines`
(`ical-attributes.ts:61`). Graph's input is a structured event master; it
synthesizes text only on its wire-sensitive fallback (`graph.ts:600-619`).
dateutil and rrule.js read text that is not iCalendar, and they read the
**physical source**, not lines:

- dateutil scans `source.join("\r\n")` for every `TZID=([^:]+):` before
  unfolding (`series.ts:1783`, `dateutil-dates.ts:77-79`). The match crosses
  folds and array elements, and the last spelling wins.
  Fixture `recurrence-profile.dateutil-folded-tzid.json:7` splits
  `America/New_` from ` York` and expects a floating occurrence.
- rrule.js finds its start with a regex over `source.join("\r\n")`
  (`series.ts:1971`), which can match inside an RRULE value. Fixture
  `recurrence-profile.rrule-js-whitespace.json:140` splits a clock and expects
  `Invalid UNTIL value: 20260306T09`. Its scalar fast path keys on
  `inputLines.length === 2` (`series.ts:1768`).
- `libraryRecurrenceContentLines` (`ical-attributes.ts:110-173`) splits on
  whitespace and drops blanks, so its output does not partition the source,
  and its tokenization depends on `compatible`, `unfold` and `forceSet`.

So content lines are the input for RFC 5545 and Google only. The library
dialects take the source itself, snapshot it immutably, and tokenize it under
their own options. Per-line `written` text cannot stand in for that.

## The shape

```review-flow
flowchart LR
  T[text] --> CL["ICalendar.ContentLines.make / makeRaw"]
  CL --> R["Rfc5545 make"]
  CL --> G["GoogleRecurrence.make"]
  T --> D["DateutilRecurrence.make"]
  T --> J["RruleJsRecurrence.make"]
  M[Graph master] --> GR["GraphRecurrence.make"]
  R --> CORE["core: Recurrence base, traversal, explicit dates, RFC rule parser"]
  G --> CORE
  D --> CORE
  J --> CORE
  GR --> CORE
  class CL,R,CORE changed
  class G,D,J,GR new
```

Every arrow points toward the core. The core is a new entry point,
`@tento/chrono/recurrence` (the package exports only `./chrono/mod.ts` today,
`deno.json:5`), and it imports no dialect module.

```ts
// core: @tento/chrono/recurrence → chrono/recurrence/core.ts
// Recurrence and Rfc5545Recurrence are defined in this one module (see below).
export abstract class Recurrence {
  protected constructor(/* bound state each subclass owns */) {}
  /**
   * Synchronous, as RecurrenceSeries.occurrences is today (series.ts:344).
   * @throws {RecurrenceExpansionLimitError} when the generation budget runs out
   * @throws {RangeError} past calendar zone coverage, or on a comparison the dialect rejects
   */
  occurrences(query: Recurrence.Query): Recurrence.Occurrence[];
  // Protected hooks a dialect overrides; the shared traversal calls them.
  // A cursor takes the budget, not a query: it advances through successive
  // `through` dates, and the budget is spent across all of them.
  protected abstract createCursor(generationLimit?: number): Recurrence.Cursor;
  protected fastOccurrences?(query: Recurrence.Query): Recurrence.Occurrence[] | undefined;
  static get Default(): typeof Rfc5545Recurrence;
}
export namespace Recurrence {            // types only; erased
  export interface Query { through: NaiveDate; generationLimit?: number }
  export type Occurrence = NaiveDate | NaiveDateTime | DateTime<Utc>; // today's RecurrenceOccurrence
  /** @internal until phase 2 names the shared traversal */
  export interface Cursor { … }
  export type Default = Rfc5545Recurrence;
}
export class Rfc5545Recurrence extends Recurrence {
  static make(props: Rfc5545Recurrence.Props): Promise<Result<Rfc5545Recurrence>>;
}
export namespace Rfc5545Recurrence {
  export interface Props {
    lines: ContentLines;
    /** An external start; conflicts with a written DTSTART. */
    dtstart?: RecurrenceStart;
    /** Unchanged name and meaning; a rename is a separate pending decision. Defaults to "dtstart". */
    rfcDateMode?: "dtstart" | "written";
    /** VTIMEZONE transitions for a decoded TZID; today's rfcTimeZone (CRL-2). */
    timeZone?: (tzid: string) => TimezoneRegion | undefined | Promise<TimezoneRegion | undefined>;
  }
}

// ICalendar becomes a module namespace (export * as ICalendar), so that
// ContentLines and Raw shake independently. Today it is a TS namespace (ical.ts:9).
export class ContentLines {
  /** RFC 5545 §3.1: CRLF, folding, property names. Synchronous; snapshots its input. */
  static make(source: string | readonly string[]): Result<ContentLines>;
  /** Already one unfolded property per entry; written spelling is what the caller gave. */
  static makeRaw(lines: readonly string[]): ContentLines;
}

// dialect modules, each importing only the core. Props map one-to-one onto
// today's prefixed options (series.ts:125-166) with the prefix dropped.
GoogleRecurrence.make({ lines, dtstart, dtend, startMode, timeZoneFallback }): Promise<Result<GoogleRecurrence>>;
DateutilRecurrence.make({ source, dtstart, host, weekStart, parserYear, unfold, compatible, cache, tzids, tzif }): Promise<Result<DateutilRecurrence>>;
RruleJsRecurrence.make({ source, dtstart, hostTimeZone, unfold, compatible, forceSet }): Promise<Result<RruleJsRecurrence>>;
GraphRecurrence.make(master, { resolveTimeZone, allDayTimeZone, rangeStartOccurrence }): Promise<Result<GraphRecurrence>>;

// methods exist only on their class, with today's sync/async shape
googleRecurrence.calendarInstances(query): Promise<…>;  // async, as series.ts:911
graphRecurrence.calendarView(query);                    // sync, as series.ts:1043
dateutilRecurrence.contains({ at, forceSet });          // forceSet stays per query (series.ts:570-610)
```

Three props are easy to misread from their old names:

- **rrule.js `hostTimeZone`** (today `rruleJsHostTimeZone`) is the time zone
  of the process that ran rrule.js. It is not a TZID for the series. r2 called
  it `tzid`, which reads as the opposite.
- **dateutil `forceSet`** is not a read option. It is an argument to each
  dateutil query, as it is today. r2 put it on `make`.
- **Graph's options** are today's `GraphRecurrenceOptions` (`graph.ts:213`),
  re-exported as `GraphRecurrence.Options`. r2's `{ timeZone }` named an
  option that does not exist and left out all three real ones. Graph's `make`
  stays async because it awaits zone loads (`graph.ts:302`, `:427-487`).
  The Graph module imports `graph-timezones.ts` statically (`graph.ts:42-44`),
  so the dynamic import at `series.ts:1654` is no longer needed. The 47 KB zone
  table then loads with the Graph entry and stays out of the core.

### The core holds both classes

`static get Default()` is safe only while `Recurrence` and `Rfc5545Recurrence`
are defined in the same module. If they are split into two files, each imports
the other. `class Rfc5545Recurrence extends Recurrence` reads its base when the
class is defined, while the getter reads the RFC class only when it is called.
Which file finishes first then depends on the caller's import order:

```review-compare
== before: base and rfc in two modules (a two-module probe)
caller imports base.ts first
  base.ts needs rfc.ts → rfc.ts runs first
    rfc.ts needs base.ts → in progress, skipped
    class Rfc5545Recurrence extends Recurrence
    ReferenceError: Cannot access 'Recurrence' before initialization
caller imports rfc.ts first → "rfc-first ok true"
== after: both classes in core.ts
core.ts imports no dialect and no file that imports core.ts
every entry (core, mod.ts, each dialect) reads Recurrence.Default
```

The rule: `core.ts` imports no dialect module, and `Rfc5545Recurrence` stays in
`core.ts` while `Default` exists. This costs no tree-shaking. A bundler keeps or
drops a class as a whole, so `Default` already pulls the RFC class into any
bundle that uses `Recurrence`. The class is a thin wrapper over the RFC engine
that every dialect loads anyway (`rfc5545.ts`, 22 KB, no dialect references).
The payloads that tree-shaking is meant to drop are the dialect modules, and
none of them is in the core.

Each concrete class declares its own `make` and constructs itself
(`new GoogleRecurrence(…)`). The base declares no static `make`, because the
inputs differ in kind (lines, source text, a Graph master): a disjoint override
fails with TS2417, and astra's probe showed that a compatible-looking override
with a *required* extra field passes `deno check` and then throws `TypeError`
when called through `typeof Recurrence`. A polymorphic loop over factories is
therefore not offered; callers name the dialect they read.

`Parts`, `makeRaw` for series and the bound-state types stay `@internal` (as
`readBoundGraphSeries` is now, `series.ts:1664`) until phase 2 has given the
shared flags behaviour names. Each dialect then owns its bound state (dateutil:
TZif identity, zone maps, compatible-start state; Google: event generator) and
its query entry points; the core exports shared traversal primitives only where
their semantics agree, and keeps explicit-date kinds (RDATE vs DTSTART vs
EXDATE) distinct.

### Every `make` captures before its first await

The recurrence API contract requires wire values to be captured synchronously
before provider modules load; `tests/test_recurrence_api_contract.deno.test.ts`
pins it. In r2 that applies to every input, not just lines: the
source array, `dtstart`, `dtend`, the dateutil `tzids` record and `host`
(`series.ts:1591-1594`, `:1786`) and, for Graph, the nested master fields,
prototype getters and the copied `daysOfWeek`, together with all three options.
The resolver is captured as `options.resolveTimeZone?.bind(options)`
(`recurrence.ts:1375-1406`, before `import("./graph.ts")`), so a resolver
written as a method that uses `this` keeps working. Binding failures
stay `Result` errors. Each dialect gets a test that mutates every input right
after calling `make`, on a cold and a warm module cache.

### What each `make` owns

A dialect's `make` is the whole read for that dialect. The order differs:
Google normalizes the start before any zone lookup, dateutil resolves TZIDs
from the source before it chooses a DTSTART, and rrule.js finds its start in
the source.

```review-table
| Step   | RFC 5545                                                   | Google                                                                 | dateutil                                                                                  | rrule.js                                                                        |
| ------ | ---------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Input  | content lines                                              | content lines                                                          | source; lines by `splitlines()` (incl. U+001C–U+001E, U+0085), tokens by `str.split()` (also U+001F); single-space continuation | source; any whitespace splits when not unfolding; bare `FREQ=`; colonless DTSTART reads as a rule |
| Start  | exactly one DTSTART; conflicts with a supplied `dtstart`    | strips fractions only on submitted external timed starts; duration compares the first three fractional digits | last DTSTART wins; implicit "now" only when a rule exists                                  | start found in source text; can synthesize "now"                                |
| Zones  | VTIMEZONE, then `timeZone`, then platform                   | Google table, then `timeZoneFallback`; can reconstruct a platform zone after fallback | `tzids` replaces lookup for written ids (missing → floating); else supplied TZif, bundled TZif (lazy), platform IANA, POSIX; tzlocal from value parsing | platform; invalid host zone fails at binding; invalid TZID fails at expansion    |
| Rules  | strict; UNTIL and EXDATE value-type checks, EXDATE by `rfcDateMode` | drops parts the API drops; implicit yearly month                       | lenient integers, `MO(+1)`, BYEASTER                                                       | lenient; BYSETPOS keeps an integer scalar whole, splits comma lists by token and other scalar strings by character |
| Query  | RFC composition; coverage wrapper; fold override            | own event generator; cutoff and `includesRdate` in traversal; 2099 clamp; yearly wrap | own cursor; UTC daily fast path                                                             | reference-order neighbour walk; clock-unit fast paths                            |
```

### Defaults that depend on other props

Three defaults in `RecurrenceSeries.read` depend on another option. Each
dialect's `make` must apply them itself, because there is no longer a shared
read to do it:

```review-table
| Dialect  | Rule today (series.ts before phase 1)                                                                 | Pinned by                                                                          |
| -------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| dateutil | `compatible: true` unfolds even when `unfold: false` (`:1630`)                                     | `recurrence-profile.dateutil-compatible-mode.json`, "compatible mode unfolds even when unfold is false" |
| rrule.js | `unfold` has three states. Omitted with no other option: Chrono detects folds. Omitted with `compatible` or `forceSet` given: `false`, as rrulestr does (`:1633-1634`) | `recurrence-profile.rrule-js-whitespace.json`, the two "without unfold" cases added in r3 |
| Google   | fractional seconds are stripped from the start unless `startMode: "stored"` (`:1599-1615`)         | `Google Calendar fractional event clocks and duration` fixtures                   |
```

So `RruleJsRecurrence.Props.unfold` is `boolean | undefined`, and `undefined`
is a third state, not shorthand for `false`. Passing `compatible: false`
explicitly changes how a folded source is read. rrule.js 2.8.1 itself throws
`Unknown RRULE property 'CO'` for `RRULE:FREQ=DAILY;CO` / ` UNT=3` without
`unfold`, and Chrono matches it.

## Decisions

```review-table
| Question                                    | Answer                                         | Why                                                                                          |
| ------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Keep `profile` as a string?                  | No                                             | It forces the series to import every dialect and types options as one prefixed bag.         |
| A profile object of hooks?                   | No; this plan withdraws that earlier proposal  | Dialect behaviour sits in query paths and the shared generator, not only in read stages.     |
| `Google.make` in a `Google` namespace?        | No                                             | `X.make` builds an `X`.                                                                      |
| Do all dialects take content lines?          | No: RFC 5545 and Google only                    | dateutil and rrule.js read the physical source, and their options change tokenization.      |
| A static `make` on the base class?            | No; each concrete class owns `make`             | Inputs differ in kind; TS does not check static overrides soundly (bivariance, TS2417).      |
| Runtime namespaces for grouping?             | Types only, or `export * as`                    | A TS namespace with values compiles to one object bundlers keep whole.                      |
| Statics for removable code?                  | No; module-level exports                        | esbuild and deno bundle keep an unused static method on a class that is otherwise used.     |
| Rename `rfcDateMode`?                         | No                                             | Its name is a separate decision, pending operator review; this plan does not reopen it.      |
| Where does the new API live?                  | A new `@tento/chrono/recurrence` entry          | The old one-rule `Recurrence` is removed in phase 5 (CRL-3). |
| Split `Rfc5545Recurrence` into its own file?  | No, while `Default` exists (CRL-1)              | The two files would import each other, and `extends` then crashes depending on import order. |
| Keep the dialect prefix on props?             | No, except `rfcDateMode`                        | The class already names the dialect. `rfcDateMode` keeps its name while that is pending.     |
```

```review-callout
kind: decision
title: Operator-chosen (2026-11-28) — Recurrence is the base; Recurrence.Default is RFC 5545
`Recurrence` is the abstract base and `Rfc5545Recurrence.make({ lines })` reads
RFC 5545. The base adds `static get Default(): typeof Rfc5545Recurrence` and a
type alias `Recurrence.Default = Rfc5545Recurrence` in its type-only namespace,
so `Recurrence.Default.make({ lines })` and `r: Recurrence.Default` both work
(probe: `deno check` clean, `instanceof` true).
Rejected: `Recurrence.make` returning the RFC variant. Statics are inherited, so
dateutil's and Graph's own `make` fail TS2417 against it (probe), and a dialect
that forgot to override it would silently build RFC 5545.
Known wart: `Default` is inherited too, so `GoogleRecurrence.Default` is the RFC
class. It must be a getter, not a static field: `Rfc5545Recurrence` is declared
after `Recurrence`, so a field initializer would throw at module load. The
getter is safe only while both classes live in `core.ts` (r3, "The core holds
both classes").
Rejected earlier: `Recurrence` concrete for RFC 5545 with dialects on a second
base, which makes `r: Recurrence` silently exclude every other dialect.
```

```review-callout
kind: decision
title: Operator-decided (2026-11-28, open-questions) — CRL-1 to CRL-4
CRL-1, one core module: `Recurrence` and `Rfc5545Recurrence` share `core.ts`,
and a gate fails if `core.ts` imports a dialect. This keeps `Recurrence.Default`
safe. Rejected: dropping `Default` so the files can split, which would reverse
the earlier choice.
CRL-2, RFC's zone callback is `Rfc5545Recurrence.Props.timeZone` (today
`rfcTimeZone`). It drops the prefix like every other prop and shares a stem with
Google's region-returning `timeZoneFallback`. Rejected: `resolveTimeZone`
(r3's agent choice), because Graph's `resolveTimeZone` returns an IANA name,
not a region. Also rejected: keeping `rfcTimeZone`.
CRL-3, a clean break with no façade. The old one-rule `Recurrence` (public
constructor, `parse`, `generate`, `generateToDate`, `generateEvents`,
`generateGoogleEvents`, `timezone`, `fromGraph`, `dateutilSet`,
`fromICalendar`; `recurrence.ts:1360-1470`) is removed. Callers migrate
to the dialect-specific readers. The one-rule
concept survives only as the internal `RecurrenceRule`. Rejected: r2's
deprecated façade for one release, an agent choice that would have kept
`mod.ts` loading every dialect until its removal.
CRL-4, deferred: chrono's 53 TS value namespaces stay as they are. 35 stand
alone and 18 merge with a same-named class. Decide after phase 5, using the
eager-size gate's measured remainder.
```

```review-callout
kind: decision
title: Operator-confirmed (2026-11-29, open-questions) — CRL-5, the generator takes calendar objects, not calendar tags
Before: `RRuleLike.options.googleJulianCalendar` was a `"continuous" | "nominal"`
tag. `rrule.ts` and `instances.ts` imported Google's conversion functions and
filters to act on it.
After: the option is `calendar: RuleCalendar`. Its `layout` says which of the
two walks the generator does, and its methods do the conversion and
filtering. The reader that sets the option supplies the object, so the
generator loads no calendar code.
Why: the two walks differ in control flow, not only in which function they
call. The nominal daily walk steps a month at a time, and the continuous walk
refilters written days. So the core keeps both walks and drops only the
import.
Strongest alternative: one interface with no `layout`, and the generator
calling optional hooks. That makes the generator branch on which hooks exist,
which is the tag again under another name.
Tradeoff: `layout` still names two walks in the core, so a third calendar that
needs a third walk adds a layout.
`googleYearlyOrdinalRewind` stays a boolean for now. It needs no import, and
`recurrence.ts` reads it eleven times. Its name moves in a later slice.
State: implemented in slice 1 (Change-Id `I5c0e8a71d2f94b36`). `RRuleLike` is
exported from `mod.ts`, so the rename is a public type change. No caller in
the workspace sets either field; only Google's reader does.
Reverse: revert that one commit to restore the tag and the imports. No
persisted data carries either field.
```

```review-callout
kind: decision
title: Operator-confirmed (2026-11-29, open-questions) — CRL-6, dialect-named fields keep their names until phase 4
Before: phase 2 was to rename the shared flags to behaviour names
(`dateutilBoundedCalendar`, `rruleJsClock`, `googleExcludedByRule`, …).
After: phase 2 renamed only the four behaviours it injected. The other
dialect-prefixed rule options and the composition's `google*` and `rruleJs*`
members keep their names.
Why: most of them are not one behaviour. `rruleJsClock` switches rrule.js's
whole clock model, and `instances.ts` reads `rruleJs*` names 85 times. A
neutral name would hide which dialect a branch serves, and phase 4 needs that
to move the branch into the dialect that owns it. The fields are types, so
the names cost no bundle bytes.
Strongest alternative: rename them all now, so the core's option type stops
naming dialects. The tradeoff is a large edit through files another session
changes every few minutes, before phase 4 settles where each branch lives.
State: no renames applied. The operator chose to keep the names until phase 4,
which renames whatever stays shared once each dialect's branches have moved.
Reverse: rename at any time. Each is a mechanical, type-checked edit inside
chrono; the dialect readers in `series.ts` are what set these fields.
```

```review-callout
kind: decision
title: Operator-decided (2026-11-29, publication review) — CRL-7, hand-built rules lose the old dialect switches
Before: a caller could build an `RRule` by hand with `googleJulianCalendar`,
`googleYearlyDayWrap`, `rruleJsClock` or `dateutilNegativeInterval` and get
that dialect's behaviour.
After: the behaviour comes only with the object the dialect's reader sets
(`calendar`, `yearlyDayWrap`, `referenceCalendar`, `backwardClock`). The first
two fields are gone from the type. The other two still type-check, and
without their object a hand-built rule can return different dates or throw.
Why: the operator chose to migrate now rather than keep a compatibility
layer ("migrate now, we're the only user"). Only chrono's readers set these
fields; no other source does. `CHANGELOG.md` records each change with an
example, and a rule read through `Recurrence.fromICalendar` is unchanged.
Rejected: translating the old options in the `RRule` exported from `mod.ts`,
a compatibility layer that CRL-3 already declined.
```

```review-callout
kind: decision
title: Operator-confirmed (2026-11-29, open-questions) — CRL-8, each dialect is its own package entry
Before: the plan named one new entry, `@tento/chrono/recurrence`, and did not
say how a caller imports a dialect class.
After: each dialect gets a subpath entry next to the core. Phase 4a adds
`@tento/chrono/recurrence/graph` → `chrono/recurrence/graph.ts`, phase 4b
`@tento/chrono/recurrence/google` → `chrono/recurrence/google.ts`, phase 4c
`@tento/chrono/recurrence/rrule-js` → `chrono/recurrence/rrule-js.ts` and
phase 4d `@tento/chrono/recurrence/dateutil` →
`chrono/recurrence/dateutil.ts`.
Why: an import names exactly what a caller loads. A Graph caller bundles
204,744 eager bytes, a Google caller 189,100, an rrule.js caller 189,754 and
a dateutil caller 210,714, each with no other reader, and the module-graph
gate checks the entry file the caller imports.
Strongest alternative: export every dialect class from the core entry, with
`import()` inside each `make`. One import line, but every `make` becomes
async through a lazy load, and the core entry then names every dialect, the
dependency this plan inverts.
Implementation: phases 4a–4d. Reversal: drop the `deno.json` lines and re-export
from wherever the operator chooses. At the time of this decision, Chrono had
not published these entries.
```

## Phases

1. **Barrel fix and an eager-size gate, with no API change.** Done.
   - Change-Id `I693bf131d6ac3f9e` dropped the barrel import at `rrule.ts:11`. Top-level tables
     were measured instead of annotated: none is worth more than 3 KB (see
     "Why splitting does not help `mod.ts` yet").
   - `tests/test_bundle_eager_size.deno.test.ts` bundles with
     `--code-splitting` and counts only eager chunks.
     - The deep `NaiveDate` (66,864 bytes) and `RRule.parse` cases must not
       reach the series, the Windows zone table or the TZif data.
     - `NaiveDate` from `mod.ts` (288,540 bytes, budget 295,000) must keep
       the Windows zone table and the TZif data in lazy chunks, and must
       still bundle both.
     - Making either dynamic import static fails the `mod.ts` case. The
       previous single-file test passed both mutations.
   - The same file checks namespace shapes on a synthetic barrel under
     `deno bundle`. A type-only namespace merged with a class drops out, and
     so does `export * as`. A value namespace is kept, and the check fails if
     a bundler update changes that. esbuild 0.25.12 gave the same result when
     run directly; the test does not import it, to keep it out of the
     lockfile.
   - `bench/recurrence_read_bench.ts` times `RRule.parse`, then read, query,
     and read-and-query for each iCalendar profile, on a timed weekly and an
     all-day monthly rule. Read-and-query takes 36–225 µs on the benchmark host.
2. **Dialect behaviour reaches the shared generator by injection.** Done.
   - `rrule.ts`, `instances.ts` and `recurrence.ts` import no dialect module.
     Each dialect behaviour they used is now an object that the dialect's
     reader puts on the rule options:

     ```review-table
     | Behaviour                    | Was                                                     | Now                          | Supplied by                                              |
     | ---------------------------- | ------------------------------------------------------- | ---------------------------- | -------------------------------------------------------- |
     | written calendar (CRL-5)     | `googleJulianCalendar` tag; Google's conversions imported | `calendar: RuleCalendar`     | `GOOGLE_CONTINUOUS_CALENDAR`, `GOOGLE_NOMINAL_CALENDAR`  |
     | wrapped yearly periods       | `googleYearlyDayWrap` flag; Google's filter imported     | `yearlyDayWrap`              | `GOOGLE_YEARLY_DAY_WRAP`                                 |
     | rrule.js reference calendar  | the generator built `RruleJsCalendar` itself             | `referenceCalendar` factory  | `rruleJsReferenceCalendar`                               |
     | backward subdaily clock      | `instances.ts` imported dateutil's clock                 | `backwardClock`              | `DATEUTIL_BACKWARD_CLOCK`                                |
     ```

   - Code that is not shared left `recurrence.ts`. The old one-rule
     `Recurrence` moved to `one-rule-recurrence.ts`. The EXDATE and RDATE
     line-edit helpers, which default to Google, moved to
     `recurrence-line-edits.ts`. `mod.ts` exports the same names.
   - `google-calendar-utils.ts` was shared code under a Google name: every
     composition's day path runs through it. It is now `rule-days.ts`, and the
     gate checks it as a shared module.
   - Change-Ids `I5c0e8a71d2f94b36`, `I8d3f61b0c2a7e945`,
     `Ib47e2d9a6c13f805` and `I3e9a07c5d18b62f4`. At the last one's tree, the
     full suite with `tests.e2e` has no failures, both on the local stack
     (11,816 passed) and replayed onto the published base (11,750 passed).
   - A hand-built `RRule` that set the old dialect switches loses their
     behaviour (CRL-7); `CHANGELOG.md` records each case.
   - The gate, `tests/test_recurrence_dialect_imports.deno.test.ts`, lists
     each shared module's remaining dialect imports. It fails on a new
     import, and on an entry that is no longer used. It reads Deno's module
     graph (`deno info --json`), so quoting, comments and statement layout
     cannot hide an import.
     - Phase 2 left one entry, `vtimezone.ts` → `series.ts`: VTIMEZONE
       observances were read as RFC 5545 series. Phase 3 removed it.
   - Field names stay as they are (CRL-6). The unprefixed fields were
     classified by what they mean, and none needs to leave the core:

     ```review-table
     | Field                       | Set by                          | Meaning                                                     | Verdict                                  |
     | --------------------------- | ------------------------------- | ----------------------------------------------------------- | ---------------------------------------- |
     | `intersectWeekdaySelectors` | dateutil and rrule.js readers   | ordinary and ordinal BYDAY masks apply independently        | a behaviour; stays                       |
     | `ordinalWeekdayPeriod`      | Google reader                   | the period an ordinal weekday counts in, submonthly rules   | a behaviour; stays                       |
     | `implicitYearlyMonth`       | Google reader                   | the month a yearly month-day rule uses without BYMONTH      | a behaviour; stays                       |
     | `libraryWeekNumberStart`    | dateutil and rrule.js readers   | the anchor of calendar-year week masks                      | a behaviour under a dialect-family name  |
     | `rfcWeekYear`               | RFC reader                      | yearly BYWEEKNO periods advance by week-numbering year      | an RFC behaviour; stays                  |
     | `byeaster`                  | dateutil reader                 | BYEASTER, a dateutil extension rule part                    | a selector; stays, no RFC reader sets it |
     ```

     (`bynthday` is RFC ordinal BYDAY and stays in the core.)
3. **The core entry:** the `Recurrence` base with protected hooks, shared
   traversal and explicit dates, `ContentLines`, RFC 5545. Internal `Parts`.
   Done locally.
   - `deno.json` exports `./recurrence` → `chrono/recurrence/core.ts`. The
     module defines `Recurrence` and `Rfc5545Recurrence` together, so
     `Recurrence.Default` cannot see an uninitialized class in any import
     order. `ContentLines` is in `content-lines.ts`, re-exported by the core.
   - The RFC 5545 read moved out of the series dispatcher into
     `Rfc5545Recurrence.make`, line for line: zone lookup, the observance
     check, start binding, validation, the TZID table and its coverage check,
     the `rfcWeekYear` option. So did its query paths: the plain UTC fast
     path, the composed cursor with fold override, the written-forms date set
     and the merge cursor. The series' `rfc5545` profile now wraps an
     `Rfc5545Recurrence` and answers `occurrences` and `generator` through it;
     every other profile is untouched.
   - An `EXRULE` check in the RFC read loop could never run, because
     `validateRfc5545` already rejects the property; it was dropped, and a
     test pins the message callers actually see.
   - `vtimezone.ts` reads its observances through `Rfc5545Recurrence`, and
     the dialect-import gate's allowance is empty. A second gate test walks
     `core.ts`'s whole module graph and finds no dialect module.
   - Graph's symbol-keyed static is now the ordinary `readBoundGraph`
     (Change-Id `I0f4c2d63bf0d3b2c`). Measured alone it saved nothing on the
     `mod.ts` bundle, as the table above predicts.
   - Eager-size cases: the core read bundles to 169,243 bytes with no series,
     Windows zone table or TZif data. A side-effect-only import of the core
     bundles to exactly what its own imports keep for their value namespaces,
     with none of the core's code. `NaiveDate` from `mod.ts` grew from 291,860
     to 295,891 bytes, about 4 KB of the RFC reader's own zone lookup, start
     binding and fast path that the series still keeps for its other
     dialects; its budget is 300,000 until phase 5 tightens it.
   - `mod.ts` does not export the core's `Recurrence`: the name is the old
     one-rule `Recurrence` there until phase 5 removes it.
4. **One dialect at a time,** each owning its bound state, query entry points
   and capture test, with its fixture suite unchanged: Graph, then Google
   (with `GoogleEventGenerator`), then rrule.js, then dateutil (own cursor).
   - **4a, Graph: done locally.** `deno.json` exports `./recurrence/graph` →
     `chrono/recurrence/graph.ts` (CRL-8). `GraphRecurrence extends
     Recurrence` and owns what the series held for the `outlook` profile:
     the Samoa generator, the wall-time resolver, the all-day zone, the view
     duration, and `calendarView`, the old series `graphCalendarView` body.
     `GraphRecurrence.make(master, options)` captures its input through
     `captureGraphInput` (`graph-input.ts`, which only type-imports the
     reader) before its first await; the old `Recurrence.fromGraph` captures
     with the same function before it loads `graph.ts`.
   - The series keeps the `outlook` profile as a wrapper around a
     `GraphRecurrence`, the way phase 3 wrapped the RFC reader:
     `occurrences`, `generator` and `graphCalendarView` answer through it.
     It only type-imports `graph.ts`, and loads it with `import()` in
     `readGraph`, which tests still call.
   - Graph's wire-text path (starts whose values change in iCalendar text)
     moved from the series' read into `readGraphRule`, line for line: the
     regions map seeded with the range zone, the TZID written as a parameter
     and read back as a zone name, and a floating instant through the zone's
     RFC 5545 wall clock. The daily UTC fast path both readers use moved from
     `core.ts` into `plainDailyUtcRule` in `recurrence.ts`.
   - Tests, `test_recurrence_graph_entry`: the entry's signatures; a capture
     test on a cold and a warm zone cache that changes, after `make`, the
     fields read only after a zone load (range zone, resolver,
     `rangeStartOccurrence`) as well as those read before; prototype getters
     with a resolver that uses `this`; error results; the series' `outlook`
     profile against the reader; and the text path against the bound path.
     The gate walks `graph.ts`'s whole module graph and finds the core and
     Graph's own modules, and no other reader.
   - Mutation runs, each on an export of the tree:

     ```review-table
     | Broken                                         | Fails                                                              |
     | ---------------------------------------------- | ------------------------------------------------------------------ |
     | `make` reads the caller's objects               | the capture test (an earlier version that changed only fields read before the first await passed) |
     | the resolver is not bound                       | the getters test and the api-contract "prototype getters" test     |
     | `graph.ts` imports the series                   | the Graph eager-size case and the module-graph walk                |
     | an explicit-offset start's local time taken in UTC | the text-path test                                              |
     | a floating start's instant ignores its zone     | the text-path test, through `parts` only (below)                   |
     | the `DTSTART` line written without its TZID, or a date written as a date-time | nothing: equivalent (below)                 |
     ```

     Before the text-path test, no test reached that path at all: breaking it
     passed the whole suite. Three of its mutations are equivalent for every
     query. The reader binds the start apart from the `DTSTART` line, and
     zoned reads generate from that bound local time and zone. A floating
     start's instant shows only in the bound start, which the test pins
     through `parts`. The line itself is parsed and then unused: the Outlook
     read does not check `UNTIL` against its value type. The series before
     this phase built its start and its line the same way.
   - Eager size: `GraphRecurrence` from its entry bundles to 213,247 bytes,
     with the Windows zone table and no series. `NaiveDate` from `mod.ts`
     fell from 295,891 to 184,980 bytes; its budget moves from 300,000 to
     190,000. The one-rule `Recurrence`'s `import("./graph.ts")` had kept the
     whole series in a chunk shared with `mod.ts`, because `graph.ts`
     imported the series. Now only the series' top-level constants stay
     eager.
   - Full suite with `tests.e2e`: 11,840 passed. One failed, the known
     "platform recurrence ranges span the full Date range" timeout at load
     32, which fails the same way on the parent.
   - **4b, Google: done locally.** `deno.json` exports `./recurrence/google`
     → `chrono/recurrence/google.ts`. `GoogleRecurrence extends Recurrence`
     and owns what the series held for the `google` profile: the start's
     fraction check and normalization, Google's zone names and fallback, its
     date parameters and rule limits, the Julian calendar, ranking and
     month-13 bounds on each rule, the composed cursor with its alternate
     date kind, wrapped yearly rules and EXRULE in trial order, the search
     for a start after 2099, and the UTC fast path that knows Google's
     cutoff. `calendarInstances` is the old `googleCalendarInstances` body
     and `timedCursor` the old `googleTimedGenerator`.
   - Every moved function was diffed against the series' original: the rule
     reader and the rule profiling differ only by the removed `profile`
     branches, and the instances query only by its name and the namespace
     type for its query. One check differs on purpose. The UTC fast path's
     selector list no longer names rrule.js's options, which a Google rule
     never sets.
   - The series keeps the `google` profile as a wrapper, as it does for
     `rfc5545` and `outlook`. It copies the source lines, the start and the
     end before it loads `google.ts` with `import()`, and its
     `googleCalendarInstances` and `googleTimedGenerator` answer through the
     reader. The series' read and query paths lost every Google branch:
     `series.ts` went from 3,160 to 2,461 lines. `GoogleEventGenerator` stays
     in `recurrence.ts`, the shared generator that Graph and the series'
     library profiles also build on.
   - Tests, `test_recurrence_google_entry`: the entry's signatures and error
     results; a capture test on a cold and a warm zone cache that changes the
     zone fallback (read only after the start's zone load), the start and the
     mode after `make`; a capture test for the series, which changes the
     source, start, end and mode after `fromICalendar`; and the series'
     `google` profile against the reader for occurrences, a budgeted cursor,
     an instances window with a cancelled slot, and the timed cursor. The
     gate walks `google.ts`'s whole module graph and finds the core and
     Google's own modules, and no other reader.
   - Mutation runs, each on an export of the tree:

     ```review-table
     | Broken                                                     | Fails                                                  |
     | ---------------------------------------------------------- | ------------------------------------------------------ |
     | `make` reads the caller's zone fallback                     | the reader's capture test                              |
     | the series reads the source, start, end or mode after `import()` | the series' capture test, each of the four        |
     | `timedCursor` never reports the master slot excluded        | "Google timed master exclusion checks timezone spelling even when cached" |
     | the instances query's fast path ignores the query's first day | "Google UTC daily queries preserve master identity and read the current civil date" |
     | `google.ts` imports the series                              | the module-graph walk; the Google eager-size case, no (below) |
     | the instances query never takes the fast path               | nothing: equivalent, it is an optimization             |
     ```

     The eager-size case measures bytes. A bare `import "./series.ts"` keeps
     nothing of the series once it is bundled, so that case passes and the
     module-graph walk is what catches the import. The series' eager-size
     marker had been Google's last-recurrence constant, which moved with the
     reader; it is now a message in the series' `googleCalendarInstances`.
   - Eager size: `GoogleRecurrence` from its entry bundles to 197,799 bytes,
     budget 205,000. `NaiveDate` from `mod.ts` grew from 185,160 to 187,171
     bytes, under its 190,000 budget: the modules the lazy Google chunk shares
     with eager code, such as Google's zone names that the line-edit helpers
     import, now sit in chunks of their own. The Google reader stays lazy from
     `mod.ts`, and the gate checks that.
   - One error can change order. The series checked a submitted start's
     fraction before it unfolded the source; it now unfolds first, as its
     `rfc5545` profile does. Only source that is not text fails to unfold, so
     a read with both errors reports the unfolding one.
   - Full suite with `tests.e2e`: 11,852 passed, none failed.
   - **4c, rrule.js: done locally.** `deno.json` exports
     `./recurrence/rrule-js` → `chrono/recurrence/rrule-js.ts`.
     `RruleJsRecurrence extends Recurrence` and owns what the series held for
     the `rrule-js` profile. That covers how `rrulestr` reads text: the start
     found in the original text, standalone rules, the `compatible` start,
     rule and EXRULE dedup by set identity, Invalid Date and an unknown
     TZID. It also covers the host zone applied to every rezone, the UTC
     fast path, the cursor with its duplicate-preserving standalone walk and
     its EXRULE window, and the four queries. `all`, `between`, `before` and
     `after` are the old `rruleJsAll` … `rruleJsAfter` bodies.
     `RruleJsRecurrence.make({ source, dtstart, hostTimeZone, unfold,
     compatible, forceSet })` applies the `unfold` default itself: omitted,
     it is false once `compatible` or `forceSet` is given, as `rrulestr`
     does.
   - The query bodies, the fast path, the composition and twelve helpers
     were diffed against the series' originals. They differ only by names,
     the removed `profile` check, and the reader holding each rule's parsed
     lines in place of a one-rule `Recurrence`. The read, the cursor and the
     rule profiling are the series' versions with every branch for another
     profile removed.
   - The series keeps the `rrule-js` profile as a wrapper. It copies the
     source before it loads `rrule-js.ts` with `import()`, and its
     `rruleJs*` queries answer through the reader. Its read, generator and
     library helpers now serve dateutil alone: `series.ts` went from 2,461 to
     1,472 lines. The remaining `profile === "dateutil"` checks are
     specialized in 4d.
   - The reader has its own copy of the content-line reader, and the one in
     `ical-attributes.ts` now reads dateutil text only. Shared, it cost
     `mod.ts` eager bytes. The lazy rrule.js chunk calls it, and the module
     it lives in is also imported by eager code, so the bundler kept the
     whole function in the eager chunk for the lazy chunk's use. Before this
     phase only the series called it, and in a `mod.ts` bundle nothing
     reachable called the series, so it was dropped. With the shared reader,
     `NaiveDate` from `mod.ts` grew 1,178 bytes. With two specialized copies
     it shrank 207.
   - Tests, `test_recurrence_rrule_js_entry`: the entry's signatures and
     error results. A capture test for the reader and one for the series
     change the source, start, host zone, `unfold`, `compatible` and
     `forceSet` after the read starts. The source folds a rule across two
     lines, so setting any of the three options alone makes the read split
     the rule and fail. The series' `rrule-js` profile is checked against
     the reader for occurrences, a budgeted cursor and the four queries, an
     Invalid Date window included. The tests also check an indented bare
     rule after a date line, and that `rruleJs*` queries still throw on
     another profile's series. The gate walks `rrule-js.ts`'s whole module
     graph and finds the core and the rrule.js calendar, and no other
     reader.
   - Mutation runs, each on an export of the tree:

     ```review-table
     | Broken                                                       | Fails                                                     |
     | ------------------------------------------------------------ | --------------------------------------------------------- |
     | the series hands the reader its caller's source, start or any of four options after `import()` | the series' capture test, each of the six |
     | `make` suspends before it reads its props                     | the reader's capture test                                 |
     | `make` reads `compatible` from its props after the rule reads | the reader's capture test                                 |
     | the queries skip the profile check                            | "rrule.js queries on another profile's series still throw" |
     | `rrule-js.ts` imports the series                              | the module-graph walk                                     |
     | the standalone walk drops duplicate positions                 | 9 rrule.js fixture tests                                  |
     | EXRULEs read without their window                             | 10 rrule.js EXRULE fixture tests                          |
     | an indented bare rule after a date line continues the date    | the bare-rule test, added for it (below)                  |
     | the fast path is never taken                                  | nothing: equivalent, it is an optimization                |
     ```

     The bare-rule mutation passed the whole suite, 11,860 tests, until the
     test was added: no test read that fold branch. On HEAD the series reads
     both cases the same way the reader does. dateutil's copy of the branch
     has no test either.
   - Eager size: `RruleJsRecurrence` from its entry bundles to 198,361
     bytes, budget 205,000. Every other case is 135 bytes smaller. The
     shared module's two fold patterns were built with `new RegExp(…)` at
     module level, which the bundler keeps in every bundle that imports the
     module. They are regex literals now, which it drops when unused. Graph
     is now 213,283, Google 197,664, the core 169,321 and `NaiveDate` from
     `mod.ts` 186,964. The rrule.js reader stays lazy from `mod.ts`, and the
     gate checks that.
   - One error can change order. On another profile's series, an
     `rruleJs*` query read its bound's `mse` before it checked the profile.
     It now checks the profile first, so a call with a missing bound reports
     the profile instead of a `TypeError`.
   - Full suite with `tests.e2e`: 11,861 passed, none failed.
   - **4d, dateutil: done locally.** `deno.json` exports
     `./recurrence/dateutil` → `chrono/recurrence/dateutil.ts`.
     `DateutilRecurrence extends Recurrence` and owns what the series held
     for the `dateutil` profile. That covers the read: the TZID scan, the
     `tzids` overrides, supplied and bundled TZif, POSIX and host-local zones,
     the implicit and `compatible` starts, and the record `str(rrule)` needs.
     It also covers the UTC daily fast path, its own cursor over dateutil's
     set traversal, and the eight queries `contains`, `before`, `after`,
     `between`, `xafter`, `at`, `slice` and `count`. `ruleString()` is the
     old `dateutilToString` and `replace()` the old `dateutilReplace`.
     `dateutilSet(options)` is a module-level export whose `rrule` and
     `exrule` take a `DateutilRecurrence`. `DateutilRecurrence.make({ source,
     dtstart, host, weekStart, parserYear, unfold, compatible, cache, tzids,
     tzif })` takes the series' `dateutil*` options without their prefix.
   - The 31 moved functions, 924 lines in the series, were diffed against
     their originals. Each differs only by names, the removed `profile`
     parameter and its branches, and the reader holding each rule's parsed
     lines in place of a one-rule `Recurrence`. Ignoring indentation, the
     read differs in 197 lines and the rule resolver in 45, all of those
     three kinds.
   - The series keeps the `dateutil` profile as a wrapper. Its `dateutil*`
     queries, `dateutilToString`, `dateutilReplace` and `dateutilSet` answer
     through the reader, and on another profile they throw the messages they
     threw before. `series.ts` went from 1,472 to 394 lines and now holds no
     dialect's read or query code.
   - The capture moved into the reader. `make` copies the source, the start
     and the `tzids` record before its first suspension, keeping only the
     TZIDs the source writes, as the series did. `host`, a `tzids` function
     and `tzif` are kept as given, as before. The read scans the source for
     TZIDs again, and looks up `tzids` entries, after it loads dateutil's date
     reader.

     ```review-callout
     kind: decision
     title: Moot (2026-11-29), phase 5 removed the series — CRL-9, the series imported the dateutil reader statically
     Before: the series loaded every dialect reader with `import()`.
     After: it imports `dateutil.ts` statically. Graph, Google and rrule.js stay lazy.
     Why: the series' `dateutilSet` is synchronous and builds on `dateutil-set.ts`, which the reader also uses. With the reader lazy, the bundler kept whole every module the eager code shares with the lazy reader chunk, the mechanism 4c met with the content-line reader. dateutil's set traversal, clock, POSIX zones, sort and TZif reader became eager, and `NaiveDate` from `mod.ts` grew from 186,964 to 216,493 bytes, measured before `instances.ts` returned to public master's version. Imported statically, the unused reader drops out of a `mod.ts` bundle, which measured 186,964 again and is 179,020 on the current parent.
     Strongest alternative: keep `import()` and make the series' `dateutilSet` load the reader first. That makes a synchronous public call async, and phase 5 removes it with the series.
     Implementation: phase 4d. Reversal: restore the `import()` in the series' read, at about the 29,529 bytes above until phase 5.
     ```

   - Tests, `test_recurrence_dateutil_entry`: the entry's signatures and
     error results. A capture test for the reader changes the rule line, the
     EXDATE's zone, the start, a `tzids` entry, the `tzids` record, `unfold`
     and `compatible` after `make`. A second reader test checks that `make`
     reads every prop before it returns its promise and none after, which
     covers the props whose change these occurrences would not show. A
     capture test for the series changes the same inputs after
     `fromICalendar`. The series' `dateutil` profile is checked against the
     reader for occurrences, a budgeted cursor and the eight queries. It runs
     over a set with two rules, an EXRULE, an RDATE and an EXDATE, a UTC daily
     rule on the fast path, a floating start and a DATE start, with the cache
     and `forceSet` on and off. It also checks `ruleString`, three
     replacements and a two-rule set. The tests check an indented bare rule
     after a date line, the branch 4c found untested, and that the `dateutil*`
     calls still throw on another profile's series. The gate walks
     `dateutil.ts`'s whole module graph and finds the core, dateutil's set
     traversal and its bundled TZif data, and no other reader.
   - Mutation runs, each on an export of the tree:

     ```review-table
     | Broken                                                  | Fails                                                  |
     | ------------------------------------------------------- | ------------------------------------------------------ |
     | the series suspends before it calls `make`               | the series' capture test                               |
     | `make` suspends before it copies its props               | both capture tests and the prop-read test              |
     | `make` keeps the caller's source, start or `tzids` record | the reader's capture test, each of the three           |
     | `compatible` no longer unfolds when `unfold` is false     | "DateutilRecurrence.make reports dateutil's errors as results" |
     | the queries, or the set, skip the profile check           | "dateutil queries on another profile's series still throw", each |
     | `dateutil.ts` imports the series                          | the module-graph walk                                  |
     | an indented bare rule after a date line continues the date | the bare-rule test                                    |
     | the fast path is never taken                              | nothing: equivalent, it is an optimization             |
     ```

     The reader's capture test first passed with the source copy or the
     `tzids` copy dropped. Earlier tests in its file had loaded the date
     reader, so the read no longer suspended before it used them, and the
     test changed no TZID. It now runs first in the file and also changes
     the EXDATE's zone.
   - Eager size: `DateutilRecurrence` from its entry bundles to 210,714
     bytes, budget 215,000, with its date reader and bundled TZif data
     lazy. Every other case equals the parent's, and the `mod.ts` case now
     also keeps the dateutil reader out of its eager chunks. On the parent,
     after `instances.ts` returned to public master's version, the core is
     160,851, Graph 204,744, Google 189,100, rrule.js 189,754 and `NaiveDate`
     from `mod.ts` 179,020.
   - Two errors can change. On another profile's series a dateutil query
     now checks the profile before it reads its bound. The reader's errors
     keep the series' method names, such as "dateutilToString requires a
     standalone dateutil rule"; phase 5 renames them when it removes the
     series.
   - Full suite with `tests.e2e`: 11,811 passed, none failed.
5. **The clean break (CRL-3):** in one coordinated change, rewrite the three
   downstream call sites onto the dialect classes. Then remove
   `fromICalendar`, `RecurrenceSeries`, `ICalendarRecurrenceOptions`, the
   `profile` string and the old one-rule `Recurrence` from `mod.ts`, and update
   the public article.
   - Google's `generateGoogleEvents` caller needs phase 4's `GoogleRecurrence`,
     so this phase follows the last dialect.
   - Those call sites live in a separate, private repository. Their edit is
     coordinated with its owner and lands under its own commit-project.
   - With no façade, `mod.ts` stops importing dialect modules when this phase
     lands. The eager-size gate then tightens its `mod.ts` budget.

   Chrono's API changes in phase 5:

   ```review-table
   | Before                                                  | After                                                                  |
   | ------------------------------------------------------- | ---------------------------------------------------------------------- |
   | `Recurrence.fromICalendar(lines, { profile })`            | `Rfc5545Recurrence.make({ lines })` and each reader's `make`, from its entry |
   | `Recurrence.fromGraph(master)`                            | `GraphRecurrence.make(master)`                                         |
   | `series.generator()`, `googleTimedGenerator()`            | `cursor()` on every reader, `timedCursor()` on Google's                |
   | `dateutil*`, `rruleJs*`, `googleCalendarInstances`, `graphCalendarView` | the reader's own `contains`, `between`, `calendarInstances`, `calendarView` and the rest |
   | prefixed options (`dateutilCache`, `rruleJsForceSet`, …)  | the reader's own prop names (`cache`, `forceSet`, …)                   |
   | one-rule `Recurrence.parse()` + `generateGoogleEvents()`  | `ICalendar.Raw.parse()` + `new GoogleEventGenerator(raw, …)`           |
   | `series.ts`, `one-rule-recurrence.ts`                     | removed; the one-rule concept is the internal `RecurrenceRule`         |
   ```

   - `mod.ts` exports no reader and no dialect type, eager or lazy. The
     dateutil types moved to `@tento/chrono/recurrence/dateutil` and the
     Graph and Google types to their entries. A new gate test walks
     `mod.ts`'s whole module graph: it reaches the core's RFC reader and,
     of the dialect modules, only `google-timezones.ts` and
     `recurrence-line-edits.ts`. Adding a `GoogleRecurrence` export to
     `mod.ts` fails it.
   - The tests read through the readers. A test helper splits text into
     content lines and hands the caller's props to the reader as the
     prototype of its input, so the helper reads no prop itself. A first
     version spread the props, which ran their getters before the reader
     did: the prop-read test failed, and capture tests would have passed
     without the reader. Fixture runners that spread prefixed options into
     `make` lost them without a type error (17 fixture cases failed) and now
     map each option by name.
   - The readers' error messages drop the series' names, for example
     "ruleString requires a standalone dateutil rule". `CHANGELOG.md` lists
     each rename with a migration table.
   - Eager size, on this tree and on the 4d parent:

     ```review-table
     | Case                                  | 4d parent | Phase 5 | Budget  |
     | ------------------------------------- | --------- | ------- | ------- |
     | `NaiveDate` from `mod.ts`             | 179,020   | 144,923 | 150,000 |
     | `Rfc5545Recurrence` from its entry    | 160,851   | 160,936 | 165,000 |
     | `GraphRecurrence`                     | 204,744   | 204,782 | 210,000 |
     | `GoogleRecurrence`                    | 189,100   | 189,169 | 195,000 |
     | `RruleJsRecurrence`                   | 189,754   | 189,785 | 195,000 |
     | `DateutilRecurrence`                  | 210,714   | 210,747 | 215,000 |
     ```

     The reader budgets tighten to about 5 KB above their sizes. The
     readers grow by 31 to 85 bytes, from `cursor()` on the base class and
     the renamed messages. The gate's Graph and dateutil markers were weak:
     each name it searched for also appears elsewhere, the dateutil one in
     the IANA link table and the Graph one in `graph.ts` itself. They now
     search for a zone-table pair and a TZif block, and
     the `mod.ts` case also asserts that no lazy chunk holds a reader.
   - Full suite with `tests.e2e`: 11,805 tests. 11,804 pass; the one
     failure, the load-sensitive "full Date range" timing test, passes run
     alone, and fails alone on the 4d parent under the same load. The
     series' own tests went with it. Two tests that concurrent rrule.js and
     RFC expansion fixes added above 4d were moved to the readers as well.

     ```review-callout
     kind: decision
     title: CRL-10, Google expansion without the one-rule `Recurrence`
     Before: `Recurrence.parse(lines)`, then `generateGoogleEvents(start, zone, limit)` on the one-rule `Recurrence`.
     Interim, phase 5: `ICalendar.Raw.parse(lines)`, then `new GoogleEventGenerator(raw, start, zone ?? await raw.timezone(), RecurrenceComposition.GOOGLE, limit)`. Its output is unchanged.
     `GoogleEventGenerator.fromLines(lines, start, { timezone, composition, generationLimit })` (operator-requested, same review) does the parse, the zone lookup and the construction, and returns the parse error.
     ```

     ```review-callout
     kind: decision
     title: Operator-confirmed (2026-11-29, open-questions) — CRL-11 to CRL-13, three API shapes the removal needed
     CRL-11: `GoogleEventGenerator` and `exclusionsOf` take an `ICalendar.Raw`, which the one-rule `Recurrence` only wrapped. `ICalendar.Raw.timezone()` takes over that class's zone lookup. Alternative: export `RecurrenceRule` and keep passing it. Reversal: change the parameter type back.
     CRL-12: `cursor()` is public on the `Recurrence` base class, so every reader reads successive windows of one expansion, where only the series had `generator()`. Alternative: a cursor per reader class. Reversal: move it to the subclasses.
     CRL-13: `mod.ts` drops every dialect export, types included. Type re-exports would cost nothing at run time, but each dialect's names would then live in two places. Alternative: keep `export type` re-exports in `mod.ts`. Reversal: add them back.
     ```
6. **Then, CRL-4:** measure what the TS value namespaces still cost and decide
   whether to convert the standalone ones. Phase 1's first number for that
   decision: the namespaces are 48,531 of the deep `NaiveDate` graph's 66,483
   bytes, which the recurrence work does not touch.

   Measured on the phase 5 tree. The count is 61 namespaces, 48 of them
   value namespaces: 32 standalone and 16 merged with a same-named class or
   function. The plan's 53/35/18 came from the tree before phase 1 and
   counted type-only namespaces differently. Each measurement rebuilds the
   eager-size gate's cases on a copy with some namespaces stubbed out or
   converted:

   ```review-table
   | Case (eager bytes)         | As is   | No namespaces | No standalone ones | All 32 re-exported | All 32, direct imports | 9 `mod.ts`-only, direct |
   | -------------------------- | ------- | ------------- | ------------------ | ------------------ | ---------------------- | ----------------------- |
   | deep `NaiveDate`           | 66,864  | 18,051        | 31,580             | 66,568             | 61,509                 | 66,864                  |
   | `RRule.parse`              | 84,286  | 34,608        | 49,407             | 84,027             | 78,923                 | 84,286                  |
   | `Rfc5545Recurrence`        | 160,936 | 79,475        | 106,935            | 160,770            | 154,170                | 160,936                 |
   | `GraphRecurrence`          | 204,782 | 123,253       | 150,757            | 204,592            | 197,640                | 204,782                 |
   | `GoogleRecurrence`         | 189,169 | 107,695       | 135,211            | 189,027            | 182,337                | 189,169                 |
   | `RruleJsRecurrence`        | 189,785 | 109,170       | 136,652            | 189,655            | 182,781                | 189,785                 |
   | `DateutilRecurrence`       | 210,747 | 129,334       | 156,839            | 210,587            | 203,808                | 210,747                 |
   | `NaiveDate` from `mod.ts`  | 144,923 | 33,925        | 81,736             | 113,767            | 108,425                | 131,398                 |
   ```

   The "no" columns stub the namespaces out: they show what the
   namespaces' code weighs, not what a conversion saves. A conversion moves
   each namespace's body into its own module and exports it as
   `export * as X`, so a caller's `X.f()` is unchanged. "Re-exported" stops
   there. "Direct imports" also points chrono's own importers at
   `import * as X` from the new module.

   - **The mechanism.** A synthetic check: esbuild drops an unused TS
     namespace and an unused `export * as` alike. Once one member is used
     through a re-export, it keeps every member of either. Only a direct
     `import * as X` at the use site lets it drop members. So re-exporting
     alone saves the readers 130 to 190 bytes, and direct imports are what
     save more.
   - **With direct imports, the readers save 6.8 to 7.1 KB**, 3.3 to 4.4% of
     their 154 to 211 KB. That tree fails 90 tests with "Cannot access
     '_YearMonthDay' before initialization": `YearMonthDay` sits in an
     import cycle that the module form exposes. Of the reader gain, 815 to
     881 bytes come from `YearMonthDay`, `YearMonthDayFilter` and
     `RRuleInstances`; the rest is spread over smaller namespaces.
   - **`mod.ts` importers save up to 36.5 KB**, 25% of that case, most of
     it from namespaces they never call. Nine of them (the seven
     secondary-calendar converters, `SemanticTime` and `RelativeTime`) save
     13,525 bytes when converted alone, on that case only. 11,800 tests
     pass on that tree; the one failure reads `examples/`, which the
     measurement copy left out.

   ```review-callout
   kind: decision
   title: Operator-confirmed (2026-11-29, open-questions) — CRL-4, the namespaces stay
   Before: chrono's value namespaces are TS namespaces.
   After: unchanged. This project converts none, and no project for `mod.ts`'s size is opened.
   Why: the readers this project layers would save 3 to 4%, and only after an import cycle among chrono's date units is broken. That is a restructuring of the units, not of recurrence. The larger gain, 25% of `NaiveDate` from `mod.ts`, belongs to work on `mod.ts`'s own size, where it can be reviewed as a layout change of its own.
   Strongest alternative: convert the nine namespaces only `mod.ts` reaches, for 13,525 bytes (9%) on `NaiveDate` from `mod.ts`, with its tests passing. It moves nine namespace bodies into new modules of a public package and changes no reader.
   Implementation: measurement only; nothing is converted. Reversal: convert the nine and tighten the `mod.ts` budget to match. The measurement converted them mechanically, so most of the cost is review. The rest needs the `YearMonthDay` cycle broken first.
   ```

### Publication follow-ups

Phases 1 and 2 went out after three agent review rounds; the third was
ready. Its wording note on `googleYearlyDayWrap` (32-bit day-ordinal wrapping
for large yearly intervals) is fixed in `CHANGELOG.md`, `rrule.ts` and
`rule-calendar.ts`. Two notes cannot be fixed:

- Two published messages carry measurement notes that cannot be amended:
  the prior-tree gate run needs `rule-calendar.ts` exported with the test,
  and the backward-clock change applies to subdaily rules only.

### Load order inside a cycle

After phase 1, a code-split app bundle read `DateTime.utc` as `undefined`.
`datetime.ts` and `timezone.ts` import each other, and `static utc = Utc`
copied `Utc` while the class was defined. The cycle is older than this
project; the split entries changed which of the two a shared chunk evaluates
first. Native ESM throws a TDZ error for the same read, so the gate imports
every module under `chrono/` as the first module of a fresh worker
(`test_module_entry_order`). It found two more such reads: `Duration.Time` and
`NaiveDate.Partial`. The four aliases (`DateTime.utc`, `DateTime.local`, `Duration.Time` and
`NaiveDate.Partial`) are set by
`linkCycleAlias`, which both modules of each cycle call right after defining
their own side. The owner's call reserves the key in place; whichever call
runs second stores the value. The alias is always a plain data property, as
before, and holds its value as soon as both modules have evaluated, so a
module that imports the cycle can read, redefine or freeze it at its top
level. The aliases keep their types and key positions (`test_cycle_aliases`).

Published to tento-chrono master at `32a2272` (2026-11-29), on its own and
ahead of phases 3 to 6, which ship with their callers. It took four agent
review rounds; the operator authorized the fourth. Round three found that
an accessor which settles on a later microtask can be frozen before it
settles, leaving `undefined`. The published version links each alias from
both of its modules instead, so it never uses an accessor. Round four was
ready with two notes, both since fixed: the static-importer
test built its URLs by interpolating the temp path, which a `#` breaks, and
the entry-order gate catches only reads that throw (an exported `var` reads
`undefined` silently), not every such read as its comment and the
published message say. The full suite passed apart from the
`platform recurrence ranges` timing check, which exceeds its 10-second
budget on the published base as well when the host is loaded.

The operator reviewed the design on 2026-11-29 (LO-1) and kept the
two-sided link over restructuring the units so that no cycle reads the
other side at load time. Restructuring is the strongest alternative: it
needs no helper, but it is a larger change to the units, which already
carry the `YearMonthDay` cycle. Revisit it if more aliases across cycles
appear. Reversing is internal: `linkCycleAlias` is not exported, so a
restructure can delete it without changing any caller.

### The master slot after 2099

After 2099 Google emits only the earliest surviving start. In 7 of the
31 captured series with a master after 2099, that start omits the master
slot. The timed cursor's `startDateExcluded` now reports the master excluded
once generation passes its day without emitting
it (`test_google_late_master_slot`, over all 31).

## Findings carried as tests

r3 comes from a correctness review of r2's API sketch against the code. Each
finding becomes a test requirement for the phase that implements it. Where an
existing test already pins today's behaviour, r3 checked that it actually
catches a mistake: it ran the suite on an export of the tree before phase 1 with that one
behaviour broken. Where the suite passed anyway, r3 added the missing test.

```review-table
| #  | Finding in r2                                                              | Requirement                                                                 | Test                                                                                                                   | Evidence it can fail                                                        |
| -- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1  | `Default` plus split modules crashes depending on import order             | both classes in `core.ts`; `core.ts` imports no dialect                       | phase 3, `test_recurrence_core_entry`: a fresh process per first import (`core.ts`, `mod.ts`, series, one-rule, Graph, VTIMEZONE) reads `Recurrence.Default`; the gate walks `core.ts`'s whole module graph | the two-file probe throws ReferenceError when the base is imported first    |
| 2  | Graph `make` named a nonexistent `timeZone` and dropped the three real options | `make(master, GraphRecurrence.Options)`; resolver captured bound          | existing, routed through `make` in phase 4: `outlook-historical`, `outlook-range-start-occurrence`, `graph-calendar-view.all-day*`, api-contract "prototype getters" | dropping the bind fails the "prototype getters" test; dropping `allDayTimeZone` or `rangeStartOccurrence` fails at least 4 cases each |
| 3  | rrule.js `tzid` was really the host process's zone                         | `hostTimeZone`                                                              | existing `rrule-js-*` host-zone fixtures                                                                                | ignoring the option fails 4+ cases                                          |
| 4  | dateutil `make` lacked `host`, `weekStart`, `parserYear`, `cache`, and wrongly took `forceSet` | props as in the sketch; `forceSet` per query                   | existing dateutil suites, routed through `make` in phase 4                                                              | not broken on purpose in r3                                                 |
| 5  | defaults that depend on other options were not stated                      | "Defaults that depend on other props"                                       | dateutil compatible-mode fixture; two new rrule.js whitespace cases; Google fractional fixtures                        | dateutil: the named case fails. rrule.js: **all 11,807 passed** on the owner's development stack before r3's cases; with them, both new cases fail. Google: 18 fail |
| 6  | RFC 5545 props were unspecified                                            | `Rfc5545Recurrence.Props`                                                   | existing api-contract `rfcDateMode` and `rfcTimeZone` tests                                                             | not broken on purpose in r3                                                 |
| 7  | query sync/async and errors were unstated; `CursorQuery` undeclared        | stated in the sketch; `Cursor` internal                                     | phase 3, `test_recurrence_core_entry`: the sketch's signatures `deno check` against the implementation, with `@ts-expect-error` on the ones it rules out | type-level                                                                  |
| 8  | the core options type still names dialects through unprefixed fields       | phase 2 classifies fields by what they mean                                 | none: phase 2 classified the fields by hand                                                                                     | not gated: a new reader setting one passes                                                  |
| 9  | the `mod.ts` façade must import every dialect                              | moot: CRL-3 drops the façade                                                | phase 5: the `mod.ts` module-graph walk; the eager-size `mod.ts` case at 150,000 with no reader in any chunk            | a `GoogleRecurrence` export added to `mod.ts` fails the walk                |
```

The rrule.js cases are what r3 adds to the suite. They read
`RRULE:FREQ=DAILY;CO` / ` UNT=3` with `rruleJsCompatible: false` and with
`rruleJsForceSet: true`, and expect `Unknown RRULE property 'CO'`. That is the
error rrule.js 2.8.1 throws for the same text and options. Run with `TZ=UTC`,
rrule.js gives three 09:00 occurrences only when `unfold: true` is passed.

## Scope boundary

- **TypeScript chrono, plus its downstream callers.** The Rust crate is out of
  scope. The only change outside chrono is phase 5's migration of the three
  downstream callers (CRL-3), coordinated with that repository's owner.
- **No behaviour changes.** A fixture whose output changes is a defect in this
  work.
- **The public article.** `https://tento.lona.so/#tento-chrono-recurrence`
  documents `Recurrence.fromICalendar(lines, { profile })`; it changes in
  phase 5 as a separate site change, as does the article's benchmark page.
- **Publication.** The pending public export ships the current API;
  this plan does not block it.
- **Peer work.** Each phase rebases onto concurrent recurrence fixes in this checkout.

```review-callout
kind: risk
title: What is not measured, and what would falsify this
- Eager sizes after phases 2–5 are predictions. Measured so far: today's
  sizes and chunk split, and phase 1's stripped-input variants. Those variants
  edit esbuild's input with regular expressions and remove code a real tree
  needs, so they bound the effect but do not reproduce it.
- Only esbuild-based bundlers were measured. Rollup and Vite assign chunks
  differently, and the claim that a lazy import from the core does not make
  its target's dependencies lazy has not been checked there.
- That phase 2 can name every shared flag by behaviour without leaving a
  dialect's algorithm in the shared generator is unproven. Google's cutoff and
  `includesRdate` traversal, and rrule.js's reference-order walk, are the
  likeliest to stay dialect-shaped; if they do, they move into their dialect
  wholesale rather than being parameterized.
- The source-snapshot rule is checked against the two folded fixtures named
  above, not against every dateutil and rrule.js fixture.
- Google's start is read before `make`'s first await whether or not it is
  copied, so its capture test cannot fail on that copy. The rrule.js reader
  reads every input before its first suspension and copies none, so its test
  fails only when a read moves later. dateutil's test catches a dropped copy
  only while it is the first test in its file to load the date reader.
- Findings 4 and 6 rest on existing suites that r3 did not break on purpose,
  and the import-order test for finding 1 cannot run before `core.ts` exists.
  The mutation runs used five suites first. Only the rrule.js and Google cases
  were rerun against the whole `tests` directory.
- The plan would have been wrong if phase 1 alone brought RFC-only eager size
  near the filter floor. Measured: phase 1 cannot move the `mod.ts` number at
  all without the API change. It is still wrong if a dialect cannot be
  expressed without the core knowing it exists.
```
