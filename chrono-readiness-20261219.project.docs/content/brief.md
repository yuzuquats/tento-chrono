# Chrono review brief

Review the development branch independently after the recent publication. Chrono serves
calendar applications that need date arithmetic, partial dates, bounded
occurrence expansion, and wall-clock conversion. TypeScript exports the core
and explicit Google, Graph, dateutil, and rrule.js recurrence profiles. Review
ordering, inclusivity, filters, exception and addition dates, and timezone
resolution, including gaps, folds and explicit errors. Rust wraps chrono with
partial dates and ranges. Rust and TypeScript exchange parsed partial-date
values, including signed years and both padded and unpadded fields. Rust's Boa
test harness exercises generated JavaScript alongside native code.

The TypeScript contract covers Deno and browser or other JavaScript runtimes
with the required Intl data. The Rust crate declares nightly for coroutines.
Execute on Linux x86_64 and check browser-target bundling. Distinguish those
results from runtime execution on browsers, other JavaScript engines and other
operating systems. Exercise common recurrence-window queries, calendar and
timezone conversion, small native operations and one larger expansion.

Each dimension needs a verified 9/10 and no blocker. Stop after the baseline
plus at most three justified remediation rounds, or earlier if the target is met
or evidence, scope or cost prevents a justified next round. Run representative
local checks once per relevant state and share them across all five judges.
