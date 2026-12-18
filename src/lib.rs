//! Calendar types on top of [`chrono`]: partial dates (a whole year, month,
//! ISO week or day), year-month arithmetic and date ranges.
//!
//! ```
//! use tento_chrono::{PartialDate, naivedate};
//!
//! # fn main() -> anyhow::Result<()> {
//! let week = PartialDate::parse("yw-2024-5")?;
//! assert_eq!(week.start(), Some(naivedate("2024-01-29")?));
//! assert_eq!(week.end(), naivedate("2024-02-05")?); // exclusive
//! assert_eq!(week.to_string(), "yw-2024-05");
//! # Ok(())
//! # }
//! ```
//!
//! More in `examples/`. The TypeScript package (`@tento/chrono`) lives in the
//! same repository under `chrono/`.

#![feature(coroutines, coroutine_trait)]
#![cfg_attr(test, feature(iter_from_coroutine))]

pub mod date_unit;
pub mod datetime_range;
pub mod naive_date_ext;
pub mod naive_date_range;
pub mod partial;
pub mod year;
pub mod year_month;
pub mod year_month_day;

pub use naive_date_range::NaiveDateRangeExt;
pub use partial::{PartialDate, SemanticTime};

/// Runs the Rust snippets in README.md as doc tests.
#[cfg(doctest)]
#[doc = include_str!("../README.md")]
pub struct ReadmeDoctests;

use std::str::FromStr;

use anyhow::Context;
use chrono::{DateTime, FixedOffset, NaiveDate, NaiveDateTime, NaiveTime, Utc};

/// Parses a `YYYY-MM-DD` date.
pub fn naivedate(s: &str) -> anyhow::Result<NaiveDate> {
  let parsed = match canonical_ymd(s.as_bytes()) {
    Some((year, month, day)) => {
      if let Some(date) = NaiveDate::from_ymd_opt(year, month, day) {
        return Ok(date);
      }
      resolve_date_fields(year, month, day)
    }
    None => NaiveDate::from_str(s),
  };
  parsed.with_context(|| format!("invalid date: {s:?}"))
}

fn resolve_date_fields(year: i32, month: u32, day: u32) -> chrono::ParseResult<NaiveDate> {
  // Reuse Chrono's own diagnostic for already decoded fields.
  let mut parsed = chrono::format::Parsed::new();
  parsed.set_year(i64::from(year))?;
  parsed.set_month(i64::from(month))?;
  parsed.set_day(i64::from(day))?;
  parsed.to_naive_date()
}

fn two_digits(first: u8, second: u8) -> Option<u32> {
  let first = first.wrapping_sub(b'0');
  let second = second.wrapping_sub(b'0');
  (first <= 9 && second <= 9).then_some(u32::from(first) * 10 + u32::from(second))
}

/// Decode the common fixed-width form.
fn canonical_ymd(bytes: &[u8]) -> Option<(i32, u32, u32)> {
  let &[a, b, c, d, b'-', e, f, b'-', g, h] = bytes else {
    return None;
  };
  let year = (two_digits(a, b)? * 100 + two_digits(c, d)?) as i32;
  Some((year, two_digits(e, f)?, two_digits(g, h)?))
}

/// Midnight UTC at the start of `nd`.
pub fn utc_datetime(nd: NaiveDate) -> DateTime<Utc> {
  let ndt: NaiveDateTime = nd.and_time(NaiveTime::MIN);
  DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc)
}

/// Milliseconds since the Unix epoch; 0 when the system clock is set before it.
pub fn current_milliseconds() -> u64 {
  std::time::SystemTime::now()
    .duration_since(std::time::UNIX_EPOCH)
    .map_or(0, |d| d.as_millis() as u64)
}

/// Parses a partial date (`y-2024`, `ym-2024-2`, `yw-2024-5`, `ymd-2024-2-29`).
pub fn partial_date(s: &str) -> anyhow::Result<PartialDate> {
  PartialDate::parse(s)
}

/// Parses a partial date as a `SemanticTime` range.
pub fn semantic_time(s: &str) -> anyhow::Result<SemanticTime> {
  partial_date(s).map(SemanticTime::from_partial)
}

/// Parses an RFC 3339 timestamp, converted to UTC.
pub fn datetime(s: &str) -> anyhow::Result<DateTime<Utc>> {
  if let Some(timestamp) = canonical_datetime(s.as_bytes()) {
    return Ok(timestamp);
  }
  DateTime::parse_from_rfc3339(s)
    .map(Into::into)
    .with_context(|| format!("invalid RFC 3339 timestamp: {s:?}"))
}

/// Parse uppercase, fixed-width timestamps with ordinary whole seconds.
fn canonical_datetime(bytes: &[u8]) -> Option<DateTime<Utc>> {
  let (date, time) = bytes.split_at_checked(10)?;
  let &[b'T', h1, h2, b':', m1, m2, b':', s1, s2, ref zone @ ..] = time else {
    return None;
  };
  let (year, month, day) = canonical_ymd(date)?;
  let utc = NaiveDate::from_ymd_opt(year, month, day)?.and_hms_opt(
    two_digits(h1, h2)?,
    two_digits(m1, m2)?,
    two_digits(s1, s2)?,
  )?;
  let utc = match *zone {
    [b'Z'] => utc,
    [sign @ (b'+' | b'-'), h1, h2, b':', m1, m2] => {
      let hours = two_digits(h1, h2)?;
      let minutes = two_digits(m1, m2)?;
      if minutes >= 60 {
        return None;
      }
      let seconds = (hours * 3600 + minutes * 60) as i32;
      let offset = FixedOffset::east_opt(if sign == b'+' { seconds } else { -seconds })?;
      utc.checked_sub_offset(offset)?
    }
    _ => return None,
  };
  Some(utc.and_utc())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn naivedate_keeps_chrono_parsing_and_diagnostics() {
    for text in [
      "0000-02-29", "1900-02-28", "2000-02-29", "2024-02-29", "9999-12-31",
      "2024-2-9", "-0004-2-29", "+10000-01-01", " 2024-01-01 ", "+262142-12-31",
      "1900-02-29", "2024-02-30", "2024-00-01", "2024-01-00", "2024-13-01",
      "202a-12-07", "2024-0a-01", "2024-01-۰", "2024/01/01", "2024-01-01Z",
    ] {
      match NaiveDate::from_str(text) {
        Ok(expected) => assert_eq!(naivedate(text).unwrap(), expected),
        Err(expected) => {
          let error = naivedate(text).unwrap_err();
          assert_eq!(error.to_string(), format!("invalid date: {text:?}"));
          assert_eq!(error.downcast_ref::<chrono::ParseError>(), Some(&expected));
        }
      }
    }
  }

  #[test]
  fn datetime_keeps_chrono_parsing_and_diagnostics() {
    for text in [
      "2024-02-29T16:30:00+05:30", "2024-02-29T16:30:00Z",
      "2024-02-29T00:00:00+00:00", "2024-02-29T00:00:00-00:00",
      "2024-03-01T00:00:00+00:01", "2024-02-29T23:59:59-00:01",
      "0000-01-01T00:00:00+23:59", "9999-12-31T23:59:59-23:59",
      "0001-01-01T00:00:00Z", "0099-12-31T23:59:59Z",
      "2024-02-29t16:30:00Z", "2024-02-29T16:30:00z", "2024-02-29 16:30:00Z",
      "2024-02-29T16:30:00.1+05:30", "2024-02-29T16:30:00.1234567890Z",
      "2016-12-31T23:59:60Z", "2017-01-01T05:29:60+05:30",
      "2023-02-29T16:30:00Z", "2024-02-29T24:00:00Z", "2024-02-29T16:60:00Z",
      "2024-02-29T16:30:61Z", "2024-02-29T16:30:00+24:00", "2024-02-29T16:30:00-01:60",
      "2024-02-29T16:30:00+0530", "2024-02-29T16:30:00+05:30:00",
      "2024-02-29T16:30:00−05:30", "2024-02-29T16:30:۰Z", "2024-02-29T16:30:00Z ",
      "2024-02-2éT16:30:00Z", "2024-02-29T16:30:00", "",
    ] {
      match DateTime::parse_from_rfc3339(text) {
        Ok(expected) => assert_eq!(datetime(text).unwrap(), expected.with_timezone(&Utc), "{text:?}"),
        Err(expected) => {
          let error = datetime(text).unwrap_err();
          assert_eq!(error.to_string(), format!("invalid RFC 3339 timestamp: {text:?}"));
          assert_eq!(error.downcast_ref::<chrono::ParseError>(), Some(&expected));
        }
      }
    }
  }
}
