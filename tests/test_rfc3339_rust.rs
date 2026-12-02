use anyhow::anyhow;
use boa_engine::js_string;
use tento_chrono_bindings::Runtime;

#[test]
fn historical_typescript_rfc3339_round_trips_through_rust() -> anyhow::Result<()> {
  // Use Monrovia's recorded offset so the Boa runtime needs no timezone data.
  let mut rt = Runtime::env_test()?;
  let output = rt.eval_module(
    r#"
      import { DateTime } from "./datetime.js";
      import { LogicalTimezone } from "./timezone.js";
      const utc = DateTime.fromRfc3339("1960-06-01T12:00:00.123Z").exp();
      const local = DateTime.fromMse(utc.mse, LogicalTimezone.parse("-00:44:30"));
      export const wire = local.rfc3339();
      export const epoch = local.mse;
    "#,
  )?;
  let wire = output
    .get(js_string!("wire"), &mut rt.context)
    .map_err(|e| anyhow!("could not read TypeScript timestamp: {e:?}"))?
    .as_string()
    .ok_or_else(|| anyhow!("expected a TypeScript timestamp string"))?
    .to_std_string()?;
  let epoch = output
    .get(js_string!("epoch"), &mut rt.context)
    .map_err(|e| anyhow!("could not read TypeScript epoch: {e:?}"))?
    .as_number()
    .ok_or_else(|| anyhow!("expected a TypeScript epoch in milliseconds"))?;

  let parsed = tento_chrono::datetime(&wire)?;
  assert_eq!(wire, "1960-06-01T11:16:00.123-00:44");
  assert_eq!(parsed.timestamp_millis() as f64, epoch);
  Ok(())
}

#[test]
fn typescript_rfc3339_year_bounds_round_trip_through_rust() -> anyhow::Result<()> {
  let mut rt = Runtime::env_test()?;
  let output = rt.eval_module(
    r#"
      import { DateTime } from "./datetime.js";
      const lower = DateTime.fromRfc3339("0000-01-01T00:00:00.123-00:00:31").exp();
      const upper = DateTime.fromRfc3339("9999-12-31T23:59:59.123+00:00:30").exp();
      const nearLower = DateTime.fromRfc3339("0000-01-01T12:00:00+23:59:59").exp();
      const nearUpper = DateTime.fromRfc3339("9999-12-31T12:00:00-23:59:59").exp();
      export const nearLowerWire = nearLower.rfc3339();
      export const nearUpperWire = nearUpper.rfc3339();
      export const nearLowerEpoch = nearLower.mse;
      export const nearUpperEpoch = nearUpper.mse;
      export const lowerWire = lower.rfc3339();
      export const upperWire = upper.rfc3339();
      export const lowerEpoch = lower.mse;
      export const upperEpoch = upper.mse;
    "#,
  )?;
  for (wire_key, epoch_key) in [
    (js_string!("lowerWire"), js_string!("lowerEpoch")),
    (js_string!("nearLowerWire"), js_string!("nearLowerEpoch")),
    (js_string!("nearUpperWire"), js_string!("nearUpperEpoch")),
    (js_string!("upperWire"), js_string!("upperEpoch")),
  ] {
    let wire = output
      .get(wire_key, &mut rt.context)
      .map_err(|e| anyhow!("could not read TypeScript timestamp: {e:?}"))?
      .as_string()
      .ok_or_else(|| anyhow!("expected a TypeScript timestamp string"))?
      .to_std_string()?;
    let epoch = output
      .get(epoch_key, &mut rt.context)
      .map_err(|e| anyhow!("could not read TypeScript epoch: {e:?}"))?
      .as_number()
      .ok_or_else(|| anyhow!("expected a TypeScript epoch in milliseconds"))?;

    let parsed = tento_chrono::datetime(&wire)
      .map_err(|e| anyhow!("Rust could not parse TypeScript timestamp {wire}: {e}"))?;
    assert_eq!(parsed.timestamp_millis() as f64, epoch, "{wire}");
  }
  Ok(())
}
