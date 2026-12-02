# Chrono operation baseline

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

| Setting | Value |
| --- | --- |
| Source revision | `13662869c2f881bfcd79165c7e42848baf67b763` |
| Source tree | `731e71fa746bf3b8b8fa19921508ba9506360fa7` |
| Host | Linux 6.8.0-149 x86-64, Intel Core i7-12700K, logical CPU 8, TZ=UTC |
| Runtimes | Deno 2.9.8 / V8 15.0.245.2, Rust nightly-2026-06-24 in Cargo release mode |

The standalone measurements are historical. The exact tree above
is outside the history being published and cannot be replayed from
a public clone. More than 100 library-code commits followed the
corresponding checkpoint by `1227844`.

This baseline records 111 TypeScript workloads across 11 operation families
and 29 native Rust workloads. The peer pass adds 40 matched timing cases and
six recurrence heap readings at the same revision. Counts describe measured
scenarios. Some APIs appear more than once when cache state, DST or the
shape of the workload changes.

| Surface | TypeScript workloads |
| --- | ---: |
| Civil date | 16 |
| Wall clock and duration | 13 |
| Instant | 11 |
| Partial and semantic dates | 8 |
| Ranges and filters | 7 |
| Timezone and DST | 11 |
| Secondary calendars | 7 |
| Rule and wire formats | 6 |
| Profile factories | 5 |
| Recurrence expansion | 9 |
| Compatibility queries | 18 |

All timed workloads check an expected result before timing. The JSON and CSV
carry result fingerprints by stable workload ID. TypeScript captures use
Deno.bench in five independent processes with rotated workload registration.
Rust captures use 101 timed batches in each of five release processes.
Tables report the median of each statistic across the five runs. All values
are per complete call or batch described in the fixture column. For example,
the 256-input parse is the time for all 256 inputs. The machine-readable
records store nanoseconds, including the range of the five per-process means.

The warm suite includes branch-specific error returns, cached and rotating
RFC3339 inputs, single reads and cursors, fold and gap resolution, and
secondary calendars. Where a fixture says prepared, construction happens
before timing. The ISO-week row parses a fresh date to exercise uncached
week computation. Month clamping includes attaching the prepared clock
to the date before the addition.

## TypeScript operations

### Civil date

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `civil.construct` | `NaiveDate.fromYmd1` | 2024, 2, 29 | 34.65 ns | 37.02 ns | 62.21 ns |
| `civil.parse` | `NaiveDate.parse` | 2024-02-29 | 179.85 ns | 185.21 ns | 295.49 ns |
| `civil.parse-flexible` | `NaiveDate.parseFlexible` | 2024-2-9 | 131.29 ns | 133.69 ns | 235.97 ns |
| `civil.reject` | `NaiveDate.fromRfc3339` | 2023-02-29 | 4.262 µs | 4.311 µs | 4.680 µs |
| `civil.from-epoch-day` | `NaiveDate.fromDse` | Epoch day of 2024-02-29 | 68.32 ns | 69.04 ns | 92.31 ns |
| `civil.epoch-day` | `NaiveDate.dse` | Prepared 2024-02-29, warm | 14.87 ns | 15.01 ns | 25.36 ns |
| `civil.weekday` | `NaiveDate.dayOfWeek` | Prepared 2024-02-29 | 7.44 ns | 7.57 ns | 8.92 ns |
| `civil.iso-week` | `NaiveDate.isoWno` | 2020-12-31, week 53 | 608.30 ns | 606.96 ns | 1.241 µs |
| `civil.iso-week-start` | `Year.isoStartMon` | ISO year 2020 | 128.08 ns | 133.83 ns | 160.48 ns |
| `civil.month-delta` | `NaiveDate.differenceInMonths` | Jan 31 to Feb 29 | 6.52 ns | 6.84 ns | 7.77 ns |
| `civil.format` | `NaiveDate.rfc3339` | Prepared 2024-02-29 | 8.14 ns | 8.38 ns | 9.49 ns |
| `civil.add-days` | `NaiveDate.addDays` | 2024-02-29 + 1 day | 41.87 ns | 44.56 ns | 74.25 ns |
| `civil.add-weeks` | `NaiveDate.addWeeks` | 2024-02-29 + 2 weeks | 39.90 ns | 41.15 ns | 69.53 ns |
| `civil.step-month` | `NaiveDate.addMonths` | 2024-01-31 + 1 month, preserves anchor | 24.71 ns | 26.84 ns | 48.98 ns |
| `civil.subtract-month` | `NaiveDate.sub` | 2024-01-31 − 1 month | 43.19 ns | 45.56 ns | 81.49 ns |
| `civil.day-difference` | `NaiveDate.differenceInDays` | Jan 31 to Feb 29 | 23.19 ns | 23.75 ns | 47.72 ns |

### Wall clock and duration

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `clock.parse` | `NaiveTime.parse` | 09:37:42 | 155.05 ns | 160.34 ns | 195.77 ns |
| `clock.format` | `NaiveTime.toRfc3339` | 09:37:42.123 | 98.96 ns | 100.35 ns | 131.12 ns |
| `clock.round` | `NaiveTime.floor` | 09:37:42.123 to previous quarter hour | 54.06 ns | 53.36 ns | 82.69 ns |
| `clock.add` | `NaiveTime.add` | 09:37:42.123 + 30 minutes | 49.05 ns | 50.12 ns | 68.85 ns |
| `clock.datetime-parse` | `NaiveDateTime.parse` | 2024-02-29T09:37:42.123 | 446.03 ns | 454.91 ns | 677.01 ns |
| `clock.datetime-format` | `NaiveDateTime.ical` | Leap day wall time with Z | 229.07 ns | 239.12 ns | 280.26 ns |
| `clock.month-clamp` | `NaiveDateTime.add` | 2024-01-31 + 1 calendar month | 121.71 ns | 123.94 ns | 177.43 ns |
| `clock.leap-year-clamp` | `NaiveDateTime.add` | 2024-02-29 + 1 calendar year | 91.74 ns | 94.72 ns | 129.28 ns |
| `clock.roll-midnight` | `NaiveDateTime.add` | 2024-02-29 09:37 + 16 hours | 100.64 ns | 100.25 ns | 221.94 ns |
| `clock.duration-build` | `Duration.Time.from` | 1 hour, 30 minutes | 51.08 ns | 51.49 ns | 71.03 ns |
| `clock.duration-add` | `Duration.Time.add` | 90 minutes + 45 seconds | 50.81 ns | 51.71 ns | 87.12 ns |
| `clock.relative-past` | `RelativeTime.compact` | 3 hours elapsed | 20.86 ns | 19.85 ns | 36.90 ns |
| `clock.relative-future` | `RelativeTime.remaining` | 14 minutes 32 seconds left | 35.98 ns | 36.98 ns | 57.68 ns |

### Instant

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `instant.parse-64` | `DateTime.fromRfc3339` | 64 distinct UTC inputs per call | 3.442 µs | 3.779 µs | 6.776 µs |
| `instant.parse-256` | `DateTime.fromRfc3339` | 256 distinct UTC inputs per call | 152.168 µs | 60.997 µs | 145.227 µs |
| `instant.parse-offset` | `DateTime.fromRfc3339` | One cached +05:30 input | 189.54 ns | 190.91 ns | 478.11 ns |
| `instant.reject` | `DateTime.fromRfc3339` | Invalid UTC timestamp | 3.480 µs | 3.689 µs | 4.695 µs |
| `instant.from-epoch` | `DateTime.fromMse` | Prepared UTC epoch millisecond | 75.49 ns | 78.52 ns | 101.69 ns |
| `instant.format-offset` | `DateTime.rfc3339` | Prepared +05:30 instant | 258.45 ns | 266.69 ns | 344.05 ns |
| `instant.to-utc` | `DateTime.toUtc` | Prepared +05:30 instant | 74.59 ns | 75.56 ns | 99.78 ns |
| `instant.add` | `DateTime.add` | UTC instant + 30 minutes | 89.03 ns | 91.64 ns | 123.64 ns |
| `instant.round` | `DateTime.nearest` | Floor UTC instant to a second | 127.56 ns | 132.67 ns | 225.88 ns |
| `instant.difference` | `DateTime.durationSince` | Same instant in two offsets | 13.31 ns | 13.37 ns | 31.79 ns |
| `instant.js-date` | `DateTime.jsdate` | Prepared +05:30 instant | 44.52 ns | 45.66 ns | 71.83 ns |

### Partial and semantic dates

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `partial.parse` | `PartialDate.parse` | ym-2024-2 | 35.38 ns | 37.02 ns | 56.59 ns |
| `partial.parse-iso-week` | `PartialDate.parse` | yw-2020-53 | 31.42 ns | 33.87 ns | 57.69 ns |
| `partial.range` | `PartialDate.toRange` | Leap February | 24.08 ns | 24.59 ns | 43.57 ns |
| `partial.add` | `PartialDate.add` | February + 1 month | 32.85 ns | 34.97 ns | 58.92 ns |
| `partial.subdivide` | `PartialDate.generateSubPartials` | 29 days of February | 1.795 µs | 1.846 µs | 2.606 µs |
| `partial.semantic` | `SemanticTime.parse` | Canonical date-only key | 148.96 ns | 154.33 ns | 196.63 ns |
| `partial.semantic-instant` | `SemanticTime.fromDateTime` | Canonical UTC timestamp key | 126.80 ns | 129.58 ns | 156.16 ns |
| `partial.semantic-read` | `SemanticTime.dateKey` | Extract day from timestamp key | 4.271 µs | 4.391 µs | 4.891 µs |

### Ranges and filters

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `range.contains` | `NaiveDate.Range.contains` | Leap day in half-open Jan 31–Mar 1 | 32.18 ns | 32.81 ns | 52.31 ns |
| `range.days-fresh` | `NaiveDate.Range.iter` | 30 dates, new range per call | 2.182 µs | 2.241 µs | 3.449 µs |
| `range.days-cached` | `NaiveDate.Range.iter` | Same range, cached array | 8.30 ns | 8.54 ns | 23.46 ns |
| `range.instant-duration` | `DateTime.Range.duration` | UTC range spanning 1 hour | 14.34 ns | 14.72 ns | 32.87 ns |
| `range.every-day` | `NaiveDate.range` | 365 civil dates | 76.108 µs | 75.286 µs | 163.341 µs |
| `range.filter-weekdays` | `Filter.byWeekday + NaiveDate.range` | Mondays and Fridays in Jan 2026 | 1.689 µs | 1.617 µs | 2.450 µs |
| `range.filter-last-friday` | `Filter.bySetPos + NaiveDate.range` | Last Fridays across 2026 | 5.686 µs | 5.879 µs | 9.307 µs |

### Timezone and DST

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `timezone.offset` | `TimezoneRegion.tzAtMse` | Los Angeles July instant | 59.80 ns | 60.45 ns | 80.02 ns |
| `timezone.project` | `TimezoneRegion.toTz` | 16:00 UTC to 09:00 PDT | 128.05 ns | 131.52 ns | 156.06 ns |
| `timezone.project-fold` | `TimezoneRegion.toTz` | Both 01:30 occurrences at fall-back | 250.71 ns | 256.09 ns | 348.23 ns |
| `timezone.wall-fold` | `TimezoneRegion.toWallClock` | Civil 01:30 in fall-back fold | 126.81 ns | 128.50 ns | 157.07 ns |
| `timezone.rfc-fold` | `TimezoneRegion.toRfc5545WallClock` | RFC first 01:30 in fold | 277.48 ns | 284.03 ns | 590.84 ns |
| `timezone.rfc-gap` | `TimezoneRegion.toRfc5545WallClock` | Civil 02:30 in spring gap | 267.34 ns | 276.82 ns | 325.04 ns |
| `timezone.region-from-instant` | `DateTimeRegion.fromInstant` | First occurrence in fold | 126.31 ns | 131.83 ns | 167.60 ns |
| `timezone.fold-range` | `DateTimeRegion.Range.fromSingleTz` | 01:30 PDT to 01:30 PST | 284.42 ns | 298.06 ns | 341.87 ns |
| `timezone.day-fragments` | `DateRegion.dateFragments` | Fall-back Sun Nov 1 | 680.79 ns | 691.04 ns | 1.654 µs |
| `timezone.get` | `TimezoneRegion.get` | Loaded Los Angeles fixture | 188.76 ns | 196.15 ns | 501.20 ns |
| `timezone.parse-name` | `Tzname.parseOpt` | America/Los_Angeles | 8.34 ns | 8.68 ns | 9.71 ns |

### Secondary calendars

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `calendar.chinese` | `LunarConverter.toLunarDate` | Chinese New Year 2024 | 90.01 ns | 91.62 ns | 131.30 ns |
| `calendar.hebrew` | `HebrewConverter.toHebrewDate` | Passover 2024 | 204.92 ns | 210.16 ns | 248.23 ns |
| `calendar.islamic` | `IslamicConverter.toHijriDate` | Tabular Islamic New Year 1446 | 57.00 ns | 59.31 ns | 73.43 ns |
| `calendar.persian` | `PersianConverter.toJalaliDate` | Nowruz 2024 | 47.10 ns | 47.12 ns | 70.44 ns |
| `calendar.ethiopian` | `EthiopianConverter.toEthiopianDate` | Enkutatash 2024 | 38.15 ns | 37.97 ns | 54.35 ns |
| `calendar.indian` | `IndianConverter.toSakaDate` | Indian national calendar New Year 2024 | 50.45 ns | 51.68 ns | 70.14 ns |
| `calendar.thai` | `ThaiConverter.buddhistYear` | Gregorian year 2024 | 5.74 ns | 5.86 ns | 6.72 ns |

### Rule and wire formats

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `wire.rrule` | `RRule.parse` | Daily COUNT=365 | 738.53 ns | 734.68 ns | 1.605 µs |
| `wire.rrule-format` | `RRule.toString` | Prepared daily COUNT=365 | 224.99 ns | 231.67 ns | 274.87 ns |
| `wire.iso-date` | `IsoDate.parse` | Basic UTC iCalendar timestamp | 347.33 ns | 349.59 ns | 725.14 ns |
| `wire.exdate` | `ExDate.parse` | Two UTC exceptions | 1.678 µs | 1.801 µs | 2.711 µs |
| `wire.ical-raw` | `ICalendar.Raw.parse` | DTSTART, RRULE, EXDATE, RDATE | 7.519 µs | 6.404 µs | 12.431 µs |
| `wire.ical-format` | `ICalendar.Raw.toString` | Prepared four-property component | 1.817 µs | 1.784 µs | 3.294 µs |

### Profile factories

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `profile.read-rfc5545` | `Recurrence.fromICalendar` | rfc5545, UTC daily COUNT=3, warm imports | 14.554 µs | 9.442 µs | 19.634 µs |
| `profile.read-google` | `Recurrence.fromICalendar` | google, UTC daily COUNT=3, warm imports | 7.595 µs | 6.958 µs | 13.057 µs |
| `profile.read-dateutil` | `Recurrence.fromICalendar` | dateutil, UTC daily COUNT=3, warm imports | 28.203 µs | 20.614 µs | 49.210 µs |
| `profile.read-rrule-js` | `Recurrence.fromICalendar` | rrule-js, UTC daily COUNT=3, warm imports | 12.182 µs | 9.526 µs | 17.905 µs |
| `profile.read-graph` | `Recurrence.fromGraph` | UTC numbered daily master, warm imports | 21.520 µs | 15.666 µs | 27.798 µs |

### Recurrence expansion

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `expand.all-day` | `RecurrenceSeries.occurrences` | 365 all-day slots, exception and duplicate RDATE | 429.213 µs | 356.149 µs | 3.481 ms |
| `expand.utc-365` | `RecurrenceSeries.occurrences` | 365 UTC daily occurrences | 278.974 µs | 280.888 µs | 635.632 µs |
| `expand.la-7` | `RecurrenceSeries.occurrences` | First 7 Los Angeles daily occurrences | 24.175 µs | 11.022 µs | 22.969 µs |
| `expand.la-365` | `RecurrenceSeries.occurrences` | 365 Los Angeles daily occurrences over both DST transitions | 676.879 µs | 394.119 µs | 10.719 ms |
| `expand.cursor-12` | `RecurrenceSeries.generator.generateUpToDate` | 365 Los Angeles results across 12 incremental reads | 622.273 µs | 388.553 µs | 9.880 ms |
| `expand.cursor-365` | `RecurrenceSeries.generator.generateUpToDate` | 365 Los Angeles results across 365 incremental reads | 881.262 µs | 631.904 µs | 7.534 ms |
| `expand.last-weekday` | `RecurrenceSeries.occurrences` | 120 last weekdays of the month | 147.671 µs | 138.836 µs | 534.047 µs |
| `expand.utc-5000` | `RecurrenceSeries.occurrences` | 5,000 UTC secondly results | 4.494 ms | 5.081 ms | 11.877 ms |
| `expand.raw-hourly` | `RRuleInstances.expand` | 48 wall-clock hourly results | 22.756 µs | 21.642 µs | 35.920 µs |

### Compatibility queries

| Workload ID | API | Fixture | Mean | p75 | p99 |
| --- | --- | --- | ---: | ---: | ---: |
| `query.rrule-all` | `RecurrenceSeries.rruleJsAll` | 365 UTC results | 293.331 µs | 268.875 µs | 1.229 ms |
| `query.rrule-between` | `RecurrenceSeries.rruleJsBetween` | Inclusive Mar 1–8 | 50.630 µs | 49.181 µs | 81.569 µs |
| `query.rrule-before` | `RecurrenceSeries.rruleJsBefore` | Predecessor to Mar 1 | 45.142 µs | 42.114 µs | 75.662 µs |
| `query.rrule-after` | `RecurrenceSeries.rruleJsAfter` | Successor to Mar 1 | 42.381 µs | 42.648 µs | 68.157 µs |
| `query.dateutil-at` | `RecurrenceSeries.dateutilAt` | Index 179, cache disabled | 143.395 µs | 132.019 µs | 882.292 µs |
| `query.dateutil-at-cached` | `RecurrenceSeries.dateutilAt` | Index 179, warmed member cache | 2.697 µs | 2.722 µs | 4.472 µs |
| `query.dateutil-slice` | `RecurrenceSeries.dateutilSlice` | Indices 59, 61, 63, 65 | 55.965 µs | 47.486 µs | 79.853 µs |
| `query.dateutil-count` | `RecurrenceSeries.dateutilCount` | Count 365 UTC results without cache | 245.105 µs | 246.701 µs | 560.324 µs |
| `query.dateutil-contains` | `RecurrenceSeries.dateutilContains` | Mar 1 at 09:00 UTC | 54.187 µs | 45.162 µs | 72.718 µs |
| `query.dateutil-before` | `RecurrenceSeries.dateutilBefore` | Predecessor to Mar 1 | 59.903 µs | 44.884 µs | 78.928 µs |
| `query.dateutil-after` | `RecurrenceSeries.dateutilAfter` | Successor to Mar 1 | 57.994 µs | 50.124 µs | 79.029 µs |
| `query.dateutil-between` | `RecurrenceSeries.dateutilBetween` | Inclusive Mar 1–8 | 60.359 µs | 52.754 µs | 85.792 µs |
| `query.dateutil-xafter` | `RecurrenceSeries.dateutilXAfter` | Next 7 after Mar 1 | 65.786 µs | 51.155 µs | 87.991 µs |
| `query.dateutil-replace` | `RecurrenceSeries.dateutilReplace` | Replace count with 3 | 11.205 µs | 8.967 µs | 14.169 µs |
| `query.dateutil-set-build` | `Recurrence.dateutilSet + rrule + exdate` | Daily member minus one UTC exception | 629.38 ns | 633.22 ns | 1.582 µs |
| `query.dateutil-set-traverse` | `DateutilRecurrenceSet iterator` | 364 UTC results | 323.052 µs | 316.247 µs | 787.779 µs |
| `query.google-instances` | `RecurrenceSeries.googleCalendarInstances` | One-hour LA events overlapping the first January week | 28.728 µs | 14.202 µs | 31.017 µs |
| `query.graph-view` | `RecurrenceSeries.graphCalendarView` | First January week of UTC master | 11.179 µs | 10.353 µs | 16.380 µs |

## Native Rust operations

Batch sizes are the number of complete repetitions within a timed sample.
Each range walk counts as one repetition.

| Workload ID | API | Fixture | Batch | Mean | p50 | p95 | p99 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| `native.parse-date` | `naivedate` | 2024-02-29 | 4,096 | 65.50 ns | 65.55 ns | 67.77 ns | 69.23 ns |
| `native.reject-date` | `naivedate` | 2023-02-29 | 4,096 | 116.06 ns | 115.96 ns | 125.68 ns | 126.76 ns |
| `native.epoch-day` | `NaiveDateExt::days_since_epoch` | 2024-02-29 | 4,096 | 1.68 ns | 1.67 ns | 1.67 ns | 1.69 ns |
| `native.midnight` | `utc_datetime` | 2024-02-29 | 4,096 | 0.42 ns | 0.42 ns | 0.42 ns | 0.47 ns |
| `native.parse-instant` | `datetime` | 2024-02-29T16:30:00+05:30 | 4,096 | 29.53 ns | 29.42 ns | 30.15 ns | 30.53 ns |
| `native.parse-month` | `YearMonth::parse` | 2024-02 | 4,096 | 11.10 ns | 11.08 ns | 11.65 ns | 11.91 ns |
| `native.month-format` | `YearMonth::to_string` | 2024-02 | 4,096 | 55.47 ns | 55.44 ns | 58.49 ns | 58.83 ns |
| `native.month-next` | `YearMonth::checked_succ` | 2024-01 | 4,096 | 5.64 ns | 5.67 ns | 5.72 ns | 5.95 ns |
| `native.month-prev` | `YearMonth::checked_pred` | 2024-02 | 4,096 | 5.64 ns | 5.56 ns | 5.72 ns | 6.10 ns |
| `native.month-range` | `YearMonth::dates` | Leap February | 4,096 | 6.06 ns | 6.01 ns | 6.39 ns | 6.39 ns |
| `native.month-walk` | `YearMonth::months` | Walk 120 monthly anchors from Jan 2024 | 128 | 1.356 µs | 1.362 µs | 1.412 µs | 1.421 µs |
| `native.day-add` | `YearMonthDay::add` | 2024-02-29 + 1 day | 4,096 | 10.03 ns | 10.00 ns | 10.29 ns | 10.51 ns |
| `native.month-add` | `YearMonthDay::add` | 2024-01-31 + 1 month, preserves anchor | 4,096 | 6.64 ns | 6.67 ns | 6.86 ns | 7.16 ns |
| `native.month-add-negative` | `YearMonthDay::add_months` | 2024-01-31 minus 13 months | 4,096 | 6.41 ns | 6.40 ns | 6.40 ns | 6.66 ns |
| `native.civil-convert` | `YearMonthDay::to_nd` | 2024-02-29 | 4,096 | 2.51 ns | 2.51 ns | 2.52 ns | 2.52 ns |
| `native.partial-parse-day` | `PartialDate::parse` | ymd-2024-2-29 | 4,096 | 19.64 ns | 19.61 ns | 20.39 ns | 21.07 ns |
| `native.partial-parse-week` | `PartialDate::parse` | yw-2020-53 | 4,096 | 14.70 ns | 14.82 ns | 15.09 ns | 15.57 ns |
| `native.partial-from-fields` | `PartialDate::from_ymdw` | Year 2024, month 2, day 29 | 4,096 | 36.06 ns | 35.64 ns | 36.95 ns | 37.07 ns |
| `native.partial-format` | `PartialDate::to_string` | 2020 ISO week 53 | 4,096 | 58.60 ns | 58.89 ns | 60.40 ns | 61.02 ns |
| `native.partial-start` | `PartialDate::start` | 2020 ISO week 53 | 4,096 | 3.68 ns | 3.68 ns | 3.79 ns | 4.15 ns |
| `native.partial-end` | `PartialDate::end` | Leap February | 4,096 | 3.90 ns | 3.90 ns | 3.90 ns | 4.50 ns |
| `native.semantic-parse` | `semantic_time` | Leap February range | 4,096 | 27.67 ns | 27.77 ns | 29.39 ns | 29.78 ns |
| `native.semantic-bounds` | `SemanticTime::start + end` | Prepared February range | 4,096 | 8.93 ns | 8.89 ns | 9.42 ns | 9.49 ns |
| `native.day-walk` | `NaiveDateRangeExt::days_between_iter` | 366 dates in 2024 | 128 | 847.06 ns | 841.72 ns | 877.20 ns | 886.96 ns |
| `native.week-walk` | `PartialDate::iter_weeks` | 53 ISO week pairs spanning 2026 | 128 | 832.03 ns | 833.72 ns | 850.56 ns | 857.62 ns |
| `native.month-pairs` | `PartialDate::iter_months` | 12 month pairs spanning 2026 | 128 | 127.58 ns | 126.59 ns | 129.48 ns | 134.98 ns |
| `native.year-walk` | `PartialDate::iter_years` | 5 year pairs spanning 2022–2026 | 128 | 49.15 ns | 49.04 ns | 49.14 ns | 49.80 ns |
| `native.round` | `round_date` | May 20 up to quarter boundary | 4,096 | 16.93 ns | 16.55 ns | 17.50 ns | 18.20 ns |
| `native.range-round` | `DateTimeRange::pad_and_round_range` | May 10–20, pad 1 month and round out | 4,096 | 34.15 ns | 33.67 ns | 35.54 ns | 35.98 ns |

## Matched library comparisons

These rows use a separate harness at the same revision. Each competitor
returns the same ordered millisecond or string output. Matching outputs
is part of the run, and rrule.js result caching is off. The peer harness
normalizes recurrence outputs within timing. The operation matrix above
times the original Chrono result type.

The separate Los Angeles 09:00 parity check records the March 8, 2026
difference. Expected is 16:00 UTC and rrule.js gives 17:00 UTC under
`TZ=UTC`. The timed Los Angeles rule uses 13:00, with all instants matching.

Peer versions are rrule.js 2.8.1, ical.js 2.2.1, date-fns 4.1.0 with
@date-fns/tz 1.4.1, Luxon 3.7.2, Day.js 1.11.19, and Deno's Date,
Intl, and Temporal. The frozen lockfile and setup are documented in
[JavaScript library comparisons](PEERS.md).

### Recurrence

Mean milliseconds per expansion.

| Workload | Chrono | rrule.js | ical.js |
| --- | ---: | ---: | ---: |
| daily UTC × 365 | 0.380 | 0.988 | 2.480 |
| daily LA 13:00 × 365 | 0.683 | 43.864 | — |
| last weekday × 120 | 0.160 | 0.771 | 70.943 |
| secondly UTC × 5,000 | 5.489 | 16.099 | 25.032 |

### Date and time

Mean nanoseconds per input. The batch size is in each workload name.

| Workload | Chrono | Date / Intl | Temporal | date-fns | Luxon | Day.js |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Parse RFC3339 · 64 repeated | 72.9 | 191.2 | 750.2 | 1,811.3 | 3,027.1 | 1,140.9 |
| Parse RFC3339 · 256 rotating | 1,242.0 | 170.9 | 975.2 | 3,127.0 | 3,228.3 | 1,307.1 |
| Format UTC · 256 prepared | 152.7 | 433.1 | 1,148.1 | — | 237.4 | 517.7 |
| Add one month · 256 month ends | 193.9 | 335.4 | 1,420.3 | 458.8 | 3,158.8 | 4,801.4 |
| LA UTC offset · 256 instants | 69.2 | 2,444.8 | 1,634.6 | 1,854.7 | 5,205.2 | 51,932.0 |

### Recurrence heap

Allocation is estimated from V8 GC traces. Peak growth is relative
to the initial post-GC heap in the 24-expansion probe. Both are MiB.

| Workload | Engine | Allocation per expansion | Peak heap growth |
| --- | --- | ---: | ---: |
| last weekday × 120 | Chrono | 0.35 | 8.04 |
| last weekday × 120 | rrule.js | 1.92 | 8.09 |
| last weekday × 120 | ical.js | 66.65 | 8.29 |
| secondly UTC × 5,000 | Chrono | 6.58 | 33.24 |
| secondly UTC × 5,000 | rrule.js | 75.78 | 44.84 |
| secondly UTC × 5,000 | ical.js | 10.09 | 20.29 |

## Measurement record

[operations-results.json](operations-results.json) preserves the original
harness digests. The recorded SHA-256 values for `operations_bench.ts`
and `peer_bench.py` differ from the digests of the committed files.
The record includes checked-output fingerprints, units, and
measurement summaries for comparing workloads with the same contract.

## Coverage boundaries

The tables cover representative public paths. Simple aliases and getters,
every calendar boundary permutation, embedded VTIMEZONE and TZif loading,
legacy rule editing helpers, and binding calls have no rows in this run.
Browser wall time and live provider latency are outside these library
probes. [Absolute baseline](BASELINE.md) retains startup, RSS, bundle
and first-read measurements from the earlier `2bcedd7` checkpoint. The
[filter permutations](RESULTS.md#pass-over-all-date-filters) retain the
dedicated filter workloads.

## Peer fixture coverage

The initial peer checks used the same 140 operation IDs as the standalone timing
baseline. The TypeScript runner checks the input metadata and output
fingerprint against the recorded workload before running the pinned
JavaScript peers. The Rust runner checks the native workload inventory
and compares normalized dates, instants, and ranges with three locked
crates. Some peers need adapters for partial dates, bounded iteration,
and output formatting.

| Peer | Workloads considered | Equal output | Different output | No comparable adapter in this check |
| --- | ---: | ---: | ---: | ---: |
| Date / Intl | 111 | 68 | 0 | 43 |
| Temporal | 111 | 72 | 0 | 39 |
| date-fns | 111 | 66 | 0 | 45 |
| Luxon | 111 | 73 | 0 | 38 |
| Day.js | 111 | 64 | 0 | 47 |
| rrule.js | 111 | 18 | 4 | 89 |
| ical.js | 111 | 58 | 6 | 47 |
| Rust chrono | 29 | 28 | 0 | 1 |
| Jiff | 29 | 28 | 0 | 1 |
| time | 29 | 28 | 0 | 1 |

All 864 workload and peer combinations have a recorded outcome. The
runners executed 513 pairs across 121 workloads. The remaining 351
pairings have an explanation in the reports, including API scope,
precision, and fixture requirements. Of the 19 workloads without an
executable peer in this matrix, most exercise calendar-provider or
Python dateutil compatibility. The native month-anchor fixture preserves
February 31, which the three peer date types cannot represent.

- With `TZ=UTC`, rrule.js 2.8.1 put the Los Angeles March 8, 2026
  09:00 daily occurrence at 17:00 UTC. The fixture expects 16:00 UTC.
  The all-day fixture also produced a different range because rrule.js
  did not use the supplied date-only DTSTART. Its output there can vary
  with the run date. Two wire-format checks differed in EXDATE/RDATE
  property order.
- With the 2026 Los Angeles VTIMEZONE supplied, ical.js 2.2.1 projected
  the earlier `01:30` fold occurrence as `00:30` and measured two hours
  between the two projected endpoints of a one-hour range. Its fold and
  gap wall-time resolutions also differed from the RFC 5545 fixtures.
  The all-day series returned a duplicate December 30 occurrence.

These are output checks. The benchmark table still uses the independently
recorded timing and heap results. Equal output on one fixture establishes
parity for that fixture.

From the repository root, run the following. Set `COVERAGE_BUILD_DIR`
to a workspace scratch content directory before running the Rust command.

```sh
TZ=UTC deno run --lock=bench/peer.lock --frozen \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_coverage.ts > typescript-peer-coverage.json

python3 bench/peer_coverage_native.py --build-dir "$COVERAGE_BUILD_DIR" \
  --output native-peer-coverage.json
```

## Matched operation profile

The expanded timing matrix uses the same operation IDs at `bb13ad8`
with five independent processes pinned per partition on the Linux x86-64 benchmark host.
The original standalone timings at `1366286` remain a separate baseline.
Each populated peer timing shares a fixture and an equal checked result
with its fresh tento-chrono timing.
The profile has 433 JavaScript peer timings across 98 operation
workloads, 87 Rust peer timings across 29, and 13 Python dateutil
timings. All 153 rows have a measured peer, including the separate
batch and heap rows.

- JavaScript measures the API or adapter through its observed result,
  including result formatting when the fixture calls for it. The runner
  checks operation metadata and output fingerprints against the baseline.
  It calibrates the iterations in each block, warms the cell, then keeps
  15 timed blocks per process. Table means are medians of process means.
  The recurrence adapters prepare rules outside expansion timing and
  create fresh iterators with rrule result caching disabled. The prepared
  all-day fixture uses an rrule.js set built from the original date fields.
  The ical.js adapter deduplicates while collecting its output. The
  separate direct-input audit retains the raw parser and expansion results.
  Graph ingestion translates the numbered daily fixture. Google-profile
  ingestion uses the shared UTC daily COUNT=3 input, with parsing and
  expansion timed for each engine. It covers that fixture only.
  Google and Graph overlap queries compose bounded recurrence expansion
  and overlap filtering. The cached
  date-range row uses a library cache when available. It omits peers
  whose substitute would return an already-formatted application cache.
- The month-anchor timing adapters keep the input day as a separate field.
  Peers shift a valid month start or year-month value. Each adapter returns
  the shifted year and month with the original day 31, matching Chrono’s
  fixture result without constructing an invalid peer Date. The direct
  API audit still records unavailable invalid-date representations.
- Rust measures the complete fixture query through JSON output. It
  includes fixture preparation on both sides. The runner verifies
  parity before timing and measures 101 batches per process. Day addition
  and negative month addition start from the same numeric fields for
  every library. The time adapter composes a calendar-month shift from
  its civil-date fields and constructor.
- Python dateutil 2.8.2 covers the dateutil profile factory and all 12
  dateutil queries. The same normalized observations are checked in both
  runtimes before timing. The uncached count creates fresh Python rule
  objects outside the timer because dateutil otherwise memoizes length
  even when recurrence caching is disabled. The cached-index case warms
  both caches. The two runtimes run on the same logical CPU.
- The original nine batch-timing workloads and four heap rows were
  remeasured using the locked batch and recurrence heap harness at the
  same revision. date-fns uses an explicit UTC millisecond formatting
  pattern. ical.js uses the supplied Los Angeles VTIMEZONE for the daily
  13:00 batch. The heap probes cover two recurrence workloads.

The original exact replay at `bb13ad8` is archival. That revision is
outside the public history. For a fresh run, start in a clean checkout
at the public revision to measure. Set `RUN_DIR` to a new path under an
approved scratch directory, and choose available logical CPUs. The
Python runner needs python-dateutil 2.8.2. The Rust runner uses
`nightly-2026-06-24`.

```sh
revision=$(git rev-parse --verify HEAD)
python3 bench/peer_profile.py --partition datetime --revision "$revision" --cpu 8 \
  --output "$RUN_DIR/datetime"
python3 bench/peer_profile.py --partition recurrence --revision "$revision" --cpu 10 \
  --output "$RUN_DIR/recurrence"
python3 bench/peer_coverage_native.py --timing --revision "$revision" --rounds 5 --cpu 12 \
  --build-dir "$RUN_DIR/native-build" --output "$RUN_DIR/native.json"
python3 bench/peer_profile_dateutil.py --revision "$revision" --cpu 14 \
  --output "$RUN_DIR/dateutil"
python3 bench/peer_bench.py "$RUN_DIR/batch-and-heap" --revision "$revision" --rounds 5 --cpu 16
```

The operation runners verify fixture outputs against their recorded
observations. The reader migration changes API labels without changing
the expected outputs. If a later fixture changes, run the following
from the checkout being measured to inspect the current metadata and
hashes, then reconcile the changed fixture and its peer expectations
before measuring it.

```sh
TZ=UTC deno run --lock=bench/deno.lock --frozen --allow-read=tests/timezones \
  --allow-env=CHRONO_OPERATION_ROTATION bench/operations_bench.ts --manifest
```

Workload
adapters can do different internal work to produce the same result.
Small deltas should be read against the spread of the process means, and
operation profiles should be compared with profiles that use the same
adapter and observation contract. Date and time adapters can prepare
inputs inside timing where Chrono uses an already-prepared value.
The docs show those JavaScript observations without a best-peer ranking.
Rust walk adapters keep dates typed, construct range endpoints once, and
advance by the workload's day, ISO-week, month, or year interval. Only
the final month-walk result is formatted. Date / Intl has no duration
construction or addition API, so those cells are omitted.
