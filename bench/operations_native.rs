#![feature(iter_from_coroutine)]

use std::{fmt::Debug, hint::black_box, time::Instant};
use tento_chrono::date_unit::{DateUnit, DateUnitType};
use tento_chrono::datetime_range::{DateTimeRange, round_date};
use tento_chrono::naive_date_ext::NaiveDateExt;
use tento_chrono::year_month::YearMonth;
use tento_chrono::year_month_day::YearMonthDay;
use tento_chrono::{
  NaiveDateRangeExt, PartialDate, SemanticTime, datetime, naivedate, utc_datetime,
};

fn measure<T, O: Debug + PartialEq>(
  name: &str,
  api: &str,
  input: &str,
  batch: usize,
  mut run: impl FnMut() -> T,
  observe: impl FnOnce(T) -> O,
  expected: O,
) {
  let result = observe(run());
  assert_eq!(result, expected, "{name}");
  const SAMPLES: usize = 101;
  for _ in 0..batch {
    black_box(run());
  }
  let mut samples = Vec::with_capacity(SAMPLES);
  for _ in 0..SAMPLES {
    let start = Instant::now();
    for _ in 0..batch {
      black_box(run());
    }
    samples.push(start.elapsed().as_nanos() as f64 / batch as f64);
  }
  let avg = samples.iter().sum::<f64>() / SAMPLES as f64;
  samples.sort_unstable_by(f64::total_cmp);
  let percentile = |p: usize| samples[(SAMPLES * p).div_ceil(100) - 1];
  println!(
    r#"{{"name":{name:?},"api":{api:?},"input":{input:?},"checked":{:?},"batch":{batch},"avg":{avg},"p50":{},"p95":{},"p99":{},"sortedSampleNs":{samples:?}}}"#,
    format!("{result:?}"),
    percentile(50),
    percentile(95),
    percentile(99),
  );
}

fn main() {
  const BATCH: usize = 4096;
  const WALK: usize = 128;
  let leap = naivedate("2024-02-29").unwrap();
  let utc = |s| utc_datetime(naivedate(s).unwrap());
  measure(
    "native.parse-date",
    "naivedate",
    "2024-02-29",
    BATCH,
    || naivedate(black_box("2024-02-29")).unwrap(),
    |d| d,
    leap,
  );
  measure(
    "native.reject-date",
    "naivedate",
    "2023-02-29",
    BATCH,
    || naivedate(black_box("2023-02-29")),
    |d| d.is_err(),
    true,
  );
  measure(
    "native.epoch-day",
    "NaiveDateExt::days_since_epoch",
    "2024-02-29",
    BATCH,
    || black_box(&leap).days_since_epoch(),
    |days| days,
    19_782,
  );
  measure(
    "native.midnight",
    "utc_datetime",
    "2024-02-29",
    BATCH,
    || utc_datetime(black_box(leap)),
    |dt| dt.timestamp(),
    1_709_164_800,
  );
  measure(
    "native.parse-instant",
    "datetime",
    "2024-02-29T16:30:00+05:30",
    BATCH,
    || datetime(black_box("2024-02-29T16:30:00+05:30")).unwrap(),
    |dt| dt.to_rfc3339(),
    "2024-02-29T11:00:00+00:00".to_string(),
  );

  let (january, february) = (
    YearMonth::parse("2024-01").unwrap(),
    YearMonth::parse("2024-02").unwrap(),
  );
  measure(
    "native.parse-month",
    "YearMonth::parse",
    "2024-02",
    BATCH,
    || YearMonth::parse(black_box("2024-02")).unwrap(),
    |ym| ym,
    february.clone(),
  );
  measure(
    "native.month-format",
    "YearMonth::to_string",
    "2024-02",
    BATCH,
    || black_box(&february).to_string(),
    |s| s,
    "2024-02".to_string(),
  );
  measure(
    "native.month-next",
    "YearMonth::checked_succ",
    "2024-01",
    BATCH,
    || black_box(&january).checked_succ(),
    |ym| ym,
    Some(february.clone()),
  );
  measure(
    "native.month-prev",
    "YearMonth::checked_pred",
    "2024-02",
    BATCH,
    || black_box(&february).checked_pred(),
    |ym| ym,
    Some(january.clone()),
  );
  let feb_first = naivedate("2024-02-01").unwrap();
  let mar_first = naivedate("2024-03-01").unwrap();
  measure(
    "native.month-range",
    "YearMonth::dates",
    "Leap February",
    BATCH,
    || black_box(&february).dates(),
    |range| range,
    Some(feb_first..mar_first),
  );
  measure(
    "native.month-walk",
    "YearMonth::months",
    "Walk 120 monthly anchors from Jan 2024",
    WALK,
    || {
      std::iter::from_coroutine(black_box(january.clone()).months(1))
        .take(120)
        .last()
    },
    |ym| ym.unwrap().to_string(),
    "2033-12".to_string(),
  );

  let jan31 = YearMonthDay {
    yr: 2024,
    mth1: 1,
    day1: 31,
  };
  let leap_day = YearMonthDay {
    yr: 2024,
    mth1: 2,
    day1: 29,
  };
  let month_step = DateUnit {
    value: 1,
    ty: DateUnitType::Months,
  };
  let day_step = DateUnit {
    value: 1,
    ty: DateUnitType::Days,
  };
  measure(
    "native.day-add",
    "YearMonthDay::add",
    "2024-02-29 + 1 day",
    BATCH,
    || black_box(&leap_day).add(black_box(&day_step)).unwrap(),
    |ymd| ymd.to_nd(),
    Some(mar_first),
  );
  measure(
    "native.month-add",
    "YearMonthDay::add",
    "2024-01-31 + 1 month, preserves anchor",
    BATCH,
    || black_box(&jan31).add(black_box(&month_step)).unwrap(),
    |ymd| (ymd.yr, ymd.mth1, ymd.day1),
    (2024, 2, 31),
  );
  measure(
    "native.month-add-negative",
    "YearMonthDay::add_months",
    "2024-01-31 minus 13 months",
    BATCH,
    || black_box(&jan31).add_months(black_box(-13)),
    |ymd| (ymd.yr, ymd.mth1, ymd.day1),
    (2022, 12, 31),
  );
  measure(
    "native.civil-convert",
    "YearMonthDay::to_nd",
    "2024-02-29",
    BATCH,
    || black_box(&leap_day).to_nd(),
    |d| d,
    Some(leap),
  );

  let week = PartialDate::parse("yw-2020-53").unwrap();
  let month = PartialDate::parse("ym-2024-2").unwrap();
  measure(
    "native.partial-parse-day",
    "PartialDate::parse",
    "ymd-2024-2-29",
    BATCH,
    || PartialDate::parse(black_box("ymd-2024-2-29")).unwrap(),
    |partial| partial.start(),
    Some(leap),
  );
  measure(
    "native.partial-parse-week",
    "PartialDate::parse",
    "yw-2020-53",
    BATCH,
    || PartialDate::parse(black_box("yw-2020-53")).unwrap(),
    |partial| partial.start(),
    Some(naivedate("2020-12-28").unwrap()),
  );
  measure(
    "native.partial-from-fields",
    "PartialDate::from_ymdw",
    "Year 2024, month 2, day 29",
    BATCH,
    || PartialDate::from_ymdw(black_box(2024), Some(2), None, Some(29)).unwrap(),
    |partial| partial.start(),
    Some(leap),
  );
  measure(
    "native.partial-format",
    "PartialDate::to_string",
    "2020 ISO week 53",
    BATCH,
    || black_box(&week).to_string(),
    |text| text,
    "yw-2020-53".to_string(),
  );
  measure(
    "native.partial-start",
    "PartialDate::start",
    "2020 ISO week 53",
    BATCH,
    || black_box(&week).start(),
    |start| start,
    Some(naivedate("2020-12-28").unwrap()),
  );
  measure(
    "native.partial-end",
    "PartialDate::end",
    "Leap February",
    BATCH,
    || black_box(&month).end(),
    |end| end,
    mar_first,
  );
  measure(
    "native.semantic-parse",
    "semantic_time",
    "Leap February range",
    BATCH,
    || tento_chrono::semantic_time(black_box("ym-2024-2")).unwrap(),
    |item| (item.start(), item.end()),
    (Some(feb_first), mar_first),
  );
  let semantic = SemanticTime::from_partial(month);
  measure(
    "native.semantic-bounds",
    "SemanticTime::start + end",
    "Prepared February range",
    BATCH,
    || (black_box(&semantic).start(), black_box(&semantic).end()),
    |ends| ends,
    (Some(feb_first), mar_first),
  );

  let leap_year = naivedate("2024-01-01").unwrap()..naivedate("2025-01-01").unwrap();
  let mut expected_days = Vec::with_capacity(366);
  let mut day = leap_year.start;
  while day < leap_year.end {
    expected_days.push(day);
    day = day.succ_opt().unwrap();
  }
  measure(
    "native.day-walk",
    "NaiveDateRangeExt::days_between_iter",
    "366 dates in 2024",
    WALK,
    || {
      black_box(&leap_year)
        .days_between_iter()
        .fold(0, |count, day| {
          black_box(day);
          count + 1
        })
    },
    |n| n,
    expected_days.len(),
  );
  let year = naivedate("2026-01-01").unwrap()..naivedate("2026-12-31").unwrap();
  measure(
    "native.week-walk",
    "PartialDate::iter_weeks",
    "53 ISO week pairs spanning 2026",
    WALK,
    || {
      PartialDate::iter_weeks(black_box(year.clone())).fold(0, |n, pair| {
        black_box(pair);
        n + 1
      })
    },
    |n| n,
    53,
  );
  measure(
    "native.month-pairs",
    "PartialDate::iter_months",
    "12 month pairs spanning 2026",
    WALK,
    || {
      PartialDate::iter_months(black_box(year.clone())).fold(0, |n, pair| {
        black_box(pair);
        n + 1
      })
    },
    |n| n,
    12,
  );
  let years = naivedate("2022-01-01").unwrap()..naivedate("2026-12-31").unwrap();
  measure(
    "native.year-walk",
    "PartialDate::iter_years",
    "5 year pairs spanning 2022–2026",
    WALK,
    || {
      PartialDate::iter_years(black_box(years.clone())).fold(0, |n, pair| {
        black_box(pair);
        n + 1
      })
    },
    |n| n,
    5,
  );
  let day = utc("2024-05-20");
  measure(
    "native.round",
    "round_date",
    "May 20 up to quarter boundary",
    BATCH,
    || round_date(black_box(&day), 0, 3, true).unwrap(),
    |d| d,
    utc("2024-06-01"),
  );
  let range = DateTimeRange(utc("2024-05-10")..day);
  measure(
    "native.range-round",
    "DateTimeRange::pad_and_round_range",
    "May 10–20, pad 1 month and round out",
    BATCH,
    || black_box(&range).pad_and_round_range(1, 3).unwrap(),
    |r| (r.start, r.end),
    (utc("2024-03-01"), utc("2024-06-01")),
  );
}
