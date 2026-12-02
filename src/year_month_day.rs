use std::ops::Coroutine;

use chrono::{Datelike, NaiveDate};

use super::{
  date_unit::{DateUnit, DateUnitType},
  year_month::YearMonth,
};

pub struct YearMonthDay {
  pub yr: i32,
  pub mth1: u32,
  pub day1: u32,
}

impl YearMonthDay {
  pub fn ym(&self) -> YearMonth {
    YearMonth {
      yr: self.yr,
      mth1: self.mth1,
    }
  }

  /// Move by whole months, retaining the original day of month.
  ///
  /// Panics if the resulting year does not fit in an i32.
  pub fn add_months(&self, mths: i32) -> YearMonthDay {
    self.checked_add_months(mths).expect("resulting year must fit in i32")
  }

  fn checked_add_months(&self, mths: i32) -> Option<YearMonthDay> {
    let month0 = i64::from(self.mth1) - 1 + i64::from(mths);
    let year = i64::from(self.yr) + month0.div_euclid(12);
    Some(YearMonthDay {
      yr: i32::try_from(year).ok()?,
      mth1: month0.rem_euclid(12) as u32 + 1,
      day1: self.day1,
    })
  }

  /// `self` moved by `du`. Years and months keep the day of month, even past
  /// the new month's end (Jan 31 + 1 month is Feb 31: a recurrence rule
  /// skips it). Days and weeks step through real dates, so they need `self`
  /// to be one: `None` when it is not, or the result leaves chrono's range.
  #[inline]
  pub fn add(&self, du: &DateUnit) -> Option<YearMonthDay> {
    match du.ty {
      DateUnitType::Years => Some(YearMonthDay {
        yr: self.yr.checked_add(du.value)?,
        mth1: self.mth1,
        day1: self.day1,
      }),
      DateUnitType::Months => self.checked_add_months(du.value),
      DateUnitType::Days => match du.value {
        1 => self.step_day(true),
        -1 => self.step_day(false),
        n => self.add_days(i64::from(n)),
      },
      DateUnitType::Weeks => self.add_days(i64::from(du.value) * 7),
    }
  }

  /// The real date `self` names, if any.
  #[inline]
  pub fn to_nd(&self) -> Option<NaiveDate> {
    NaiveDate::from_ymd_opt(self.yr, self.mth1, self.day1)
  }

  // Stepping the fields avoids converting through a packed NaiveDate
  // only to unpack the result again.
  #[inline]
  fn step_day(&self, forward: bool) -> Option<Self> {
    let Self { yr, mth1, day1 } = *self;
    let min = NaiveDate::MIN.year();
    let max = NaiveDate::MAX.year();
    if !(min..=max).contains(&yr) || mth1 < 1 || mth1 > 12 || day1 < 1 {
      return None;
    }
    if day1 < 28 && (forward || day1 > 1) {
      return Some(Self {
        yr,
        mth1,
        day1: if forward { day1 + 1 } else { day1 - 1 },
      });
    }
    let last_day = month_length(yr, mth1);
    if day1 > last_day {
      return None;
    }
    if forward {
      if day1 < last_day {
        return Some(Self { yr, mth1, day1: day1 + 1 });
      }
      if mth1 < 12 {
        return Some(Self { yr, mth1: mth1 + 1, day1: 1 });
      }
      return (yr < max).then_some(Self { yr: yr + 1, mth1: 1, day1: 1 });
    }
    if day1 > 1 {
      return Some(Self { yr, mth1, day1: day1 - 1 });
    }
    if mth1 > 1 {
      return Some(Self { yr, mth1: mth1 - 1, day1: month_length(yr, mth1 - 1) });
    }
    (yr > min).then_some(Self { yr: yr - 1, mth1: 12, day1: 31 })
  }

  #[inline]
  fn add_days(&self, days: i64) -> Option<YearMonthDay> {
    if (-28..=28).contains(&days) {
      let Self { yr, mth1, day1 } = *self;
      let min = NaiveDate::MIN.year();
      let max = NaiveDate::MAX.year();
      if !(min..=max).contains(&yr) || !(1..=12).contains(&mth1) || day1 < 1 {
        return None;
      }
      let shifted = i64::from(day1) + days;
      if day1 <= 28 && (1..=28).contains(&shifted) {
        return Some(Self { yr, mth1, day1: shifted as u32 });
      }

      let last = month_length(yr, mth1);
      if day1 > last {
        return None;
      }
      if shifted < 1 {
        if mth1 > 1 {
          let mth1 = mth1 - 1;
          let day1 = (i64::from(month_length(yr, mth1)) + shifted) as u32;
          return Some(Self { yr, mth1, day1 });
        }
        let day1 = (31 + shifted) as u32;
        return (yr > min).then_some(Self { yr: yr - 1, mth1: 12, day1 });
      }
      if shifted <= i64::from(last) {
        return Some(Self { yr, mth1, day1: shifted as u32 });
      }
      let day1 = (shifted - i64::from(last)) as u32;
      if mth1 < 12 {
        return Some(Self { yr, mth1: mth1 + 1, day1 });
      }
      return (yr < max).then_some(Self { yr: yr + 1, mth1: 1, day1 });
    }
    let Self { yr, mth1, day1 } = *self;
    let min = NaiveDate::MIN.year();
    let max = NaiveDate::MAX.year();
    if !(min..=max).contains(&yr) || !(1..=12).contains(&mth1) ||
      day1 < 1 || day1 > month_length(yr, mth1) {
      return None;
    }

    // Shift by whole Gregorian cycles to keep the arithmetic nonnegative.
    let bias = (1 - min).div_euclid(400) * 400 + 400;
    let target = i64::from(march_day_number(yr + bias, mth1, day1)) + days;
    let first = i64::from(march_day_number(min + bias, 1, 1));
    let last = i64::from(march_day_number(max + bias, 12, 31));
    if !(first..=last).contains(&target) {
      return None;
    }
    Some(from_march_day_number(target as u32, bias))
  }

  pub fn succ(self, step: DateUnit) -> impl Coroutine<Yield = YearMonthDay, Return = ()> {
    #[coroutine]
    move || {
      let mut curr = self;
      loop {
        let next = curr.add(&step);
        yield curr;
        match next {
          Some(next) => curr = next,
          None => return,
        }
      }
    }
  }
}

// Number days from March 1 in shifted year zero.
#[inline]
fn march_day_number(year: i32, month: u32, day: u32) -> u32 {
  let jan_or_feb = month <= 2;
  let year = (year - i32::from(jan_or_feb)) as u32;
  let month = if jan_or_feb { month + 9 } else { month - 3 };
  let century = year / 100;
  1461 * year / 4 - century + century / 4 + (153 * month + 2) / 5 + day - 1
}

// Neri–Schneider's Gregorian inverse splits the day number into a
// century, a year within the century, and March-based month and day.
#[inline]
fn from_march_day_number(day_number: u32, bias: i32) -> YearMonthDay {
  let n = 4 * day_number + 3;
  let century = n / 146_097;
  let in_century = (n % 146_097) | 3;
  let product = u64::from(in_century) * 2_939_745;
  let year = 100 * century + (product >> 32) as u32;
  let day_of_year = product as u32 / (4 * 2_939_745);

  let month_and_day = 2141 * day_of_year + 197_913;
  let month = month_and_day >> 16;
  let jan_or_feb = month > 12;
  YearMonthDay {
    yr: year as i32 - bias + i32::from(jan_or_feb),
    mth1: if jan_or_feb { month - 12 } else { month },
    day1: (month_and_day & 0xffff) / 2141 + 1,
  }
}

fn month_length(yr: i32, month: u32) -> u32 {
  match month {
    2 => {
      let leap = yr % 4 == 0 && (yr % 100 != 0 || yr % 400 == 0);
      28 + u32::from(leap)
    }
    4 | 6 | 9 | 11 => 30,
    _ => 31,
  }
}
