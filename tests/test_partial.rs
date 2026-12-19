#[cfg(test)]
mod test {
  use boa_engine::js_string;
  use chrono::NaiveDate;
  use tento_chrono::{partial::PartialDate, year_month::YearMonth};
  use tento_chrono_bindings::Runtime;

  #[test]
  pub fn test_year_ctr() {
    let mut rt = Runtime::env_test().expect("couldn't construct runtime");
    for yr in 1970..2050 {
      check_js_partial_date(&mut rt, PartialDate::Y(yr));
    }
  }

  #[test]
  pub fn test_year_month_ctr() {
    let mut rt = Runtime::env_test().expect("couldn't construct runtime");
    for yr in 1970..2050 {
      for mth1 in 1..=12 {
        check_js_partial_date(&mut rt, PartialDate::Ym(YearMonth { yr, mth1 }));
      }
    }
  }

  #[test]
  #[ignore = "takes a long time"]
  pub fn test_year_month_day_ctr() {
    for yr in 1970..2050 {
      let mut rt = Runtime::env_test().expect("couldn't construct runtime");
      for mth1 in 1..=12 {
        for day1 in 1..=31 {
          let Some(nd) = NaiveDate::from_ymd_opt(yr, mth1, day1) else {
            continue;
          };
          check_js_partial_date(&mut rt, PartialDate::Ymd(nd));
        }
      }
    }
  }

  #[test]
  #[ignore = "takes a long time"]
  pub fn test_year_week_ctr() {
    for yr in 1970..2050 {
      let mut rt = Runtime::env_test().expect("couldn't construct runtime");
      for week in 1..=53 {
        let Some(_) = NaiveDate::from_isoywd_opt(yr, week, chrono::Weekday::Mon) else {
          continue;
        };
        check_js_partial_date(&mut rt, PartialDate::Yw { yr, week });
      }
    }
  }

  #[test]
  fn signed_and_zero_year_exchange() {
    let mut rt = Runtime::env_test().expect("runtime");
    let fixture: serde_json::Value =
      serde_json::from_str(include_str!("fixtures/partial-date-wire.json")).unwrap();
    for row in fixture["valid"].as_array().unwrap() {
      let partial = PartialDate::parse(row[0].as_str().unwrap()).unwrap();
      check_js_partial_date(&mut rt, partial);
    }
  }

  fn check_js_partial_date(rt: &mut Runtime, partial: PartialDate) {
    let wire = serde_json::to_string(&partial).unwrap();
    let namespace = rt
      .eval_module(&format!(
        r#"
      import {{ parsePartialDateWire }} from "./units/partial-date-wire.js";
      const value = parsePartialDateWire({wire}).exp();
      export const result = JSON.stringify([value.toString(), value.start.dse, value.end.dse]);
    "#
      ))
      .expect("couldn't run exchange module");
    let result = namespace
      .get(js_string!("result"), &mut rt.context)
      .expect("couldn't get result")
      .to_string(&mut rt.context)
      .expect("couldn't get string")
      .to_std_string_lossy();
    let (text, start, end): (String, i64, i64) = serde_json::from_str(&result).unwrap();
    let exchanged = PartialDate::parse(&text).unwrap();
    let epoch = NaiveDate::from_ymd_opt(1970, 1, 1).unwrap();
    assert_eq!(exchanged, partial, "{wire}");
    assert_eq!(
      start,
      partial
        .start()
        .unwrap()
        .signed_duration_since(epoch)
        .num_days(),
      "{wire}"
    );
    assert_eq!(
      end,
      partial.end().signed_duration_since(epoch).num_days(),
      "{wire}"
    );
  }
}
