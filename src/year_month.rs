use std::{
  fmt::{self, Display, Write},
  ops::{Coroutine, Range},
};

use anyhow::anyhow;
use chrono::{Datelike, Month, NaiveDate};
use serde::{
  Deserialize, Deserializer, Serialize,
  de::{self, Visitor},
};

use super::{date_unit::DateUnit, year_month_day::YearMonthDay};

#[derive(Clone, Debug, Serialize, PartialEq, Eq, Hash)]
pub struct YearMonth {
  pub yr: i32,
  pub mth1: u32,
}

fn canonical_ym(bytes: &[u8]) -> Option<YearMonth> {
  let &[a, b, c, d, b'-', e, f] = bytes else {
    return None;
  };
  let yr = (crate::two_digits(a, b)? * 100 + crate::two_digits(c, d)?) as i32;
  let mth1 = crate::two_digits(e, f)?;
  (1..=12).contains(&mth1).then_some(YearMonth { yr, mth1 })
}

impl YearMonth {
  /// Parses `YYYY-MM`; the month must be 1..=12.
  pub fn parse(s: &str) -> anyhow::Result<YearMonth> {
    // Leave signs, variable widths and diagnostics to the general parser.
    if let Some(month) = canonical_ym(s.as_bytes()) {
      return Ok(month);
    }
    let (year, month) = s
      .rsplit_once('-')
      .ok_or_else(|| anyhow!("Expected a signed year and month separated by '-'"))?;
    let yr = year
      .parse::<i32>()
      .map_err(|_| anyhow!("Year can't be parsed: '{year}'"))?;
    let mth1 = month
      .parse::<u32>()
      .map_err(|_| anyhow!("Month can't be parsed: '{month}'"))?;
    if !(1..=12).contains(&mth1) {
      return Err(anyhow!("Month must be 1..=12, got: {mth1}"));
    }

    Ok(YearMonth { yr, mth1 })
  }

  /// `None` when `mth1` is outside 1..=12.
  pub fn month(&self) -> Option<Month> {
    u8::try_from(self.mth1)
      .ok()
      .and_then(|m| Month::try_from(m).ok())
  }

  pub fn to_string(&self) -> String {
    let mut text = String::with_capacity(7);
    write!(text, "{self}").expect("writing to a String cannot fail");
    text
  }

  pub fn start_of_month(&self) -> YearMonthDay {
    YearMonthDay {
      yr: self.yr,
      mth1: self.mth1,
      day1: 1,
    }
  }

  pub fn from_nd(nd: NaiveDate) -> YearMonth {
    YearMonth {
      yr: nd.year(),
      mth1: nd.month0() + 1,
    }
  }

  /// The first day of this month; `None` when it is not a real month.
  pub fn to_nd(&self) -> Option<NaiveDate> {
    NaiveDate::from_ymd_opt(self.yr, self.mth1, 1)
  }

  /// Returns the next month, or None for invalid months or year overflow.
  #[inline]
  pub fn checked_succ(&self) -> Option<YearMonth> {
    if !(1..=12).contains(&self.mth1) {
      return None;
    }
    if self.mth1 == 12 {
      Some(YearMonth {
        yr: self.yr.checked_add(1)?,
        mth1: 1,
      })
    } else {
      Some(YearMonth {
        yr: self.yr,
        mth1: self.mth1 + 1,
      })
    }
  }

  /// Returns the previous month, or None for invalid months or year overflow.
  pub fn checked_pred(&self) -> Option<YearMonth> {
    if !(1..=12).contains(&self.mth1) {
      return None;
    }
    if self.mth1 == 1 {
      Some(YearMonth {
        yr: self.yr.checked_sub(1)?,
        mth1: 12,
      })
    } else {
      Some(YearMonth {
        yr: self.yr,
        mth1: self.mth1 - 1,
      })
    }
  }

  /// The next month.
  ///
  /// Panics for an invalid month or year overflow. Use checked_succ for
  /// fallible stepping.
  pub fn succ(&self) -> YearMonth {
    self
      .checked_succ()
      .expect("next month is not representable")
  }

  /// The previous month.
  ///
  /// Panics for an invalid month or year overflow. Use checked_pred for
  /// fallible stepping.
  pub fn pred(&self) -> YearMonth {
    self
      .checked_pred()
      .expect("previous month is not representable")
  }

  /// The days of this month, half-open; None if either endpoint is invalid.
  pub fn dates(&self) -> Option<Range<NaiveDate>> {
    Some(self.to_nd()?..self.checked_succ()?.to_nd()?)
  }

  pub fn months(self, num_months: i32) -> impl Coroutine<Yield = YearMonth, Return = ()> {
    #[coroutine]
    move || {
      let step = DateUnit {
        value: num_months,
        ty: super::date_unit::DateUnitType::Months,
      };
      let mut current = self;
      loop {
        // The general path also normalizes out-of-range public month fields.
        let next = match num_months {
          1 if (1..=12).contains(&current.mth1) => current.checked_succ(),
          -1 if (1..=12).contains(&current.mth1) => current.checked_pred(),
          _ => current.start_of_month().add(&step).map(|date| date.ym()),
        };
        yield current;
        let Some(month) = next else { return };
        current = month;
      }
    }
  }
}

impl Display for YearMonth {
  fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
    write!(f, "{}-{:02}", self.yr, self.mth1)
  }
}

impl PartialOrd for YearMonth {
  fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
    Some(self.cmp(other))
  }
}

impl Ord for YearMonth {
  fn cmp(&self, other: &Self) -> std::cmp::Ordering {
    // First compare years
    match self.yr.cmp(&other.yr) {
      std::cmp::Ordering::Equal => {
        // If years are equal, compare months
        self.mth1.cmp(&other.mth1)
      }
      ordering => ordering,
    }
  }
}

impl From<NaiveDate> for YearMonth {
  fn from(value: NaiveDate) -> Self {
    YearMonth {
      yr: value.year(),
      mth1: value.month0() + 1,
    }
  }
}

impl<'de> Deserialize<'de> for YearMonth {
  fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
  where
    D: Deserializer<'de>,
  {
    deserializer.deserialize_any(YearMonthVisitor)
  }
}

struct YearMonthVisitor;

impl<'de> Visitor<'de> for YearMonthVisitor {
  type Value = YearMonth;

  fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
    f.write_str("a YYYY-MM string or an object with yr and mth1")
  }

  fn visit_map<A>(self, map: A) -> Result<Self::Value, A::Error>
  where
    A: de::MapAccess<'de>,
  {
    #[derive(Deserialize)]
    struct Fields { yr: i32, mth1: u32 }
    let fields = Fields::deserialize(de::value::MapAccessDeserializer::new(map))?;
    if !(1..=12).contains(&fields.mth1) {
      return Err(de::Error::custom("Month must be 1..=12"));
    }
    Ok(YearMonth { yr: fields.yr, mth1: fields.mth1 })
  }

  fn visit_str<E>(self, value: &str) -> Result<Self::Value, E>
  where
    E: de::Error,
  {
    YearMonth::parse(value).map_err(de::Error::custom)
  }
}

#[cfg(test)]
mod test {
  use super::YearMonth;
  use chrono::Datelike;

  #[test]
  fn parse_month_widths_and_bounds() {
    for yr in 0..=9999 {
      for mth1 in 1..=12 {
        let text = format!("{yr:04}-{mth1:02}");
        assert_eq!(YearMonth::parse(&text).unwrap(), YearMonth { yr, mth1 });
      }
    }
    for (text, yr) in [("-123-02", -123), ("+123-02", 123), ("10000-2", 10000), ("0-2", 0)] {
      assert_eq!(YearMonth::parse(text).unwrap(), YearMonth { yr, mth1: 2 });
    }
    for text in ["2024-00", "2024-13", "2024-99"] {
      let error = YearMonth::parse(text).unwrap_err();
      assert!(error.to_string().starts_with("Month must be 1..=12"));
    }
    for text in ["20/4-01", "123:-01", "2024-0/", "2024-0:", "é24-01", "2024/01"] {
      assert!(YearMonth::parse(text).is_err(), "{text}");
    }
  }

  #[test]
  fn month_steps_match_civil_stepping_including_range_limits() {
    use crate::date_unit::{DateUnit, DateUnitType};
    use std::iter::from_coroutine;

    for yr in [i32::MIN, -1, 0, 2024, i32::MAX] {
      for mth1 in [0, 1, 2, 11, 12, 13, u32::MAX] {
        let month = YearMonth { yr, mth1 };
        let expected = format!("{yr}-{mth1:>02}");
        assert_eq!(month.to_string(), expected);
        assert_eq!(format!("{month}"), expected);
        for value in [i32::MIN, -13, -1, 0, 1, 13, i32::MAX] {
          let step = DateUnit { value, ty: DateUnitType::Months };
          let reference = from_coroutine(month.start_of_month().succ(step)).map(|d| d.ym());
          let actual = from_coroutine(month.clone().months(value));
          assert!(actual.take(30).eq(reference.take(30)), "{month}, step {value}");
        }
      }
    }
  }

  #[test]
  pub fn test_serialize() {
    let s = YearMonth { yr: 2024, mth1: 1 }.to_string();
    assert_eq!(s, "2024-01");
  }

  #[test]
  pub fn test_succ() {
    let ym = YearMonth { yr: 2024, mth1: 10 };
    let next = ym.succ();
    assert_eq!(next.yr, 2024);
    assert_eq!(next.mth1, 11);

    let dec = YearMonth { yr: 2024, mth1: 12 };
    let jan = dec.succ();
    assert_eq!(jan.yr, 2025);
    assert_eq!(jan.mth1, 1);
  }

  #[test]
  pub fn test_pred() {
    let ym = YearMonth { yr: 2024, mth1: 10 };
    let prev = ym.pred();
    assert_eq!(prev.yr, 2024);
    assert_eq!(prev.mth1, 9);

    let jan = YearMonth { yr: 2024, mth1: 1 };
    let dec = jan.pred();
    assert_eq!(dec.yr, 2023);
    assert_eq!(dec.mth1, 12);
  }

  #[test]
  pub fn test_to_nd() {
    let ym = YearMonth { yr: 2024, mth1: 2 };
    let nd = ym.to_nd().unwrap();
    assert_eq!(nd.year(), 2024);
    assert_eq!(nd.month(), 2);
    assert_eq!(nd.day(), 1);
  }

  #[test]
  pub fn test_comparison() {
    let ym1 = YearMonth { yr: 2024, mth1: 1 };
    let ym2 = YearMonth { yr: 2024, mth1: 2 };
    let ym3 = YearMonth { yr: 2025, mth1: 1 };

    // Test PartialEq
    assert_eq!(ym1, YearMonth { yr: 2024, mth1: 1 });
    assert_ne!(ym1, ym2);

    // Test Ord/PartialOrd
    assert!(ym1 < ym2);
    assert!(ym2 < ym3);
    assert!(ym1 < ym3);
    assert!(ym3 > ym2);
    assert!(ym2 > ym1);

    // Test comparison across years
    assert!(YearMonth { yr: 2023, mth1: 12 } < YearMonth { yr: 2024, mth1: 1 });
    assert!(YearMonth { yr: 2025, mth1: 1 } > YearMonth { yr: 2024, mth1: 12 });
  }
}
