#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

case_name=parity_mismatch_is_observable
list=$(cargo test --locked -p tento-chrono --all-features --test test_naivedate_ops -- --list --format terse)
if ! printf '%s\n' "$list" | grep -Fxq "$case_name: test"; then
    printf 'Missing required test: %s\n' "$case_name" >&2
    exit 1
fi

result=$(cargo test --locked -p tento-chrono --all-features --test test_naivedate_ops -- --exact "$case_name")
printf '%s\n' "$result"
if ! printf '%s\n' "$result" | grep -Eq '^test result: ok\. 1 passed; 0 failed; 0 ignored;'; then
    printf 'Required test did not pass: %s\n' "$case_name" >&2
    exit 1
fi
