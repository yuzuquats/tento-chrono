use std::{hint::black_box, time::Instant};
use tento_chrono::date_unit::{DateUnit, DateUnitType};
use tento_chrono::datetime_range::DateTimeRange;
use tento_chrono::year_month_day::YearMonthDay;
use tento_chrono::{PartialDate, naivedate, utc_datetime};

fn measure<T>(name: &str, batch: usize, mut operation: impl FnMut() -> T) {
    const SAMPLES: usize = 101;
    for _ in 0..batch {
        black_box(operation());
    }
    let mut samples = Vec::with_capacity(SAMPLES);
    for _ in 0..SAMPLES {
        let start = Instant::now();
        for _ in 0..batch {
            black_box(operation());
        }
        samples.push(start.elapsed().as_nanos() as f64 / batch as f64);
    }

    let average = samples.iter().sum::<f64>() / SAMPLES as f64;
    samples.sort_unstable_by(f64::total_cmp);
    let percentile = |p: usize| samples[(SAMPLES * p).div_ceil(100) - 1];
    println!(
        r#"{{"name":"{name}","batch":{batch},"n":{SAMPLES},"avg":{average},"p50":{},"p95":{},"p99":{},"sortedSampleNs":{:?}}}"#,
        percentile(50),
        percentile(95),
        percentile(99),
        samples,
    );
}

fn main() {
    let day = naivedate("2024-02-29").unwrap();
    let partial = "ymd-2024-2-29";
    assert_eq!(PartialDate::parse(partial).unwrap().start(), Some(day));
    measure("Parse partial date", 4096, || {
        PartialDate::parse(black_box(partial)).unwrap()
    });

    let january = YearMonthDay {
        yr: 2024,
        mth1: 1,
        day1: 31,
    };
    let month = DateUnit {
        value: 1,
        ty: DateUnitType::Months,
    };
    let shifted = january.add(&month).unwrap();
    assert_eq!((shifted.yr, shifted.mth1, shifted.day1), (2024, 2, 31));
    measure("Advance recurrence month", 4096, || {
        black_box(&january).add(black_box(&month)).unwrap()
    });

    let leap_day = YearMonthDay {
        yr: 2024,
        mth1: 2,
        day1: 29,
    };
    let one_day = DateUnit {
        value: 1,
        ty: DateUnitType::Days,
    };
    assert_eq!(
        leap_day.add(&one_day).unwrap().to_nd(),
        Some(naivedate("2024-03-01").unwrap())
    );
    measure("Advance a leap day", 4096, || {
        black_box(&leap_day).add(black_box(&one_day)).unwrap()
    });

    let utc = |date| utc_datetime(naivedate(date).unwrap());
    let range = DateTimeRange(utc("2024-05-10")..utc("2024-05-20"));
    let rounded = range.pad_and_round_range(1, 3).unwrap();
    assert_eq!(rounded.start, utc("2024-03-01"));
    assert_eq!(rounded.end, utc("2024-06-01"));
    measure("Pad and round a UTC range", 4096, || {
        black_box(&range)
            .pad_and_round_range(black_box(1), black_box(3))
            .unwrap()
    });

    let year = naivedate("2026-01-01").unwrap()..naivedate("2026-12-31").unwrap();
    assert_eq!(PartialDate::iter_weeks(year.clone()).count(), 53);
    measure("Walk 53 ISO weeks", 128, || {
        for pair in PartialDate::iter_weeks(black_box(year.clone())) {
            black_box(pair);
        }
    });
}
