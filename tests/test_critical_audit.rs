use chrono::{NaiveDate, Duration, Datelike};
use tento_chrono::{PartialDate, year_month::YearMonth};

#[test]
fn year_month_reads_both_shapes_and_keeps_object_output() {
  let ym = YearMonth { yr: 2024, mth1: 2 };
  let object = serde_json::json!({"yr":2024,"mth1":2});
  assert_eq!(serde_json::to_value(&ym).unwrap(), object);
  assert_eq!(serde_json::from_value::<YearMonth>(object).unwrap(), ym);
  assert_eq!(serde_json::from_str::<YearMonth>("\"2024-02\"").unwrap(), ym);
  for s in [r#"{"yr":2024,"mth1":0}"#, r#"{"yr":2024,"mth1":13}"#, r#"{"yr":2024}"#] {
    assert!(serde_json::from_str::<YearMonth>(s).is_err());
  }
}

#[test]
fn weeks_at_max_are_inclusive_and_exhausted() {
  for days in 0..14 {
    let start = NaiveDate::MAX - Duration::days(days);
    let mut iter = PartialDate::iter_weeks(start..NaiveDate::MAX);
    let weeks: Vec<_> = iter.by_ref().take(5).collect();
    assert!(!weeks.is_empty());
    assert!(weeks.len() <= 3);
    assert!(iter.next().is_none());
    assert!(iter.next().is_none());
  }
  let last_monday = NaiveDate::MAX - Duration::days(NaiveDate::MAX.weekday().num_days_from_monday() as i64);
  let mut terminal = PartialDate::iter_weeks(last_monday..last_monday);
  assert!(terminal.next().is_some());
  assert!(terminal.next().is_none());
  assert!(terminal.next().is_none());
  let monday = NaiveDate::from_ymd_opt(2024, 6, 3).unwrap();
  assert_eq!(PartialDate::iter_weeks(monday..monday).count(), 1);
  assert_eq!(PartialDate::iter_weeks(monday..monday + Duration::days(7)).count(), 2);
  assert!(PartialDate::iter_weeks(NaiveDate::MIN..NaiveDate::MIN).next().is_some());
}

#[test]
fn week_pairs_match_signed_day_steps_at_rollovers_and_date_limits() {
  let week = |date: NaiveDate| {
    let iso = date.iso_week();
    PartialDate::Yw { yr: iso.year(), week: iso.week() }
  };
  for (start, end) in [
    (NaiveDate::MIN, NaiveDate::MIN + Duration::days(14)),
    (NaiveDate::from_ymd_opt(-200, 1, 1).unwrap(), NaiveDate::from_ymd_opt(200, 1, 1).unwrap()),
    (NaiveDate::from_ymd_opt(2020, 12, 28).unwrap(), NaiveDate::from_ymd_opt(2021, 1, 4).unwrap()),
    (NaiveDate::MAX - Duration::days(14), NaiveDate::MAX),
  ] {
    let mut cursor = start
      .checked_sub_signed(Duration::days(start.weekday().num_days_from_monday().into()))
      .unwrap_or(NaiveDate::MIN);
    let mut actual = PartialDate::iter_weeks(start..end);
    while cursor <= end {
      let days = 7 - cursor.weekday().num_days_from_monday();
      let next = cursor.checked_add_signed(Duration::days(days.into()));
      assert_eq!(actual.next(), Some((week(cursor), week(next.unwrap_or(cursor)))));
      let Some(next) = next else { break };
      cursor = next;
    }
    assert_eq!(actual.next(), None);
    assert_eq!(actual.next(), None);
  }
}

#[test]
fn civil_month_arithmetic_accepts_extreme_deltas() {
  use tento_chrono::date_unit::{DateUnit, DateUnitType};
  use tento_chrono::year_month_day::YearMonthDay;

  let start = YearMonthDay { yr: 2024, mth1: 2, day1: 29 };
  for (value, expected) in [
    (i32::MIN, (-178_954_947, 6, 29)),
    (i32::MAX, (178_958_994, 9, 29)),
  ] {
    let direct = start.add_months(value);
    assert_eq!((direct.yr, direct.mth1, direct.day1), expected);
    let checked = start.add(&DateUnit { ty: DateUnitType::Months, value }).unwrap();
    assert_eq!((checked.yr, checked.mth1, checked.day1), expected);
  }

  let jan31 = YearMonthDay { yr: 2024, mth1: 1, day1: 31 };
  let feb = jan31.add_months(1);
  assert_eq!((feb.yr, feb.mth1, feb.day1), (2024, 2, 31));
}

#[test]
fn checked_civil_month_arithmetic_rejects_unrepresentable_years() {
  use tento_chrono::date_unit::{DateUnit, DateUnitType};
  use tento_chrono::year_month_day::YearMonthDay;

  let first = YearMonthDay { yr: i32::MIN, mth1: 1, day1: 1 };
  let last = YearMonthDay { yr: i32::MAX, mth1: 12, day1: 1 };
  assert!(first.add(&DateUnit { ty: DateUnitType::Months, value: -1 }).is_none());
  assert!(last.add(&DateUnit { ty: DateUnitType::Months, value: 1 }).is_none());
}

#[test]
fn signed_day_and_week_shifts_match_checked_dates() {
  use tento_chrono::date_unit::{DateUnit, DateUnitType};
  use tento_chrono::year_month_day::YearMonthDay;

  let check = |yr, mth1, day1| {
    let civil = YearMonthDay { yr, mth1, day1 };
    let days = [
      i32::MIN, -366, -31, -29, -28, -17, -7, -1, 0, 1, 7, 17, 28, 29, 31, 366, i32::MAX,
    ];
    let weeks = [i32::MIN, -4, -3, -1, 0, 1, 3, 4, i32::MAX];
    let shifts = days.into_iter().map(|value| (DateUnitType::Days, value, i64::from(value)))
      .chain(weeks.into_iter().map(|value| (DateUnitType::Weeks, value, i64::from(value) * 7)));
    for (ty, value, days) in shifts {
      let expected = NaiveDate::from_ymd_opt(yr, mth1, day1)
        .and_then(|date| date.checked_add_signed(Duration::days(days)));
      let actual = civil.add(&DateUnit { ty, value })
        .map(|date| date.to_nd().expect("a day shift must return a valid date"));
      assert_eq!(actual, expected, "{yr}-{mth1}-{day1} shifted by {days} days");
    }
  };

  for year in -200..200 {
    for month in 1..=12 {
      for day in 0..=32 {
        check(year, month, day);
      }
    }
  }
  for date in [NaiveDate::MIN, NaiveDate::MAX] {
    check(date.year(), date.month(), date.day());
  }
  for (year, month, day) in [
    (NaiveDate::MIN.year() - 1, 12, 31),
    (NaiveDate::MAX.year() + 1, 1, 1),
    (2024, 0, 1),
    (2024, 13, 1),
    (2024, u32::MAX, 1),
    (2024, 1, u32::MAX),
  ] {
    check(year, month, day);
  }
}

#[test]
fn long_civil_shifts_reach_both_date_limits() {
  use tento_chrono::date_unit::{DateUnit, DateUnitType};
  use tento_chrono::year_month_day::YearMonthDay;

  for start in [
    NaiveDate::MIN,
    NaiveDate::from_ymd_opt(-1, 12, 31).unwrap(),
    NaiveDate::from_ymd_opt(0, 2, 29).unwrap(),
    NaiveDate::from_ymd_opt(2000, 3, 1).unwrap(),
    NaiveDate::MAX,
  ] {
    let fields = YearMonthDay { yr: start.year(), mth1: start.month(), day1: start.day() };
    for limit in [NaiveDate::MIN, NaiveDate::MAX] {
      let days = i32::try_from(limit.signed_duration_since(start).num_days()).unwrap();
      let actual = fields.add(&DateUnit { ty: DateUnitType::Days, value: days });
      assert_eq!(actual.and_then(|date| date.to_nd()), Some(limit));
      let past = days + if limit == NaiveDate::MIN { -1 } else { 1 };
      assert!(fields.add(&DateUnit { ty: DateUnitType::Days, value: past }).is_none());
    }
  }
}
