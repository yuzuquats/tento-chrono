import { assertEquals, assertExists } from "@std/assert";
import { naivedate, naivedatetime, Weekday } from "../chrono/mod.ts";
import { NaiveTime } from "../chrono/naive-time.ts";
import { IsoDate } from "../chrono/recurrence/iso-date.ts";
import { parseScalarRule, RRule } from "../chrono/recurrence/rrule.ts";

// Test serialize/deserialize
function test_google_serde(google_rrule: string) {
  const des = RRule.parse(google_rrule).exp();
  const ser = des.toString();
  assertEquals(google_rrule, ser);
}

Deno.test({
  name: "rrule/parse",
  fn() {
    const rule = "RRULE:FREQ=WEEKLY;WKST=WE";
    const rrule = RRule.parse(rule).exp();
    assertEquals(rule, rrule.toString());
  },
});

Deno.test("scalar rule parsing preserves general resolution and caller-owned lists", () => {
  for (const prefix of ["", "RRULE:"]) {
    for (const suffix of ["", ";COUNT=5", ";INTERVAL=04;COUNT=7", ";COUNT=2;INTERVAL=10", ";COUNT=+5", ";INTERVAL="]) {
      const line = prefix + "FREQ=WEEKLY" + suffix;
      const rule = parseScalarRule(line)!;
      const reference = RRule.Raw.parse(line).resolve().exp();
      assertEquals(rule.inner, reference.inner);
      assertEquals(rule.parameterOrder, reference.parameterOrder);
      assertEquals(rule.toString(), reference.toString());
    }
  }
  for (const suffix of [";", ";COUNT=1=2", ";COUNT=3;COUNT=3", ";BYDAY=MO", ";interval=1"]) {
    assertEquals(parseScalarRule("FREQ=DAILY" + suffix), undefined);
  }
  for (const count of ["0", "-1", "+5", "1.5", "", "9007199254740992"]) {
    assertEquals(parseScalarRule("FREQ=DAILY;COUNT=" + count, true), undefined);
  }
  const first = RRule.parse("FREQ=DAILY;COUNT=5").exp();
  const second = RRule.parse("FREQ=DAILY;COUNT=5").exp();
  first.parameterOrder!.reverse();
  first.rdateLines.push("RDATE:20260101");
  first.exdateLines.push("EXDATE:20260102");
  first.exdates.push(IsoDate.parse("20260103").exp());
  assertEquals(second.toRecurrenceArray(), ["RRULE:FREQ=DAILY;COUNT=5"]);
});

Deno.test("rrule/serialize reads the current scalar values and parameter order", () => {
  const rule = RRule.parse("FREQ=DAILY;COUNT=5").exp();
  const options = rule.inner.options!;
  const order = rule.parameterOrder!;
  options.count = 0;
  assertEquals(rule.toString(), "RRULE:FREQ=DAILY;COUNT=0");

  rule.inner.freq = "weekly";
  options.interval = 2;
  order[1] = "INTERVAL";
  assertEquals(rule.toString(), "RRULE:FREQ=WEEKLY;INTERVAL=2");

  order.push("INTERVAL", "COUNT");
  assertEquals(rule.toString(), "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=0");
});

Deno.test("rrule/serialize reads an accessor-backed frequency once on the general path", () => {
  let reads = 0;
  const rule = new RRule({
    get freq() {
      return ++reads === 1 ? "daily" : "weekly";
    },
  }, ["FREQ", "BYDAY"]);
  assertEquals(new Proxy(rule, {}).toString(), "RRULE:FREQ=DAILY");
  assertEquals(reads, 1);
});

Deno.test("rrule/serialize observes changes to the order during evaluation", () => {
  const order = ["FREQ", "COUNT"];
  const rule = new RRule({
    freq: "daily",
    options: {
      get count() {
        if (order.length === 2) order.push("INTERVAL");
        return 5;
      },
      interval: 2,
    },
  }, order);
  assertEquals(rule.toString(), "RRULE:FREQ=DAILY;COUNT=5;INTERVAL=2");

  const indexedOrder = ["FREQ", "BYDAY"];
  let reads = 0;
  Object.defineProperty(indexedOrder, 1, {
    get: () => ++reads === 1 ? "BYDAY" : "COUNT",
  });
  const indexedRule = new RRule({
    freq: "daily",
    options: { count: 5 },
  }, indexedOrder);
  assertEquals(indexedRule.toString(), "RRULE:FREQ=DAILY");
  assertEquals(reads, 1);
});

Deno.test({
  name: "rrule/interval=0",
  fn() {
    [
      "RRULE:FREQ=YEARLY;INTERVAL=0;BYSETPOS=1;BYDAY=MO",
      "RRULE:FREQ=MONTHLY;INTERVAL=0;BYSETPOS=1;BYDAY=MO",
      "RRULE:FREQ=DAILY;INTERVAL=0;BYSETPOS=1;BYDAY=MO",
      "RRULE:FREQ=HOURLY;INTERVAL=0;BYSETPOS=1;BYDAY=MO",
      "RRULE:FREQ=MINUTELY;INTERVAL=0;BYSETPOS=1;BYDAY=MO",
      "RRULE:FREQ=SECONDLY;INTERVAL=0;BYSETPOS=1;BYDAY=MO",
    ].map((s) => {
      const rrule = RRule.parse(s).exp();
      assertEquals(rrule.toString(), s);
    });
  },
});

Deno.test({
  name: "rrule/options/deserialize",
  fn() {
    {
      const rrule = RRule.parse("FREQ=WEEKLY;UNTIL=20100101T000000Z").exp();
      assertEquals(rrule.inner.freq, "weekly");
      const until = rrule.inner.options?.until;
      assertExists(until);
      assertEquals(until.extend(), naivedatetime(2010, 1, 1));
    }

    {
      const rrule = RRule.parse("FREQ=WEEKLY;UNTIL=20100101").exp();
      assertEquals(rrule.inner.freq, "weekly");
      const until = rrule.inner.options?.until;
      assertExists(until);
      assertEquals(until.extend(), naivedatetime(2010, 1, 1));
    }
  },
});

Deno.test({
  name: "rrule/options/serialize",
  fn() {
    assertEquals(
      new RRule({
        freq: "weekly",
        options: {
          until: new IsoDate(naivedate(2010, 1, 1), NaiveTime.ZERO, "Z"),
        },
      }).toString(),
      "RRULE:FREQ=WEEKLY;UNTIL=20100101T000000Z",
    );
  },
});

Deno.test({
  name: "rrule/serde/weekly,cnt,byday",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;COUNT=20;BYDAY=MO";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,cnt,byday-tu",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;COUNT=20;BYDAY=TU";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,cnt,byday-th",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;COUNT=20;BYDAY=TH";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,until,byday-fr",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;UNTIL=20220617T065959Z;BYDAY=FR";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/monthly,until,bymonthday",
  fn() {
    const rrule = "RRULE:FREQ=MONTHLY;UNTIL=20190419;BYMONTHDAY=20";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,until,byday-mo,we",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;UNTIL=20140813T230000Z;BYDAY=MO,WE";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,until,byday-all-days",
  fn() {
    const rrule =
      "RRULE:FREQ=WEEKLY;UNTIL=20150209T043000Z;BYDAY=SU,MO,TU,WE,TH,FR,SA";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,until",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;UNTIL=20190507T065959Z";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,until,byday-su",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;UNTIL=20190616T065959Z;BYDAY=SU";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,until-simple",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;UNTIL=20240116T045959Z";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,wkst-mo,until,byday-su",
  fn() {
    const rrule = "RRULE:FREQ=WEEKLY;WKST=MO;UNTIL=20190617T065959Z;BYDAY=SU";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,wkst-mo,until,byday-fr,tu",
  fn() {
    const rrule =
      "RRULE:FREQ=WEEKLY;WKST=MO;UNTIL=20200601T065959Z;BYDAY=FR,TU";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,wkst-mo,until,interval,byday-fr,we",
  fn() {
    const rrule =
      "RRULE:FREQ=WEEKLY;WKST=MO;UNTIL=20210120T075959Z;INTERVAL=12;BYDAY=FR,WE";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/weekly,wkst-su,until,interval,byday-mo",
  fn() {
    const rrule =
      "RRULE:FREQ=WEEKLY;WKST=SU;UNTIL=20220627T065959Z;INTERVAL=2;BYDAY=MO";
    test_google_serde(rrule);
  },
});

Deno.test({
  name: "rrule/serde/yearly",
  fn() {
    const rrule = "RRULE:FREQ=YEARLY";
    test_google_serde(rrule);
  },
});

Deno.test("rrule serializer follows updated parameter order and values", () => {
  const order = ["COUNT", "FREQ", "COUNT", "INTERVAL"];
  const options = { count: 2, interval: 3 };
  const rule = new RRule({ freq: "daily", options }, order);
  assertEquals(rule.toString(), "RRULE:FREQ=DAILY;COUNT=2;INTERVAL=3");

  // Long custom orders also keep the first occurrence of a parameter.
  order.splice(0, order.length, ...Array(16).fill("INTERVAL"), "COUNT", "FREQ");
  options.count = 4;
  assertEquals(rule.toString(), "RRULE:FREQ=DAILY;INTERVAL=3;COUNT=4");

  order.splice(0, order.length, "COUNT");
  assertEquals(rule.toString(), "RRULE:COUNT=4");
  order.length = 0;
  assertEquals(rule.toString(), "");
});

Deno.test("rrule serializer reads ordinal selectors after consuming plain selectors", () => {
  let plainConsumed = false;
  const byday = [Weekday.MON];
  byday.map = (callback) => {
    const mapped = [callback(Weekday.MON, 0, byday)];
    Object.defineProperty(mapped, Symbol.iterator, {
      *value() {
        yield mapped[0];
        plainConsumed = true;
      },
    });
    return mapped;
  };

  const options = {
    byday,
    get bynthday() {
      return plainConsumed ? [{ n: -1, weekday: Weekday.FRI }] : undefined;
    },
  };
  const rule = new RRule({ freq: "monthly", options }, ["FREQ", "BYDAY"]);
  assertEquals(rule.toString(), "RRULE:FREQ=MONTHLY;BYDAY=MO,-1FR");
});

Deno.test("typed rule constructors cover each frequency and preserve selector inputs", () => {
  const days = [Weekday.MON, Weekday.FRI];
  const minutes = [0, 30];
  const weekly = RRule.weekly({ interval: 2, byDay: days, weekStart: Weekday.SUN });
  const hourly = RRule.hourly({ count: 4, byMinute: minutes });
  days.pop();
  minutes.push(45);
  assertEquals(weekly.toString(), "RRULE:FREQ=WEEKLY;WKST=SU;INTERVAL=2;BYDAY=MO,FR");
  assertEquals(weekly.toReadableDisplay(), "Every 2 weeks on Monday and Friday");
  assertEquals(hourly.toString(), "RRULE:FREQ=HOURLY;COUNT=4;BYMINUTE=0,30");
  assertEquals(RRule.monthly({ byDay: [Weekday.MON.nth(2)] }).toReadableDisplay(), "Monthly on the 2nd Monday");
  assertEquals(RRule.yearly({ byMonth: [3], byMonthDay: [-1] }).toString(), "RRULE:FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=-1");
  assertEquals(RRule.minutely({ bySecond: [5] }).toString(), "RRULE:FREQ=MINUTELY;BYSECOND=5");
  assertEquals(RRule.secondly().toString(), "RRULE:FREQ=SECONDLY");
  const date = naivedate(2026, 3, 1);
  const wall = naivedatetime(2026, 3, 1, 9);
  assertEquals(RRule.daily({ until: date }).toString(), "RRULE:FREQ=DAILY;UNTIL=20260301");
  assertEquals(RRule.daily({ until: wall }).toString(), "RRULE:FREQ=DAILY;UNTIL=20260301T090000");
  assertEquals(RRule.daily({ until: wall.asUtc() }).toString(), "RRULE:FREQ=DAILY;UNTIL=20260301T090000Z");
  // @ts-expect-error Reader-specific controls are not rule constructor options.
  RRule.daily({ googlePositiveWeeklyPositions: true });
});
