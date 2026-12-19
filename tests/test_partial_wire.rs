use chrono::NaiveDate;
use serde::Deserialize;
use tento_chrono::partial::{PartialDate, SemanticTime};

#[derive(Deserialize)]
struct Fixture {
  valid: Vec<(String, (i32, u32, u32), (i32, u32, u32))>,
  invalid: Vec<(String, String)>,
}

#[test]
fn native_wire_fixture_and_serde() {
  let fixture: Fixture =
    serde_json::from_str(include_str!("fixtures/partial-date-wire.json")).unwrap();
  let date = |(y, m, d)| NaiveDate::from_ymd_opt(y, m, d).unwrap();
  for (text, start, end) in fixture.valid {
    let wire = serde_json::to_string(&text).unwrap();
    let value = PartialDate::parse(&text).unwrap_or_else(|e| panic!("{e}"));
    assert_eq!(value.start(), Some(date(start)), "{text}");
    assert_eq!(value.end(), date(end), "{text}");
    assert_eq!(
      serde_json::from_str::<PartialDate>(&wire).unwrap(),
      value,
      "{text}"
    );
    assert_eq!(
      serde_json::from_str::<SemanticTime>(&wire).unwrap(),
      SemanticTime::Range(value.clone()),
      "{text}"
    );
    assert_eq!(
      PartialDate::parse(&value.to_string()).unwrap(),
      value,
      "{text}"
    );
  }
  for (text, field) in fixture.invalid {
    let error = PartialDate::parse(&text).unwrap_err().to_string();
    assert!(error.contains(&format!("{text:?}")), "{error}");
    assert!(error.to_ascii_lowercase().contains(&field), "{error}");
    assert!(
      serde_json::from_str::<PartialDate>(&serde_json::to_string(&text).unwrap()).is_err(),
      "{text:?}"
    );
  }
}

#[test]
fn constructor_errors_keep_signed_inputs() {
  for (month, day, field) in [
    (Some(-2), None, "month -2"),
    (Some(2), Some(-30), "day -30"),
    (None, Some(1), "month missing"),
  ] {
    let error = PartialDate::from_ymdw(2024, month, None, day)
      .unwrap_err()
      .to_string();
    assert!(error.contains(field), "{error}");
  }
}
