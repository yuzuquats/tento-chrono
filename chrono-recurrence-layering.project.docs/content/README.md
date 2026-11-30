# Recurrence readers depend on the core, and the core depends on none of them

Status: design draft r3, with the operator's CRL-1 to CRL-4 answers (2026-11-28), CRL-5 and CRL-6 confirmed and CRL-7 decided (2026-11-29). r2 passed reviews by Fable and gpt-6.2-astra. r3
then fixes nine correctness findings from checking the API sketch against the
code before phase 1; they are listed under "Findings carried as tests". Phases 1
and 2 are in. Phase 1 dropped the barrel import, and the eager-size gate now
measures with code splitting, covers `mod.ts` and has a read-and-query
benchmark beside it. Its measurement moved one item to phase 3 (see "Why
splitting does not help `mod.ts` yet"). Phase 2 left the shared generator
with no dialect imports, and a gate holds it there (CRL-5, CRL-6). The new API
is not implemented. r3 adds two rrule.js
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
  protected abstract createCursor(query: Recurrence.Query): Recurrence.Cursor;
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
| Where does the new API live?                  | A new `@tento/chrono/recurrence` entry          | The old one-rule `Recurrence` is removed in phase 5, with its Lona callers migrated (CRL-3). |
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
`fromICalendar`; `recurrence.ts:1360-1470`) is removed, and its three callers
move to the dialect classes in the same change. They are in the downstream
Lona application: its event items (`fromICalendar`, `parse`,
`generateGoogleEvents`), its home occurrences and one test (`parse`). The one-rule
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
     - One entry is left: `vtimezone.ts` → `series.ts`. VTIMEZONE
       observances are read as RFC 5545 series, and the only RFC reader lives
       in the series dispatcher until phase 3 builds `Rfc5545Recurrence`.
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
   - `vtimezone.ts` reads its observances through `Rfc5545Recurrence`, and
     the dialect-import gate's allowance becomes empty.
   - No class in `core.ts` or a dialect module has a member keyed by a
     computed value. `series.ts:1664`'s symbol-keyed static becomes a plain
     module function or an ordinary member. The gate gains a side-effect-only
     import of each new entry, which must bundle to its namespaces alone.
4. **One dialect at a time,** each owning its bound state, query entry points
   and capture test, with its fixture suite unchanged: Graph (closest already:
   `readBoundGraphSeries`), then Google (with `GoogleEventGenerator`), then
   rrule.js, then dateutil (own cursor).
5. **The clean break (CRL-3):** in one coordinated change, rewrite the three
   downstream Lona call sites onto the dialect classes. Then remove
   `fromICalendar`, `RecurrenceSeries`, `ICalendarRecurrenceOptions`, the
   `profile` string and the old one-rule `Recurrence` from `mod.ts`, and update
   the public article.
   - Google's `generateGoogleEvents` caller needs phase 4's `GoogleRecurrence`,
     so this phase follows the last dialect.
   - Those call sites live in a separate, private repository. Their edit is
     coordinated with its owner and lands under its own commit-project.
   - With no façade, `mod.ts` stops importing dialect modules when this phase
     lands. The eager-size gate then tightens its `mod.ts` budget.
6. **Then, CRL-4:** measure what the TS value namespaces still cost and decide
   whether to convert the standalone ones. Phase 1's first number for that
   decision: the namespaces are 48,531 of the deep `NaiveDate` graph's 66,483
   bytes, which the recurrence work does not touch.

### Load order inside a cycle

After phase 1, a code-split app bundle read `DateTime.utc` as `undefined`.
`datetime.ts` and `timezone.ts` import each other, and `static utc = Utc`
copied `Utc` while the class was defined. The cycle is older than this
project; the split entries changed which of the two a shared chunk evaluates
first. Native ESM throws a TDZ error for the same read, so the gate imports
every module under `chrono/` as the first module of a fresh worker
(`test_module_entry_order`). It found two more such reads: `Duration.Time` and
`NaiveDate.Partial`. All four aliases (`DateTime.local` too) are now set by
`linkCycleAlias`, which both modules of each cycle call right after defining
their own side. The owner's call reserves the key in place; whichever call
runs second stores the value. The alias is always a plain data property, as
before, and holds its value as soon as both modules have evaluated, so a
module that imports the cycle can read, redefine or freeze it at its top
level. The aliases keep their types and key positions (`test_cycle_aliases`).

## Findings carried as tests

r3 comes from a correctness review of r2's API sketch against the code. Each
finding becomes a test requirement for the phase that implements it. Where an
existing test already pins today's behaviour, r3 checked that it actually
catches a mistake: it ran the suite on an export of the tree before phase 1 with that one
behaviour broken. Where the suite passed anyway, r3 added the missing test.

```review-table
| #  | Finding in r2                                                              | Requirement                                                                 | Test                                                                                                                   | Evidence it can fail                                                        |
| -- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1  | `Default` plus split modules crashes depending on import order             | both classes in `core.ts`; `core.ts` imports no dialect                       | new in phase 3: a fresh process reads `Recurrence.Default` from `core.ts`, `mod.ts` and each dialect entry; a walk of `core.ts`'s static imports | the two-file probe throws ReferenceError when the base is imported first    |
| 2  | Graph `make` named a nonexistent `timeZone` and dropped the three real options | `make(master, GraphRecurrence.Options)`; resolver captured bound          | existing, routed through `make` in phase 4: `outlook-historical`, `outlook-range-start-occurrence`, `graph-calendar-view.all-day*`, api-contract "prototype getters" | dropping the bind fails the "prototype getters" test; dropping `allDayTimeZone` or `rangeStartOccurrence` fails at least 4 cases each |
| 3  | rrule.js `tzid` was really the host process's zone                         | `hostTimeZone`                                                              | existing `rrule-js-*` host-zone fixtures                                                                                | ignoring the option fails 4+ cases                                          |
| 4  | dateutil `make` lacked `host`, `weekStart`, `parserYear`, `cache`, and wrongly took `forceSet` | props as in the sketch; `forceSet` per query                   | existing dateutil suites, routed through `make` in phase 4                                                              | not broken on purpose in r3                                                 |
| 5  | defaults that depend on other options were not stated                      | "Defaults that depend on other props"                                       | dateutil compatible-mode fixture; two new rrule.js whitespace cases; Google fractional fixtures                        | dateutil: the named case fails. rrule.js: **all 11,807 passed** on the owner's development stack before r3's cases; with them, both new cases fail. Google: 18 fail |
| 6  | RFC 5545 props were unspecified                                            | `Rfc5545Recurrence.Props`                                                   | existing api-contract `rfcDateMode` and `rfcTimeZone` tests                                                             | not broken on purpose in r3                                                 |
| 7  | query sync/async and errors were unstated; `CursorQuery` undeclared        | stated in the sketch; `Cursor` internal                                     | phase 3: the sketch's signatures `deno check` against the implementation                                                | type-level                                                                  |
| 8  | the core options type still names dialects through unprefixed fields       | phase 2 classifies fields by what they mean                                 | none: phase 2 classified the fields by hand                                                                                     | not gated: a new reader setting one passes                                                  |
| 9  | the `mod.ts` façade must import every dialect                              | moot: CRL-3 drops the façade                                                | eager-size gate's `mod.ts` budget tightens when phase 5 lands                                                          | to be written with phase 5                                                  |
```

The rrule.js cases are what r3 adds to the suite. They read
`RRULE:FREQ=DAILY;CO` / ` UNT=3` with `rruleJsCompatible: false` and with
`rruleJsForceSet: true`, and expect `Unknown RRULE property 'CO'`. That is the
error rrule.js 2.8.1 throws for the same text and options. Run with `TZ=UTC`,
rrule.js gives three 09:00 occurrences only when `unfold: true` is passed.

## Scope boundary

- **TypeScript chrono, plus three Lona call sites.** The Rust crate is out of
  scope. The only change outside chrono is phase 5's migration of the three
  downstream Lona callers (CRL-3), coordinated with that repository's owner.
- **No behaviour changes.** A fixture whose output changes is a defect in this
  work.
- **The public article.** `https://tento.lona.so/#tento-chrono-recurrence`
  documents `Recurrence.fromICalendar(lines, { profile })`; it changes in
  phase 5 as a separate site change.
- **Publication.** The pending public export ships the current API;
  this plan does not block it.
- **Peer work.** Peers commit recurrence fixes in this checkout (one has an
  uncommitted `instances.ts` edit now), so each phase rebases onto them.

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
- The capture-before-await tests do not exist yet for any dialect.
- Findings 4 and 6 rest on existing suites that r3 did not break on purpose,
  and the import-order test for finding 1 cannot run before `core.ts` exists.
  The mutation runs used five suites first. Only the rrule.js and Google cases
  were rerun against the whole `tests` directory.
- The plan would have been wrong if phase 1 alone brought RFC-only eager size
  near the filter floor. Measured: phase 1 cannot move the `mod.ts` number at
  all without the API change. It is still wrong if a dialect cannot be
  expressed without the core knowing it exists.
```
