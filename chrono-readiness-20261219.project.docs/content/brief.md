# Chrono readiness review brief

Qualify the recently published Chrono library for interactive calendar import,
wall-clock conversion across gaps and folds, recurrence expansion, seeking and
scrolling, bounded generation with exact failures, and partial-date exchange.
Exercise timed and all-day rules, exceptions, additions, cursor retries and
identity across timezone lookups.

The source scope includes the TypeScript root and five recurrence entry points
(RFC 5545, Google, Graph, dateutil and rrule.js), native Rust date arithmetic and
ranges, the unpublished Boa verification bindings, tests, docs, packaging and
benchmark inputs. Preserve public import paths, dialect semantics, legacy
parsing and Rust SemanticTime compatibility while qualifying opt-in strict
exchange. Downstream application changes and the deployed benchmark site are
outside the campaign.

Run locked qualification on Linux x86-64 with pinned Deno and Rust nightly.
Check browser-target bundles and distinguish executed engine smoke from full
suite coverage. Measure representative mixed calendar, single-series, cursor,
dense rejection and long-history workloads against prospective budgets. Record
the conditions that let results apply to the final revision.

Require at least 9/10 in each of five independent reviews (quality,
architecture, testing, folder structure and performance), with verification
and no unresolved blocker. Use a shared scoped revision identity and up to
three remediation rounds after baseline. Stop once each dimension passes or a
specific evidence, scope or budget limit prevents another justified round.
