#![feature(iter_from_coroutine)]
//! Same-fixture parity only. Calendar compositions are adapters, not native peer APIs.
use chrono::Datelike;
use serde_json::{Value, json};
use std::hint::black_box;

/// Bytes and calls through the global allocator, for `--memory` (BT-4 in
/// chrono-benchmark-table). Only the `count-alloc` build installs it, so the
/// timing binary allocates exactly as before.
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
fn allocation(batch: usize, run: impl Fn() -> Value) -> (f64, f64) {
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
    let none = allocation(64, || Value::Null);
    let vector = allocation(64, || {
        black_box(vec![0u8; 1000]);
        Value::Null
    });
    assert_eq!(none, (0.0, 0.0), "allocation calibration: nothing");
    assert_eq!(vector, (1000.0, 1.0), "allocation calibration: 1000 bytes");
    json!({"none": none.0, "bytes1000": vector.0})
}

#[cfg(feature = "count-alloc")]
fn memory(fixtures: &[Value]) {
    println!("{}", json!({"calibration": calibrate()}));
    for f in fixtures {
        let id = f["id"].as_str().unwrap();
        for engine in ["Chrono", "Rust chrono", "Jiff", "time"] {
            let run = || match engine {
                "Chrono" => evaluate_tento(black_box(id)),
                "Rust chrono" => timing_peer::<Chrono>(black_box(id)),
                "Jiff" => timing_peer::<Jiff>(black_box(id)),
                _ => timing_peer::<Time>(black_box(id)),
            };
            assert_eq!(run(), f["expected"], "parity {id} {engine}");
            let (bytes, allocations) = allocation(256, run);
            println!(
                "{}",
                json!({"id":id,"engine":engine,"metric":"allocated","bytesPerCall":bytes,"allocationsPerCall":allocations,"batch":256})
            );
        }
    }
}

const DAY_WALK_END: (i32, u32, u32) = (2025, 1, 1);
const MONTH_NEXT_INPUT: &str = "2024-01";
const MONTH_INPUT: &str = "2024-02";
const ROUND_INPUT: (&str, i32, i32, bool) = ("2024-05-20", 0, 3, true);
const RANGE_ROUND_INPUT: (&str, &str, i32, i32) = ("2024-05-10", "2024-05-20", 1, 3);

trait Calendar {
    type Date: Copy + Ord + std::fmt::Display;

    fn civil_date(y: i32, m: u32, d: u32) -> Option<Self::Date>;
    fn next_day(date: Self::Date) -> Self::Date;
    fn shift_days(date: Self::Date, days: i64) -> Self::Date;
    fn shift_month_start(date: Self::Date, months: i32) -> Self::Date;
    fn year_month(date: Self::Date) -> (i32, u32);
    fn days_from_monday(date: Self::Date) -> i64;
    fn iso_week(date: Self::Date) -> (i32, u32);

    fn date(y: i32, m: u32, d: u32) -> Option<String> {
        let (y, m, d) = black_box((y, m, d));
        Self::civil_date(y, m, d).map(|date| date.to_string())
    }
    fn parse_date(s: &str) -> Option<Self::Date>;
    fn parse(s: &str) -> Option<String>;
    fn add(s: &str, n: i64) -> String;
    fn day_add_from_fields(y: i32, m: u32, d: u32, n: i64) -> String;
    fn month_sub_from_fields(y: i32, m: u32, d: u32, n: u32) -> String;
    fn month_anchor(y: i32, m: u32, d: u32, n: u32) -> (i32, u32, u32);
    fn epoch(s: &str) -> i64;
    fn iso(s: &str) -> (i32, u32);
    fn instant(s: &str) -> i64;
}
struct Chrono;
struct Jiff;
struct Time;
impl Calendar for Chrono {
    type Date = chrono::NaiveDate;

    fn civil_date(y: i32, m: u32, d: u32) -> Option<Self::Date> {
        chrono::NaiveDate::from_ymd_opt(y, m, d)
    }
    fn next_day(date: Self::Date) -> Self::Date {
        date.succ_opt().unwrap()
    }
    fn shift_days(date: Self::Date, days: i64) -> Self::Date {
        date + chrono::Duration::days(days)
    }
    fn shift_month_start(date: Self::Date, months: i32) -> Self::Date {
        let span = chrono::Months::new(months.unsigned_abs());
        if months < 0 {
            date.checked_sub_months(span)
        } else {
            date.checked_add_months(span)
        }
        .unwrap()
    }
    fn year_month(date: Self::Date) -> (i32, u32) {
        (date.year(), date.month())
    }
    fn days_from_monday(date: Self::Date) -> i64 {
        date.weekday().num_days_from_monday().into()
    }
    fn iso_week(date: Self::Date) -> (i32, u32) {
        let week = date.iso_week();
        (week.year(), week.week())
    }
    fn parse_date(s: &str) -> Option<Self::Date> {
        s.parse().ok()
    }
    fn parse(s: &str) -> Option<String> {
        let s = black_box(s);
        chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d")
            .ok()
            .map(|x| x.to_string())
    }
    fn add(s: &str, n: i64) -> String {
        let (s, n) = (black_box(s), black_box(n));
        (s.parse::<chrono::NaiveDate>().unwrap() + chrono::Duration::days(n)).to_string()
    }
    fn day_add_from_fields(y: i32, m: u32, d: u32, n: i64) -> String {
        (chrono::NaiveDate::from_ymd_opt(y, m, d).unwrap() + chrono::Duration::days(n)).to_string()
    }
    fn month_sub_from_fields(y: i32, m: u32, d: u32, n: u32) -> String {
        chrono::NaiveDate::from_ymd_opt(y, m, d)
            .unwrap()
            .checked_sub_months(chrono::Months::new(n))
            .unwrap()
            .to_string()
    }
    fn month_anchor(y: i32, m: u32, d: u32, n: u32) -> (i32, u32, u32) {
        // The Date stores a valid month start; the anchor is a separate field.
        let shifted = chrono::NaiveDate::from_ymd_opt(y, m, 1)
            .unwrap()
            .checked_add_months(chrono::Months::new(n))
            .unwrap();
        (shifted.year(), shifted.month(), d)
    }
    fn epoch(s: &str) -> i64 {
        let s = black_box(s);
        (s.parse::<chrono::NaiveDate>().unwrap()
            - chrono::NaiveDate::from_ymd_opt(1970, 1, 1).unwrap())
        .num_days()
    }
    fn iso(s: &str) -> (i32, u32) {
        let s = black_box(s);
        Self::iso_week(s.parse().unwrap())
    }
    fn instant(s: &str) -> i64 {
        let s = black_box(s);
        chrono::DateTime::parse_from_rfc3339(s).unwrap().timestamp()
    }
}
impl Calendar for Jiff {
    type Date = jiff::civil::Date;

    fn civil_date(y: i32, m: u32, d: u32) -> Option<Self::Date> {
        jiff::civil::Date::new(y as i16, m as i8, d as i8).ok()
    }
    fn next_day(date: Self::Date) -> Self::Date {
        date.tomorrow().unwrap()
    }
    fn shift_days(date: Self::Date, days: i64) -> Self::Date {
        date.checked_add(jiff::Span::new().days(days)).unwrap()
    }
    fn shift_month_start(date: Self::Date, months: i32) -> Self::Date {
        date.checked_add(jiff::Span::new().months(i64::from(months)))
            .unwrap()
    }
    fn year_month(date: Self::Date) -> (i32, u32) {
        (date.year().into(), date.month() as u32)
    }
    fn days_from_monday(date: Self::Date) -> i64 {
        date.weekday().to_monday_zero_offset().into()
    }
    fn iso_week(date: Self::Date) -> (i32, u32) {
        let week = date.iso_week_date();
        (week.year().into(), week.week() as u32)
    }
    fn parse_date(s: &str) -> Option<Self::Date> {
        s.parse().ok()
    }
    fn parse(s: &str) -> Option<String> {
        Self::parse_date(black_box(s)).map(|x| x.to_string())
    }
    fn add(s: &str, n: i64) -> String {
        let (s, n) = (black_box(s), black_box(n));
        s.parse::<jiff::civil::Date>()
            .unwrap()
            .checked_add(jiff::Span::new().days(n))
            .unwrap()
            .to_string()
    }
    fn day_add_from_fields(y: i32, m: u32, d: u32, n: i64) -> String {
        jiff::civil::Date::new(y as i16, m as i8, d as i8)
            .unwrap()
            .checked_add(jiff::Span::new().days(n))
            .unwrap()
            .to_string()
    }
    fn month_sub_from_fields(y: i32, m: u32, d: u32, n: u32) -> String {
        jiff::civil::Date::new(y as i16, m as i8, d as i8)
            .unwrap()
            .checked_add(jiff::Span::new().months(-(n as i64)))
            .unwrap()
            .to_string()
    }
    fn month_anchor(y: i32, m: u32, d: u32, n: u32) -> (i32, u32, u32) {
        let shifted = jiff::civil::Date::new(y as i16, m as i8, 1)
            .unwrap()
            .checked_add(jiff::Span::new().months(n as i64))
            .unwrap();
        (shifted.year() as i32, shifted.month() as u32, d)
    }
    fn epoch(s: &str) -> i64 {
        let s = black_box(s);
        s.parse::<jiff::civil::Date>()
            .unwrap()
            .since(jiff::civil::date(1970, 1, 1))
            .unwrap()
            .get_days()
            .into()
    }
    fn iso(s: &str) -> (i32, u32) {
        let s = black_box(s);
        Self::iso_week(s.parse().unwrap())
    }
    fn instant(s: &str) -> i64 {
        let s = black_box(s);
        s.parse::<jiff::Timestamp>().unwrap().as_second()
    }
}
fn td(s: &str) -> time::Date {
    time::Date::parse(
        s,
        &time::format_description::parse("[year]-[month]-[day]").unwrap(),
    )
    .unwrap()
}
impl Calendar for Time {
    type Date = time::Date;

    fn civil_date(y: i32, m: u32, d: u32) -> Option<Self::Date> {
        time::Date::from_calendar_date(y, time::Month::try_from(m as u8).ok()?, d as u8).ok()
    }
    fn next_day(date: Self::Date) -> Self::Date {
        date.next_day().unwrap()
    }
    fn shift_days(date: Self::Date, days: i64) -> Self::Date {
        date + time::Duration::days(days)
    }
    fn shift_month_start(date: Self::Date, months: i32) -> Self::Date {
        let ordinal =
            i64::from(date.year()) * 12 + i64::from(date.month() as u8) - 1 + i64::from(months);
        Self::civil_date(
            i32::try_from(ordinal.div_euclid(12)).unwrap(),
            (ordinal.rem_euclid(12) + 1) as u32,
            1,
        )
        .unwrap()
    }
    fn year_month(date: Self::Date) -> (i32, u32) {
        (date.year(), date.month() as u32)
    }
    fn days_from_monday(date: Self::Date) -> i64 {
        date.weekday().number_days_from_monday().into()
    }
    fn iso_week(date: Self::Date) -> (i32, u32) {
        let (year, week, _) = date.to_iso_week_date();
        (year, week.into())
    }
    fn parse_date(s: &str) -> Option<Self::Date> {
        time::Date::parse(s, &time::format_description::well_known::Iso8601::DATE).ok()
    }
    fn parse(s: &str) -> Option<String> {
        let s = black_box(s);
        time::Date::parse(
            s,
            &time::format_description::parse("[year]-[month]-[day]").unwrap(),
        )
        .ok()
        .map(|x| x.to_string())
    }
    fn add(s: &str, n: i64) -> String {
        let (s, n) = (black_box(s), black_box(n));
        (td(s) + time::Duration::days(n)).to_string()
    }
    fn day_add_from_fields(y: i32, m: u32, d: u32, n: i64) -> String {
        (time::Date::from_calendar_date(y, time::Month::try_from(m as u8).unwrap(), d as u8)
            .unwrap()
            + time::Duration::days(n))
        .to_string()
    }
    fn month_sub_from_fields(y: i32, m: u32, d: u32, n: u32) -> String {
        // time exposes a civil date but no calendar-month span. Preserve
        // the anchor day when constructing the valid destination date.
        let anchor =
            time::Date::from_calendar_date(y, time::Month::try_from(m as u8).unwrap(), d as u8)
                .unwrap();
        let ordinal = anchor.year() * 12 + anchor.month() as i32 - 1 - n as i32;
        time::Date::from_calendar_date(
            ordinal.div_euclid(12),
            time::Month::try_from((ordinal.rem_euclid(12) + 1) as u8).unwrap(),
            anchor.day(),
        )
        .unwrap()
        .to_string()
    }
    fn month_anchor(y: i32, m: u32, d: u32, n: u32) -> (i32, u32, u32) {
        // time has no month span: advance its supported calendar Month fields.
        let mut year = y;
        let mut month = time::Month::try_from(m as u8).unwrap();
        for _ in 0..n {
            if month == time::Month::December {
                year += 1;
            }
            month = month.next();
        }
        let shifted = time::Date::from_calendar_date(year, month, 1).unwrap();
        (shifted.year(), shifted.month() as u32, d)
    }
    fn epoch(s: &str) -> i64 {
        let s = black_box(s);
        (td(s) - time::Date::from_calendar_date(1970, time::Month::January, 1).unwrap())
            .whole_days()
    }
    fn iso(s: &str) -> (i32, u32) {
        let s = black_box(s);
        Self::iso_week(td(s))
    }
    fn instant(s: &str) -> i64 {
        let s = black_box(s);
        time::OffsetDateTime::parse(s, &time::format_description::well_known::Rfc3339)
            .unwrap()
            .unix_timestamp()
    }
}
fn month<C: Calendar>(s: &str, n: i32) -> String {
    let y: i32 = s[..4].parse().unwrap();
    let m: i32 = s[5..7].parse().unwrap();
    let k = y * 12 + m - 1 + n;
    C::date(k.div_euclid(12), (k.rem_euclid(12) + 1) as u32, 1).unwrap()
}
fn week_start<C: Calendar>(y: i32, w: u32) -> String {
    let jan4 = C::date(y, 1, 4).unwrap();
    let weekday = (C::epoch(&jan4) + 3).rem_euclid(7);
    C::add(&jan4, -weekday + 7 * (w as i64 - 1))
}
fn partial<C: Calendar>(s: &str) -> String {
    let p: Vec<_> = s.split('-').collect();
    let y = p[1].parse().unwrap();
    if p[0] == "yw" {
        week_start::<C>(y, p[2].parse().unwrap())
    } else {
        C::date(
            y,
            p[2].parse().unwrap(),
            if p.len() > 3 {
                p[3].parse().unwrap()
            } else {
                1
            },
        )
        .unwrap()
    }
}
fn parse_month_start<C: Calendar>(s: &str) -> Option<C::Date> {
    let (year, month) = s.rsplit_once('-')?;
    let year = year.parse::<i16>().ok()?;
    let month = month.parse().ok()?;
    (1..=12).contains(&month).then_some(())?;
    C::civil_date(year.into(), month, 1)
}

fn format_month<C: Calendar>(date: C::Date) -> String {
    let (year, month) = C::year_month(date);
    format!("{year}-{month:02}")
}

fn round<C: Calendar>(date: C::Date, pad: i32, interval: i32, up: bool) -> C::Date {
    let (year, month) = C::year_month(date);
    let first = C::civil_date(year, month, 1).unwrap();
    let padded = C::shift_month_start(first, pad);
    if interval <= 1 {
        return padded;
    }
    // Round the one-based month. Zero denotes December of the preceding year.
    let (_, month) = C::year_month(padded);
    let remainder = month as i32 % interval;
    let offset = if up {
        (interval - remainder) % interval
    } else {
        -remainder
    };
    C::shift_month_start(padded, offset)
}
#[inline]
fn peer_month_range<C: Calendar>(input: &str) -> Value {
    let start = parse_month_start::<C>(input).unwrap();
    let end = C::shift_month_start(start, 1);
    json!([start.to_string(), end.to_string()])
}

#[inline]
fn tento_month_range(input: &str) -> Value {
    let range = tento_chrono::year_month::YearMonth::parse(input)
        .unwrap()
        .dates()
        .unwrap();
    json!([range.start.to_string(), range.end.to_string()])
}

fn evaluate<C: Calendar>(id: &str) -> Value {
    match id {
        "native.parse-date" => json!(C::parse("2024-02-29").unwrap()),
        "native.reject-date" => json!(C::parse("2023-02-29").is_none()),
        "native.epoch-day" => json!(C::epoch("2024-02-29")),
        "native.midnight" => json!(C::instant("2024-02-29T00:00:00Z")),
        "native.parse-instant" => json!(C::instant("2024-02-29T16:30:00+05:30")),
        "native.parse-month" => {
            let input = "2024-02";
            json!(&C::parse(&format!("{input}-01")).unwrap()[..7])
        }
        "native.month-format" => json!(&C::date(2024, 2, 1).unwrap()[..7]),
        "native.month-next" => {
            let date = parse_month_start::<C>(black_box(MONTH_NEXT_INPUT)).unwrap();
            json!(format_month::<C>(C::shift_month_start(date, 1)))
        }
        "native.month-prev" => {
            let date = parse_month_start::<C>(black_box(MONTH_INPUT)).unwrap();
            json!(format_month::<C>(C::shift_month_start(date, -1)))
        }
        "native.month-range" => peer_month_range::<C>(black_box(MONTH_INPUT)),
        "native.month-walk" => {
            let mut date = C::civil_date(black_box(2024), 1, 1).unwrap();
            for _ in 1..120 {
                date = C::shift_month_start(date, 1);
            }
            let (year, month) = C::year_month(date);
            json!(format!("{year:04}-{month:02}"))
        }
        "native.day-add" => {
            let (year, month, day, delta) = black_box((2024, 2, 29, 1));
            json!(C::day_add_from_fields(year, month, day, delta))
        }
        "native.month-add" => {
            let (year, month, anchor, delta) = black_box((2024, 1, 31, 1));
            let (year, month, anchor) = C::month_anchor(year, month, anchor, delta);
            json!([year, month, anchor])
        }
        "native.month-add-negative" => {
            let (year, month, day, delta) = black_box((2024, 1, 31, 13));
            json!(C::month_sub_from_fields(year, month, day, delta))
        }
        "native.civil-convert" | "native.partial-from-fields" => {
            let (year, month, day) = black_box((2024, 2, 29));
            json!(C::date(year, month, day).unwrap())
        }
        "native.partial-parse-day" => json!(partial::<C>("ymd-2024-2-29")),
        "native.partial-parse-week" | "native.partial-start" => json!(partial::<C>("yw-2020-53")),
        "native.partial-format" => {
            let (y, w) = C::iso(&week_start::<C>(2020, 53));
            json!(format!("yw-{y}-{w}"))
        }
        "native.partial-end" => json!(month::<C>(&partial::<C>("ym-2024-2"), 1)),
        "native.semantic-parse" | "native.semantic-bounds" => {
            let d = partial::<C>("ym-2024-2");
            json!([d.clone(), month::<C>(&d, 1)])
        }
        "native.day-walk" => {
            let mut date = C::civil_date(black_box(2024), 1, 1).unwrap();
            let (year, month, day) = black_box(DAY_WALK_END);
            let end = C::civil_date(year, month, day).unwrap();
            let mut count = 0;
            while date < end {
                black_box(date);
                count += 1;
                date = C::next_day(date);
            }
            json!(count)
        }
        "native.week-walk" => {
            let start = C::civil_date(black_box(2026), 1, 1).unwrap();
            let end = C::civil_date(black_box(2026), 12, 31).unwrap();
            let mut monday = C::shift_days(start, -C::days_from_monday(start));
            let mut count = 0;
            while monday < end {
                let next = C::shift_days(monday, 7);
                black_box((C::iso_week(monday), C::iso_week(next)));
                monday = next;
                count += 1;
            }
            json!(count)
        }
        "native.month-pairs" | "native.year-walk" => {
            let annual = id == "native.year-walk";
            let mut date =
                C::civil_date(black_box(if annual { 2022 } else { 2026 }), 1, 1).unwrap();
            let end = C::civil_date(black_box(2026), 12, 31).unwrap();
            let mut count = 0;
            while date < end {
                let next = C::shift_month_start(date, if annual { 12 } else { 1 });
                let first = C::year_month(date);
                let last = C::year_month(next);
                if annual {
                    black_box((first.0, last.0));
                } else {
                    black_box((first, last));
                }
                date = next;
                count += 1;
            }
            json!(count)
        }
        "native.round" => {
            let (text, pad, interval, up) = black_box(ROUND_INPUT);
            let date = C::parse_date(text).unwrap();
            json!(round::<C>(date, pad, interval, up).to_string())
        }
        "native.range-round" => {
            let (start, end, pad, interval) = black_box(RANGE_ROUND_INPUT);
            let start = C::parse_date(start).unwrap();
            let end = C::parse_date(end).unwrap();
            json!([
                round::<C>(start, -pad, interval, false).to_string(),
                round::<C>(end, pad, interval, true).to_string()
            ])
        }
        _ => panic!("Unknown native coverage workload: {id}"),
    }
}

fn evaluate_tento(id: &str) -> Value {
    use tento_chrono::date_unit::{DateUnit, DateUnitType};
    use tento_chrono::datetime_range::{DateTimeRange, round_date};
    use tento_chrono::naive_date_ext::NaiveDateExt;
    use tento_chrono::year_month::YearMonth;
    use tento_chrono::year_month_day::YearMonthDay;
    use tento_chrono::{
        NaiveDateRangeExt, PartialDate, SemanticTime, datetime, naivedate, utc_datetime,
    };
    let date = |s| naivedate(s).unwrap();
    let utc = |s| utc_datetime(date(s));
    let date_range = |start_year, end| {
        let (year, month, day) = black_box(end);
        Chrono::civil_date(black_box(start_year), 1, 1).unwrap()
            ..Chrono::civil_date(year, month, day).unwrap()
    };
    let ymd = |y, m, d| YearMonthDay {
        yr: y,
        mth1: m,
        day1: d,
    };
    let month = || YearMonth::parse("2024-02").unwrap();
    match id {
        "native.parse-date" => json!(date(black_box("2024-02-29")).to_string()),
        "native.reject-date" => json!(naivedate(black_box("2023-02-29")).is_err()),
        "native.epoch-day" => json!(date(black_box("2024-02-29")).days_since_epoch()),
        "native.midnight" => json!(utc(black_box("2024-02-29")).timestamp()),
        "native.parse-instant" => json!(
            datetime(black_box("2024-02-29T16:30:00+05:30"))
                .unwrap()
                .timestamp()
        ),
        "native.parse-month" | "native.month-format" => json!(month().to_string()),
        "native.month-next" => json!(
            YearMonth::parse(black_box(MONTH_NEXT_INPUT))
                .unwrap()
                .checked_succ()
                .unwrap()
                .to_string()
        ),
        "native.month-prev" => json!(
            YearMonth::parse(black_box(MONTH_INPUT))
                .unwrap()
                .checked_pred()
                .unwrap()
                .to_string()
        ),
        "native.month-range" => tento_month_range(black_box(MONTH_INPUT)),
        "native.month-walk" => json!(
            std::iter::from_coroutine(black_box(YearMonth { yr: 2024, mth1: 1 }).months(1))
                .take(120)
                .last()
                .unwrap()
                .to_string()
        ),
        "native.day-add" => {
            let (year, month, day, delta) = black_box((2024, 2, 29, 1));
            json!(
                ymd(year, month, day)
                    .add(&DateUnit {
                        value: delta,
                        ty: DateUnitType::Days
                    })
                    .unwrap()
                    .to_nd()
                    .unwrap()
                    .to_string()
            )
        }
        "native.month-add" => {
            let (year, month, anchor, delta) = black_box((2024, 1, 31, 1));
            let d = ymd(year, month, anchor)
                .add(&DateUnit {
                    value: delta,
                    ty: DateUnitType::Months,
                })
                .unwrap();
            json!([d.yr, d.mth1, d.day1])
        }
        "native.month-add-negative" => json!(
            ymd(black_box(2024), black_box(1), black_box(31))
                .add_months(black_box(-13))
                .to_nd()
                .unwrap()
                .to_string()
        ),
        "native.civil-convert" => {
            let (year, month, day) = black_box((2024, 2, 29));
            json!(ymd(year, month, day).to_nd().unwrap().to_string())
        }
        "native.partial-parse-day" => json!(
            PartialDate::parse(black_box("ymd-2024-2-29"))
                .unwrap()
                .start()
                .unwrap()
                .to_string()
        ),
        "native.partial-parse-week" | "native.partial-start" => json!(
            PartialDate::parse(black_box("yw-2020-53"))
                .unwrap()
                .start()
                .unwrap()
                .to_string()
        ),
        "native.partial-from-fields" => {
            let (year, month, day) = black_box((2024, 2, 29));
            json!(
                PartialDate::from_ymdw(year, Some(month), None, Some(day))
                    .unwrap()
                    .start()
                    .unwrap()
                    .to_string()
            )
        }
        "native.partial-format" => json!(
            PartialDate::parse(black_box("yw-2020-53"))
                .unwrap()
                .to_string()
        ),
        "native.partial-end" => json!(
            PartialDate::parse(black_box("ym-2024-2"))
                .unwrap()
                .end()
                .to_string()
        ),
        "native.semantic-parse" => {
            let r = tento_chrono::semantic_time(black_box("ym-2024-2")).unwrap();
            json!([r.start().unwrap().to_string(), r.end().to_string()])
        }
        "native.semantic-bounds" => {
            let r = SemanticTime::from_partial(PartialDate::parse(black_box("ym-2024-2")).unwrap());
            json!([r.start().unwrap().to_string(), r.end().to_string()])
        }
        "native.day-walk" => json!(date_range(2024, DAY_WALK_END).days_between_iter().fold(
            0,
            |n, d| {
                black_box(d);
                n + 1
            }
        )),
        "native.week-walk" => json!(
            PartialDate::iter_weeks(date_range(2026, (2026, 12, 31))).fold(0, |n, d| {
                black_box(d);
                n + 1
            })
        ),
        "native.month-pairs" => json!(
            PartialDate::iter_months(date_range(2026, (2026, 12, 31))).fold(0, |n, d| {
                black_box(d);
                n + 1
            })
        ),
        "native.year-walk" => json!(
            PartialDate::iter_years(date_range(2022, (2026, 12, 31))).fold(0, |n, d| {
                black_box(d);
                n + 1
            })
        ),
        "native.round" => {
            let (text, pad, interval, up) = black_box(ROUND_INPUT);
            json!(
                round_date(&utc(text), pad, interval, up)
                    .unwrap()
                    .date_naive()
                    .to_string()
            )
        }
        "native.range-round" => {
            let (start, end, pad, interval) = black_box(RANGE_ROUND_INPUT);
            let r = DateTimeRange(utc(start)..utc(end))
                .pad_and_round_range(pad, interval)
                .unwrap();
            json!([
                r.start.date_naive().to_string(),
                r.end.date_naive().to_string()
            ])
        }
        _ => panic!("unknown fixture"),
    }
}
fn timing_peer<C: Calendar>(id: &str) -> Value {
    match id {
        "native.midnight" => json!(C::epoch(black_box("2024-02-29")) * 86400),
        "native.month-format" => evaluate::<C>("native.parse-month"),
        "native.partial-format" => {
            let (y, w) = C::iso(&partial::<C>(black_box("yw-2020-53")));
            json!(format!("yw-{y}-{w}"))
        }
        _ => evaluate::<C>(id),
    }
}
fn verify_day_walk<C: Calendar>() {
    use tento_chrono::NaiveDateRangeExt;
    let start = chrono::NaiveDate::from_ymd_opt(2024, 1, 1).unwrap();
    let (y, m, d) = DAY_WALK_END;
    let end = chrono::NaiveDate::from_ymd_opt(y, m, d).unwrap();
    let mut peer = C::civil_date(2024, 1, 1).unwrap();
    (start..end).days_between_iter().for_each(|date| {
        assert_eq!(date.to_string(), peer.to_string());
        peer = C::next_day(peer);
    });
    assert!(peer == C::civil_date(y, m, d).unwrap());
}

fn verify_month_ranges() {
    for year in 1899..=2025 {
        for month in 1..=12 {
            let input = format!("{year:04}-{month:02}");
            let expected = peer_month_range::<Chrono>(&input);
            assert_eq!(tento_month_range(&input), expected, "{input}");
            assert_eq!(peer_month_range::<Jiff>(&input), expected, "{input}");
            assert_eq!(peer_month_range::<Time>(&input), expected, "{input}");
        }
    }
}

fn timing(fixtures: &[Value], offset: usize) {
    for f in fixtures {
        let id = f["id"].as_str().unwrap();
        let mut engines = ["Chrono", "Rust chrono", "Jiff", "time"];
        engines.swap(0, offset);
        for engine in engines {
            let run = || match engine {
                "Chrono" => evaluate_tento(black_box(id)),
                "Rust chrono" => timing_peer::<Chrono>(black_box(id)),
                "Jiff" => timing_peer::<Jiff>(black_box(id)),
                _ => timing_peer::<Time>(black_box(id)),
            };
            assert_eq!(run(), f["expected"], "parity {id} {engine}");
            let batch = if id.contains("walk") || id == "native.month-pairs" {
                32
            } else {
                1024
            };
            for _ in 0..batch {
                black_box(run());
            }
            let mut samples = Vec::new();
            for _ in 0..101 {
                let t = std::time::Instant::now();
                for _ in 0..batch {
                    black_box(run());
                }
                samples.push(t.elapsed().as_nanos() as f64 / batch as f64);
            }
            let mean = samples.iter().sum::<f64>() / samples.len() as f64;
            samples.sort_by(f64::total_cmp);
            println!(
                "{}",
                json!({"id":id,"engine":engine,"meanNs":mean,"p95Ns":samples[95],"p99Ns":samples[99],"samples":samples,"batch":batch})
            );
        }
    }
}

type CivilFields = (i32, u32, u32, i32);

fn civil_day_observation(engine: usize, (year, month, day, delta): CivilFields) -> String {
    match engine {
        0 => {
            use tento_chrono::{
                date_unit::{DateUnit, DateUnitType},
                year_month_day::YearMonthDay,
            };
            YearMonthDay { yr: year, mth1: month, day1: day }
                .add(&DateUnit { value: delta, ty: DateUnitType::Days })
                .unwrap()
                .to_nd()
                .unwrap()
                .to_string()
        }
        1 => Chrono::day_add_from_fields(year, month, day, delta.into()),
        2 => Jiff::day_add_from_fields(year, month, day, delta.into()),
        _ => Time::day_add_from_fields(year, month, day, delta.into()),
    }
}

const CIVIL_DATES: [(i32, u32, u32); 18] = [
        (2024, 2, 29), (1900, 2, 28), (2000, 2, 29), (0, 2, 29),
        (2024, 12, 31), (2024, 4, 30), (1970, 1, 1), (1900, 1, 1),
        (2000, 6, 15), (2024, 2, 10), (2025, 3, 1), (2024, 3, 1),
        (2026, 9, 25), (1969, 12, 31), (2026, 1, 31), (2026, 6, 28),
    (0, 1, 1), (-1, 12, 31),
];

fn timing_civil_days(trial: usize) {
    let engines = ["Chrono", "Rust chrono", "Jiff", "time"];
    for (id, even, odd) in [
        ("rotating-next", 1, 1),
        ("rotating-prev", -1, -1),
        ("rotating-other", 7, 17),
    ] {
        let inputs: Vec<_> = CIVIL_DATES[..16].iter().enumerate().map(|(i, &(year, month, day))| {
            let delta = if i % 2 == 0 { even } else { odd };
            (year, month, day, delta)
        }).collect();
        for i in 0..engines.len() {
            let engine = (i + trial % engines.len()) % engines.len();
            for &input in &inputs {
                assert_eq!(civil_day_observation(engine, input), civil_day_observation(1, input));
            }
            let run = || {
                for &input in &inputs {
                    black_box(json!(civil_day_observation(engine, black_box(input))));
                }
            };
            measure_civil_days(id, engines[engine], inputs.len(), run);
        }
    }
}

fn measure_civil_days(id: &str, engine: &str, inputs: usize, run: impl Fn()) {
    for _ in 0..128 {
        run();
    }
    let mut samples = Vec::new();
    for _ in 0..101 {
        let start = std::time::Instant::now();
        for _ in 0..64 {
            run();
        }
        samples.push(start.elapsed().as_nanos() as f64 / (64 * inputs) as f64);
    }
    let mean = samples.iter().sum::<f64>() / samples.len() as f64;
    println!("{}", json!({"id":id,"engine":engine,"meanNs":mean,"samples":samples}));
}

fn civil_day_fields(engine: usize, (year, month, day, delta): CivilFields) -> (i32, u32, u32) {
    match engine {
        0 => {
            use tento_chrono::{
                date_unit::{DateUnit, DateUnitType},
                year_month_day::YearMonthDay,
            };
            let shifted = YearMonthDay { yr: year, mth1: month, day1: day }
                .add(&DateUnit { value: delta, ty: DateUnitType::Days })
                .unwrap();
            (shifted.yr, shifted.mth1, shifted.day1)
        }
        1 => {
            let date = Chrono::civil_date(year, month, day).unwrap();
            let shifted = match delta {
                1 => date.succ_opt().unwrap(),
                -1 => date.pred_opt().unwrap(),
                _ => Chrono::shift_days(date, delta.into()),
            };
            (shifted.year(), shifted.month(), shifted.day())
        }
        2 => {
            let date = Jiff::civil_date(year, month, day).unwrap();
            let shifted = match delta {
                1 => date.tomorrow().unwrap(),
                -1 => date.yesterday().unwrap(),
                _ => Jiff::shift_days(date, delta.into()),
            };
            (shifted.year().into(), shifted.month() as u32, shifted.day() as u32)
        }
        _ => {
            let date = Time::civil_date(year, month, day).unwrap();
            let shifted = match delta {
                1 => date.next_day().unwrap(),
                -1 => date.previous_day().unwrap(),
                _ => Time::shift_days(date, delta.into()),
            };
            let (year, month, day) = shifted.to_calendar_date();
            (year, month as u32, day.into())
        }
    }
}

fn timing_civil_fields(trial: usize) {
    assert_eq!(civil_day_fields(0, (1900, 3, 1, -1)), (1900, 2, 28));
    assert_eq!(civil_day_fields(0, (2000, 2, 28, 1)), (2000, 2, 29));
    assert_eq!(civil_day_fields(0, (0, 1, 1, -1)), (-1, 12, 31));
    let engines = ["Chrono", "Rust chrono", "Jiff", "time"];
    for (id, shifts) in [
        ("fields-next", &[1][..]),
        ("fields-prev", &[-1][..]),
        ("fields-other", &[-366, -31, -17, -7, 0, 7, 17, 31, 366][..]),
        ("fields-long", &[-1461, -366, -31, -29, 29, 31, 366, 1461][..]),
    ] {
        let inputs: Vec<_> = CIVIL_DATES.iter().flat_map(|&(year, month, day)| {
            shifts.iter().map(move |&shift| (year, month, day, shift))
        }).collect();
        for i in 0..engines.len() {
            let engine = (i + trial % engines.len()) % engines.len();
            for &input in &inputs {
                let (year, month, day, delta) = input;
                let date = Chrono::civil_date(year, month, day).unwrap();
                let expected = Chrono::shift_days(date, delta.into());
                assert_eq!(civil_day_fields(engine, input), (expected.year(), expected.month(), expected.day()));
            }
            measure_civil_days(id, engines[engine], inputs.len(), || {
                for &input in &inputs {
                    black_box(civil_day_fields(engine, black_box(input)));
                }
            });
        }
    }
}

fn measure_civil_conversion(
    engine: &str,
    inputs: &[(i32, u32, u32)],
    convert: impl Fn(i32, u32, u32) -> Option<chrono::NaiveDate>,
) {
    for &(year, month, day) in inputs {
        assert_eq!(
            convert(year, month, day),
            chrono::NaiveDate::from_ymd_opt(year, month, day),
        );
    }
    measure_civil_days("civil-conversion-typed", engine, inputs.len(), || {
        for &input in inputs {
            let (year, month, day) = black_box(input);
            black_box(convert(year, month, day));
        }
    });
    measure_civil_days("civil-conversion-json", engine, inputs.len(), || {
        for &input in inputs {
            let (year, month, day) = black_box(input);
            black_box(json!(convert(year, month, day).map(|date| date.to_string())));
        }
    });
}

fn timing_civil_conversion(trial: usize) {
    use tento_chrono::year_month_day::YearMonthDay;

    let mut inputs = CIVIL_DATES.to_vec();
    inputs.extend([
        (1900, 2, 29),
        (2024, 2, 30),
        (2024, 0, 1),
        (2024, 13, 1),
        (2024, 3, 0),
        (i32::MAX, 1, 1),
        (i32::MIN, 12, 31),
        (chrono::NaiveDate::MIN.year(), 1, 1),
        (chrono::NaiveDate::MAX.year(), 12, 31),
    ]);
    for i in 0..2 {
        if (trial % 2 + i) % 2 == 0 {
            measure_civil_conversion("Chrono", &inputs, |yr, mth1, day1| {
                YearMonthDay { yr, mth1, day1 }.to_nd()
            });
        } else {
            measure_civil_conversion("Rust chrono", &inputs, chrono::NaiveDate::from_ymd_opt);
        }
    }
}

fn month_next_study(trial: usize) {
    use tento_chrono::year_month::YearMonth;
    let inputs = [
        "1899-12", "1900-02", "1969-12", "1970-01", "1999-12", "2000-02",
        "2023-12", "2024-01", "2024-02", "2024-03", "2024-11", "2024-12",
    ];
    let months: Vec<_> = inputs
        .iter()
        .map(|text| YearMonth::parse(text).unwrap())
        .collect();
    let dates: Vec<_> = inputs
        .iter()
        .map(|text| parse_month_start::<Time>(text).unwrap())
        .collect();
    let fields = |month: &YearMonth| (month.yr, month.mth1);
    for (month, date) in months.iter().zip(&dates) {
        assert_eq!(fields(month), Time::year_month(*date));
        assert_eq!(
            month.checked_succ().unwrap().to_string(),
            format_month::<Time>(Time::shift_month_start(*date, 1)),
        );
    }

    for rank in 0..2 {
        if (rank + trial) % 2 == 0 {
            let engine = "Chrono";
            measure_civil_days("month-next.parse", engine, inputs.len(), || {
                for &text in &inputs {
                    black_box(fields(&YearMonth::parse(black_box(text)).unwrap()));
                }
            });
            measure_civil_days("month-next.step", engine, inputs.len(), || {
                for month in &months {
                    black_box(fields(&black_box(month).checked_succ().unwrap()));
                }
            });
            measure_civil_days("month-next.format", engine, inputs.len(), || {
                for month in &months {
                    black_box(black_box(month).to_string());
                }
            });
        } else {
            let engine = "time";
            measure_civil_days("month-next.parse", engine, inputs.len(), || {
                for &text in &inputs {
                    black_box(Time::year_month(parse_month_start::<Time>(black_box(text)).unwrap()));
                }
            });
            measure_civil_days("month-next.step", engine, inputs.len(), || {
                for &date in &dates {
                    black_box(Time::year_month(Time::shift_month_start(black_box(date), 1)));
                }
            });
            measure_civil_days("month-next.format", engine, inputs.len(), || {
                for &date in &dates {
                    black_box(format_month::<Time>(black_box(date)));
                }
            });
        }
    }
}

fn main() {
    let args: Vec<_> = std::env::args().collect();
    if let [_, study, trial] = args.as_slice() {
        if study == "--month-next-study" {
            month_next_study(trial.parse().expect("integer trial"));
            return;
        }
        if study == "--civil-conversion-study" {
            timing_civil_conversion(trial.parse().expect("integer trial"));
            return;
        }
        if matches!(study.as_str(), "--civil-day-study" | "--civil-fields-study") {
            let trial = trial.parse().expect("integer trial");
            if study == "--civil-fields-study" {
                timing_civil_fields(trial);
            } else {
                timing_civil_days(trial);
            }
            return;
        }
    }
    let fixtures: Vec<Value> =
        serde_json::from_str(&std::fs::read_to_string(std::env::args().nth(1).unwrap()).unwrap())
            .unwrap();
    if fixtures.iter().any(|f| f["id"] == "native.day-walk") {
        verify_day_walk::<Chrono>();
        verify_day_walk::<Jiff>();
        verify_day_walk::<Time>();
    }
    #[cfg(feature = "count-alloc")]
    if args.iter().any(|arg| arg == "--memory") {
        memory(&fixtures);
        return;
    }
    if let Some(index) = args.iter().position(|arg| arg == "--timing") {
        let rotation = args.get(index + 1).map(|trial| {
            let trial: usize = trial.parse().expect("integer trial");
            // Run Chrono first in even processes and Rust chrono first in odd ones.
            trial % 2
        });
        if rotation.is_some() && fixtures.iter().any(|f| f["id"] == "native.month-range") {
            verify_month_ranges();
        }
        timing(&fixtures, rotation.unwrap_or(0));
        return;
    }
    for f in fixtures {
        let id = f["id"].as_str().unwrap();
        if matches!(
            id,
            "native.month-next"
                | "native.month-prev"
                | "native.month-range"
                | "native.round"
                | "native.range-round"
        ) {
            assert_eq!(evaluate_tento(id), f["expected"], "parity {id} Chrono");
        }
        for peer in ["chrono", "jiff", "time"] {
            if id == "native.month-add" {
                println!(
                    "{}",
                    json!({"id":id,"peer":peer,"status":"unavailable","expected":f["expected"],"reason":"Peer civil dates cannot represent the required invalid anchor 2024-02-31; timing uses an explicit composite month-start plus separate anchor record, not a native Date."})
                );
                continue;
            }
            let result = std::panic::catch_unwind(|| match peer {
                "chrono" => evaluate::<Chrono>(id),
                "jiff" => evaluate::<Jiff>(id),
                _ => evaluate::<Time>(id),
            });
            let r = match result {
                Ok(actual) => {
                    json!({"id":id,"peer":peer,"status":if actual==f["expected"]{"equal"}else{"different"},"expected":f["expected"],"actual":actual,"reason":if actual==f["expected"]{Value::Null}else{json!("Fixture output differs after documented normalization")}})
                }
                Err(_) => {
                    json!({"id":id,"peer":peer,"status":"error","expected":f["expected"],"reason":"Peer adapter panicked; inspect stderr"})
                }
            };
            println!("{r}")
        }
    }
}
