// Standalone RFC 5545 peer for the exported Chrono recurrence fixtures.
use chrono::{DateTime, Datelike, NaiveDate, SecondsFormat, Utc};
use rrule::{RRule, RRuleError, RRuleSet, Tz, Unvalidated};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{env, fs, hint::black_box, time::Instant};

const ENGINE: &str = "rrule (Rust)";
const SAMPLE_COUNT: usize = 101;

#[derive(Deserialize)]
struct Fixture {
    id: String,
    lines: Vec<String>,
    operation: Operation,
    expected: Value,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum Operation {
    Rule { parse: bool },
    Wire { parse: bool },
    Exdate,
    Expand {
        format: OutputFormat,
        through: Option<String>,
        #[serde(default)]
        parse: bool,
    },
    Cursor { through: Vec<String> },
    Between { start: String, end: String },
    Neighbor { pivot: String, before: bool },
    LastInMonth,
    Unavailable { reason: String },
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum OutputFormat {
    Utc,
    Civil,
    Wall,
    EpochDay,
}

// Keep the same string or numeric observations as the TS adapters. JSON
// materialization belongs to the parity check and reports, outside measurement.
enum Observation {
    Text(Option<String>),
    Strings(Vec<String>),
    Days(Vec<i64>),
}

impl From<Observation> for Value {
    fn from(observation: Observation) -> Self {
        match observation {
            Observation::Text(text) => json!(text),
            Observation::Strings(strings) => json!(strings),
            Observation::Days(days) => json!(days),
        }
    }
}

type Run = Box<dyn Fn() -> Result<Observation, RRuleError>>;

fn utc_text(date: DateTime<Tz>) -> String {
    date.with_timezone(&Utc)
        .to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn epoch_day(date: DateTime<Tz>) -> i64 {
    date.timestamp().div_euclid(86_400)
}

fn date_bound(value: &str) -> NaiveDate {
    NaiveDate::parse_from_str(value, "%Y-%m-%d").expect("fixture date boundary")
}

fn instant_bound(value: &str) -> DateTime<Tz> {
    DateTime::parse_from_rfc3339(value)
        .expect("fixture instant boundary")
        .with_timezone(&Tz::UTC)
}

fn rule_text(rule: &RRule<Unvalidated>) -> Observation {
    Observation::Text(Some(format!("RRULE:{rule}")))
}

fn wire_lines(set: &RRuleSet) -> Observation {
    Observation::Strings(set.to_string().lines().map(str::to_owned).collect())
}

fn expand(set: &RRuleSet, format: OutputFormat, through: Option<NaiveDate>) -> Observation {
    let dates = set.into_iter().take_while(|date| {
        through.is_none_or(|end| date.date_naive() <= end)
    });
    match format {
        OutputFormat::Utc => Observation::Strings(dates.map(utc_text).collect()),
        OutputFormat::Civil => Observation::Strings(
            dates.map(|date| date.format("%Y-%m-%d").to_string()).collect(),
        ),
        OutputFormat::Wall => Observation::Strings(
            dates.map(|date| date.format("%Y-%m-%dT%H:%M:%S").to_string()).collect(),
        ),
        OutputFormat::EpochDay => Observation::Days(dates.map(epoch_day).collect()),
    }
}

fn cursor(set: &RRuleSet, through: &[NaiveDate]) -> Observation {
    let mut dates = set.into_iter().peekable();
    Observation::Strings(
        through.iter().flat_map(|&end| {
            std::iter::from_fn(|| dates.next_if(|date| date.date_naive() <= end))
                .map(utc_text)
                .collect::<Vec<_>>()
        }).collect(),
    )
}

fn last_in_month(set: &RRuleSet) -> Observation {
    let mut days = Vec::new();
    let mut month = None;
    for date in set {
        let key = (date.year(), date.month());
        if month == Some(key) {
            *days.last_mut().expect("month already has an occurrence") = epoch_day(date);
        } else {
            month = Some(key);
            days.push(epoch_day(date));
        }
    }
    Observation::Days(days)
}

fn prepare(fixture: &Fixture) -> Result<Run, RRuleError> {
    let lines = fixture.lines.join("\n");
    match &fixture.operation {
        Operation::Rule { parse: true } => Ok(Box::new(move || {
            let rule = lines.parse()?;
            Ok(rule_text(&rule))
        })),
        Operation::Rule { parse: false } => {
            let rule = lines.parse()?;
            Ok(Box::new(move || Ok(rule_text(&rule))))
        }
        Operation::Wire { parse: true } => Ok(Box::new(move || {
            let set = lines.parse()?;
            Ok(wire_lines(&set))
        })),
        Operation::Wire { parse: false } => {
            let set = lines.parse()?;
            Ok(Box::new(move || Ok(wire_lines(&set))))
        }
        Operation::Exdate => {
            let start = DateTime::UNIX_EPOCH.with_timezone(&Tz::UTC);
            Ok(Box::new(move || {
                let set = RRuleSet::new(start).set_from_string(&lines)?;
                Ok(Observation::Strings(
                    set.get_exdate().iter().map(|date| date.date_naive().to_string()).collect(),
                ))
            }))
        }
        Operation::Expand { format, through, parse } => {
            let format = *format;
            let through = through.as_deref().map(date_bound);
            if *parse {
                Ok(Box::new(move || {
                    let set = lines.parse()?;
                    Ok(expand(&set, format, through))
                }))
            } else {
                let set = lines.parse()?;
                Ok(Box::new(move || Ok(expand(&set, format, through))))
            }
        }
        Operation::Cursor { through } => {
            let set = lines.parse()?;
            let through: Vec<_> = through.iter().map(|end| date_bound(end)).collect();
            Ok(Box::new(move || Ok(cursor(&set, &through))))
        }
        Operation::Between { start, end } => {
            let set: RRuleSet = lines.parse()?;
            let (start, end) = (instant_bound(start), instant_bound(end));
            Ok(Box::new(move || Ok(Observation::Strings(
                (&set).into_iter()
                    .skip_while(|date| *date < start)
                    .take_while(|date| *date <= end)
                    .map(utc_text)
                    .collect(),
            ))))
        }
        Operation::Neighbor { pivot, before } => {
            let set: RRuleSet = lines.parse()?;
            let (pivot, before) = (instant_bound(pivot), *before);
            Ok(Box::new(move || {
                let mut dates = (&set).into_iter();
                let neighbor = if before {
                    dates.take_while(|date| *date < pivot).last()
                } else {
                    dates.find(|date| *date > pivot)
                };
                Ok(Observation::Text(neighbor.map(utc_text)))
            }))
        }
        Operation::LastInMonth => {
            let set = lines.parse()?;
            Ok(Box::new(move || Ok(last_in_month(&set))))
        }
        Operation::Unavailable { .. } => unreachable!("checked before preparing"),
    }
}

fn first_difference(expected: &Value, actual: &Value) -> Value {
    if let (Some(expected), Some(actual)) = (expected.as_array(), actual.as_array()) {
        let index = expected.iter().zip(actual)
            .position(|(left, right)| left != right)
            .unwrap_or(expected.len().min(actual.len()));
        return json!({
            "index": index,
            "expected": expected.get(index),
            "actual": actual.get(index),
            "expectedLength": expected.len(),
            "actualLength": actual.len(),
        });
    }
    json!({"expected": expected, "actual": actual})
}

fn timing(id: &str, batch: usize, run: impl Fn() -> Observation) {
    fn block(batch: usize, run: &impl Fn() -> Observation) {
        for _ in 0..batch {
            black_box(run());
        }
    }

    block(batch, &run);
    let mut samples: [f64; SAMPLE_COUNT] = std::array::from_fn(|_| {
        let start = Instant::now();
        block(batch, &run);
        start.elapsed().as_nanos() as f64 / batch as f64
    });
    let mean = samples.iter().sum::<f64>() / SAMPLE_COUNT as f64;
    samples.sort_by(f64::total_cmp);
    println!("{}", json!({
        "id": id, "engine": ENGINE, "meanNs": mean, "p95Ns": samples[95],
        "p99Ns": samples[99], "samples": &samples[..], "batch": batch,
    }));
}

/// Bytes and calls through the global allocator, for `--memory` (BT-4 in
/// chrono-benchmark-table). Only the `count-alloc` build installs it, so the
/// timing binary uses the system allocator.
#[cfg(feature = "count-alloc")]
mod counting {
    use std::alloc::{GlobalAlloc, Layout, System};
    use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

    pub static BYTES: AtomicU64 = AtomicU64::new(0);
    pub static CALLS: AtomicU64 = AtomicU64::new(0);

    pub struct Counting;

    fn count(bytes: usize) {
        BYTES.fetch_add(bytes as u64, Relaxed);
        CALLS.fetch_add(1, Relaxed);
    }

    // A realloc counts its new size: like a grown V8 backing store, it is a
    // fresh block as far as the caller's allocation volume goes.
    unsafe impl GlobalAlloc for Counting {
        unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
            count(layout.size());
            unsafe { System.alloc(layout) }
        }
        unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
            count(layout.size());
            unsafe { System.alloc_zeroed(layout) }
        }
        unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
            count(new_size);
            unsafe { System.realloc(ptr, layout, new_size) }
        }
        unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
            unsafe { System.dealloc(ptr, layout) }
        }
    }

    #[global_allocator]
    static GLOBAL: Counting = Counting;

    pub fn read() -> (u64, u64) {
        (BYTES.load(Relaxed), CALLS.load(Relaxed))
    }
}

/// Allocation per call over one batch, after warming it once.
#[cfg(feature = "count-alloc")]
fn allocation<T>(batch: usize, run: impl Fn() -> T) -> (f64, f64) {
    for _ in 0..batch {
        black_box(run());
    }
    let (bytes, calls) = counting::read();
    for _ in 0..batch {
        black_box(run());
    }
    let (after_bytes, after_calls) = counting::read();
    (
        (after_bytes - bytes) as f64 / batch as f64,
        (after_calls - calls) as f64 / batch as f64,
    )
}

/// The counter must read nothing for no allocation and exactly 1000 bytes for
/// one 1000-byte vector; otherwise no row from this process is usable.
#[cfg(feature = "count-alloc")]
fn calibrate() -> Value {
    let none = allocation(64, || ());
    let vector = allocation(64, || black_box(vec![0u8; 1000]));
    assert_eq!(none, (0.0, 0.0), "allocation calibration: nothing");
    assert_eq!(vector, (1000.0, 1.0), "allocation calibration: 1000 bytes");
    json!({"none": none.0, "bytes1000": vector.0})
}

#[cfg(feature = "count-alloc")]
fn memory(id: &str, batch: usize, run: impl Fn() -> Observation) {
    let (bytes, allocations) = allocation(batch, run);
    println!("{}", json!({
        "id": id, "engine": ENGINE, "metric": "allocated",
        "bytesPerCall": bytes, "allocationsPerCall": allocations, "batch": batch,
    }));
}

#[derive(PartialEq)]
enum Mode {
    Parity,
    Timing,
    Memory,
}

fn main() {
    let args: Vec<_> = env::args().skip(1).collect();
    let (path, mode, trial) = match args.as_slice() {
        [path] => (path, Mode::Parity, 0),
        [path, mode] if mode == "--timing" => (path, Mode::Timing, 0),
        [path, mode, trial] if mode == "--timing" => {
            (path, Mode::Timing, trial.parse().expect("nonnegative trial"))
        }
        [path, mode] if mode == "--memory" => (path, Mode::Memory, 0),
        _ => panic!("Expected fixtures path followed by --timing [TRIAL] or --memory"),
    };
    assert!(
        mode != Mode::Timing || !cfg!(feature = "count-alloc"),
        "timing requires a build without count-alloc"
    );
    assert!(
        mode != Mode::Memory || cfg!(feature = "count-alloc"),
        "memory requires a count-alloc build"
    );

    let mut fixtures: Vec<Fixture> =
        serde_json::from_slice(&fs::read(path).expect("read fixtures")).expect("decode fixtures");
    assert!(!fixtures.is_empty(), "fixtures must not be empty");
    let offset = trial % fixtures.len();
    fixtures.rotate_left(offset);
    #[cfg(feature = "count-alloc")]
    if mode == Mode::Memory {
        println!("{}", json!({"calibration": calibrate()}));
    }

    for fixture in fixtures {
        let id = &fixture.id;
        let prepared = match &fixture.operation {
            Operation::Unavailable { reason } => Err(reason.clone()),
            _ => prepare(&fixture).map_err(|error| error.to_string()),
        };
        let checked = prepared.and_then(|run| {
            let observation = run().map_err(|error| error.to_string())?;
            Ok((run, Value::from(observation)))
        });
        let (run, observed) = match checked {
            Ok(result) => result,
            Err(reason) => {
                if mode == Mode::Parity {
                    println!("{}", json!({
                        "id": id, "engine": ENGINE, "status": "unavailable", "reason": reason,
                    }));
                }
                continue;
            }
        };
        if observed != fixture.expected {
            if mode == Mode::Parity {
                println!("{}", json!({
                    "id": id, "engine": ENGINE, "status": "different",
                    "firstDifference": first_difference(&fixture.expected, &observed),
                }));
            }
            continue;
        }
        let result_size = fixture.expected.as_array().map_or(1, Vec::len);
        let batch = (4096 / result_size.max(1)).clamp(1, 256);
        let run = || run().expect("previously verified fixture");
        match mode {
            Mode::Parity => {
                println!("{}", json!({"id": id, "engine": ENGINE, "status": "equal"}));
            }
            Mode::Timing => timing(id, batch, run),
            #[cfg(feature = "count-alloc")]
            Mode::Memory => memory(id, batch, run),
            #[cfg(not(feature = "count-alloc"))]
            Mode::Memory => unreachable!("checked feature at startup"),
        }
    }
}
