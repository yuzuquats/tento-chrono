/** Same-fixture output checks, separate from timing workloads.
 * UTC is explicit for civil surrogates; adapter formatting only normalizes wire shape.
 * Reasons are audited gaps, never successful checks.
 */
import * as fns from "npm:date-fns@4.1.0";
import { TZDate, tzOffset } from "npm:@date-fns/tz@1.4.1";
import dayjs from "npm:dayjs@1.11.19";
import utc from "npm:dayjs@1.11.19/plugin/utc.js";
import timezone from "npm:dayjs@1.11.19/plugin/timezone.js";
import isoWeek from "npm:dayjs@1.11.19/plugin/isoWeek.js";
import duration from "npm:dayjs@1.11.19/plugin/duration.js";
import customParseFormat from "npm:dayjs@1.11.19/plugin/customParseFormat.js";
import ICAL from "npm:ical.js@2.2.1";
// @ts-types="npm:@types/luxon@3.7.1"
import {
  DateTime as Luxon,
  Duration as LuxonDuration,
  Interval,
} from "npm:luxon@3.7.2";
import rrule from "npm:rrule@2.8.1";
import { icalLosAngeles } from "./peer_coverage_ical.ts";
dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(isoWeek);
dayjs.extend(duration);
dayjs.extend(customParseFormat);
// All datetime adapters are synchronous; promises add adapter-only latency.
type Run = () => unknown;
type Cell = Run | string;
type Case = { expected: unknown; peers: Record<string, Cell> };
export const datetimeCases: Record<string, Case> = {};
const names = [
  "Date / Intl",
  "Temporal",
  "date-fns",
  "Luxon",
  "Day.js",
  "rrule.js",
  "ical.js",
];
const zone = "America/Los_Angeles";
const day = 86400000;
const leap = "2024-02-29";
const wall = "2024-02-29T09:37:42.123";
const stamp = "2026-05-01T03:00:00.123Z";
const offsetStamp = "2026-05-01T08:30:00.123+05:30";
const epoch = Date.parse(stamp);
const iso = (ms: number) => new Date(ms).toISOString();
const civil = (ms: number) => iso(ms).slice(0, 10);
const trimSeconds = (s: string) =>
  s.replace(".000Z", "Z").replace(".000+", "+").replace(".000-", "-");
const T = Temporal;
function row(id: string, expected: unknown, peers: Record<string, Cell>) {
  const gaps: Record<string, Cell> = Object.fromEntries(
    names.map((name) => [
      name,
      name === "rrule.js"
        ? "rrule.js exposes recurrence rules/sets and JS Date occurrences, no standalone civil, clock, duration, instant, timezone or secondary-calendar API for this operation."
        : name === "ical.js"
        ? "ical.js Time/Duration are RFC5545 calendar values with whole-second precision; no matching operation is supplied for this cell."
        : "No equivalent public primitive for this Chrono representation; details are overridden for applicable operations.",
    ]),
  );
  datetimeCases[id] = { expected, peers: { ...gaps, ...peers } };
}
const js = (s = leap) => new Date(s.length === 10 ? s + "T00:00:00Z" : s);
const lx = (s = leap) => Luxon.fromISO(s, { zone: "utc", setZone: true });
const dj = (s = leap) => dayjs.utc(s);
const pd = (s = leap) => T.PlainDate.from(s);
const pt = () => T.PlainTime.from("09:37:42.123");
const pdt = (s = wall) => T.PlainDateTime.from(s);
const ic = (s = leap) => ICAL.Time.fromString(s, undefined);
const icDate = (s: string, change: (t: ICAL.Time) => void) => {
  const t = ic(s);
  change(t);
  return t.toString();
};
// Date and date-fns run in UTC on the owner; local-field date-fns helpers
// are only admitted when host UTC is verified below.
if (new Date(2024, 1, 29).getTimezoneOffset() !== 0) {
  throw Error(
    "datetime coverage requires TZ=UTC for date-fns local civil APIs",
  );
}
row("civil.construct", leap, {
  "Date / Intl": () => civil(Date.UTC(2024, 1, 29)),
  Temporal: () => new T.PlainDate(2024, 2, 29).toString(),
  "date-fns": () =>
    fns.formatISO(new Date(2024, 1, 29), { representation: "date" }),
  Luxon: () =>
    Luxon.fromObject({ year: 2024, month: 2, day: 29 }, { zone: "utc" })
      .toISODate(),
  "Day.js": () => dayjs.utc("2024-02-29").format("YYYY-MM-DD"),
  "ical.js": () =>
    ICAL.Time.fromData({ year: 2024, month: 2, day: 29, isDate: true })
      .toString(),
});
row("civil.parse", leap, {
  "Date / Intl": () => civil(Date.parse(leap)),
  Temporal: () => pd().toString(),
  "date-fns": () =>
    fns.formatISO(fns.parseISO(leap), { representation: "date" }),
  Luxon: () => lx().toISODate(),
  "Day.js": () => dj().format("YYYY-MM-DD"),
  "ical.js": () => ic().toString(),
});
row("civil.parse-flexible", "2024-02-09", {
  "Date / Intl": () => {
    const [y, m, d] = "2024-2-9".split("-").map(Number);
    return civil(Date.UTC(y, m - 1, d));
  },
  Temporal: () => {
    const [year, month, day] = "2024-2-9".split("-").map(Number);
    return T.PlainDate.from({ year, month, day }).toString();
  },
  "date-fns": () =>
    fns.formatISO(fns.parse("2024-2-9", "yyyy-M-d", new Date(0)), {
      representation: "date",
    }),
  Luxon: () =>
    Luxon.fromFormat("2024-2-9", "yyyy-M-d", { zone: "utc" }).toISODate(),
  "Day.js": () => dayjs.utc("2024-2-9", "YYYY-M-D").format("YYYY-MM-DD"),
  "ical.js": "Time.fromString requires YYYY-MM-DD; no flexible-width parser.",
});
row("civil.reject", true, {
  "Date / Intl": () => {
    const s = "2023-02-29";
    return civil(Date.parse(s)) !== s;
  },
  Temporal: () => {
    try {
      T.PlainDate.from("2023-02-29", { overflow: "reject" });
      return false;
    } catch {
      return true;
    }
  },
  "date-fns": () => !fns.isValid(fns.parseISO("2023-02-29")),
  Luxon: () => !lx("2023-02-29").isValid,
  "Day.js": () => !dayjs.utc("2023-02-29", "YYYY-MM-DD", true).isValid(),
  "ical.js":
    "Time normalizes overflowing dates; strict Gregorian validity rejection is not provided.",
});
row("civil.from-epoch-day", leap, {
  "Date / Intl": () => civil(19782 * day),
  Temporal: () => pd("1970-01-01").add({ days: 19782 }).toString(),
  "date-fns": () =>
    fns.formatISO(fns.addDays(new Date(0), 19782), { representation: "date" }),
  Luxon: () => Luxon.fromMillis(19782 * day, { zone: "utc" }).toISODate(),
  "Day.js": () => dayjs.utc(19782 * day).format("YYYY-MM-DD"),
  "ical.js": () =>
    ICAL.Time.fromJSDate(new Date(19782 * day), true).toString().slice(0, 10),
});
row("civil.epoch-day", 19782, {
  "Date / Intl": () => Date.parse(leap) / day,
  Temporal: () => pd("1970-01-01").until(pd()).days,
  "date-fns": () => fns.differenceInCalendarDays(js(), new Date(0)),
  Luxon: () => lx().toMillis() / day,
  "Day.js": () => dj().valueOf() / day,
  "ical.js": () => ic().toUnixTime() / 86400,
});
row("civil.weekday", 4, {
  "Date / Intl": () => js().getUTCDay(),
  Temporal: () => pd().dayOfWeek,
  "date-fns": () => fns.getISODay(js()),
  Luxon: () => lx().weekday,
  "Day.js": () => dj().isoWeekday(),
  "ical.js": () => ic().dayOfWeek() - 1,
});
// Chrono's observed weekday is a wire object (Sunday=1), not an ISO number.
datetimeCases["civil.weekday"].expected = { dow: 5, label: "Thu" };
for (
  const [name, run] of Object.entries(datetimeCases["civil.weekday"].peers)
) {
  if (typeof run !== "function") continue;
  datetimeCases["civil.weekday"].peers[name] = () => {
    const n = (run() as number) % 7;
    return {
      dow: n + 1,
      label: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][n],
    };
  };
}
row("civil.iso-week", 53, {
  "Date / Intl": () => {
    const d = js("2020-12-31");
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    return Math.ceil(((+d - Date.UTC(d.getUTCFullYear(), 0, 1)) / day + 1) / 7);
  },
  Temporal: () => pd("2020-12-31").weekOfYear,
  "date-fns": () => fns.getISOWeek(js("2020-12-31")),
  Luxon: () => lx("2020-12-31").weekNumber,
  "Day.js": () => dj("2020-12-31").isoWeek(),
  "ical.js": () => ic("2020-12-31").weekNumber(ICAL.Time.MONDAY),
});
row("civil.iso-week-start", "2019-12-30", {
  "Date / Intl": () => {
    const d = js("2020-01-04");
    d.setUTCDate(4 - ((d.getUTCDay() + 6) % 7));
    return civil(+d);
  },
  Temporal: () => {
    const d = pd("2020-01-04");
    return d.subtract({ days: d.dayOfWeek - 1 }).toString();
  },
  "date-fns": () => civil(+fns.startOfISOWeekYear(js("2020-06-01"))),
  Luxon: () =>
    Luxon.fromObject({ weekYear: 2020, weekNumber: 1, weekday: 1 }, {
      zone: "utc",
    }).toISODate(),
  "Day.js": () => dj("2020-01-04").startOf("isoWeek").format("YYYY-MM-DD"),
  "ical.js": () => {
    const d = ic("2020-01-04");
    d.adjust(-(d.dayOfWeek() + 5) % 7, 0, 0, 0);
    return d.toString();
  },
});
row("civil.month-delta", 1, {
  "Date / Intl": () => {
    const a = js(), b = js("2024-01-31");
    return (a.getUTCFullYear() - b.getUTCFullYear()) * 12 + a.getUTCMonth() -
      b.getUTCMonth();
  },
  Temporal: () =>
    T.PlainYearMonth.from("2024-01").until(
      T.PlainYearMonth.from(leap.slice(0, 7)),
    ).months,
  "date-fns": () => fns.differenceInCalendarMonths(js(), js("2024-01-31")),
  Luxon: () => lx().diff(lx("2024-01-31"), "months").months,
  "Day.js": () => dj().diff(dj("2024-01-31"), "month"),
  "ical.js":
    "No calendar-month difference primitive; subtractDate yields fixed day/second duration.",
});
row("civil.format", leap, {
  "Date / Intl": () => civil(+js()),
  Temporal: () => pd().toString(),
  "date-fns": () => fns.formatISO(js(), { representation: "date" }),
  Luxon: () => lx().toISODate(),
  "Day.js": () => dj().format("YYYY-MM-DD"),
  "ical.js": () => ic().toString(),
});
for (
  const [id, n, out] of [["civil.add-days", 1, "2024-03-01"], [
    "civil.add-weeks",
    14,
    "2024-03-14",
  ]] as const
) {
  row(id, out, {
    "Date / Intl": () => civil(+js() + n * day),
    Temporal: () => pd().add({ days: n }).toString(),
    "date-fns": () => civil(+fns.addDays(js(), n)),
    Luxon: () => lx().plus({ days: n }).toISODate(),
    "Day.js": () => dj().add(n, "day").format("YYYY-MM-DD"),
    "ical.js": () => icDate(leap, (t) => t.adjust(n, 0, 0, 0)),
  });
}
row(
  "civil.step-month",
  "2024-02-31",
  Object.fromEntries(names.map((n) => [
    n,
    n === "rrule.js"
      ? "Recurrence generation skips invalid month dates; it cannot preserve an invalid February 31 civil anchor."
      : "Chrono preserves the day-31 anchor as invalid February 31; peer date arithmetic normalizes, clamps, rejects or skips it. A valid date result is not equivalent.",
  ])),
);
row("civil.subtract-month", "2023-12-31", {
  "Date / Intl": () => {
    const d = js("2024-01-31");
    d.setUTCMonth(d.getUTCMonth() - 1);
    return civil(+d);
  },
  Temporal: () => pd("2024-01-31").subtract({ months: 1 }).toString(),
  "date-fns": () => civil(+fns.subMonths(js("2024-01-31"), 1)),
  Luxon: () => lx("2024-01-31").minus({ months: 1 }).toISODate(),
  "Day.js": () => dj("2024-01-31").subtract(1, "month").format("YYYY-MM-DD"),
  "ical.js": () =>
    icDate("2024-01-31", (t) => {
      t.month -= 1;
    }),
});
row("civil.day-difference", 29, {
  "Date / Intl": () => (+js() - +js("2024-01-31")) / day,
  Temporal: () => pd("2024-01-31").until(pd()).days,
  "date-fns": () => fns.differenceInCalendarDays(js(), js("2024-01-31")),
  Luxon: () => lx().diff(lx("2024-01-31"), "days").days,
  "Day.js": () => dj().diff(dj("2024-01-31"), "day"),
  "ical.js": () => ic().subtractDate(ic("2024-01-31")).toSeconds() / 86400,
});
row("clock.parse", 34662000, {
  "Date / Intl": () => Date.parse("1970-01-01T09:37:42Z"),
  Temporal: () =>
    T.PlainTime.from("09:37:42").since("00:00").total("milliseconds"),
  "date-fns": () => +fns.parse("09:37:42", "HH:mm:ss", new Date(0)),
  Luxon: () => lx("1970-01-01T09:37:42").toMillis(),
  "Day.js": () => dj("1970-01-01T09:37:42").valueOf(),
  "ical.js": () =>
    ICAL.Time.fromString("1970-01-01T09:37:42Z", undefined).toUnixTime() * 1000,
});
row("clock.format", "09:37:42.123", {
  "Date / Intl": () => iso(Date.parse(wall + "Z")).slice(11, 23),
  Temporal: () => pt().toString(),
  "date-fns": () => fns.format(js(wall + "Z"), "HH:mm:ss.SSS"),
  Luxon: () => lx(wall).toFormat("HH:mm:ss.SSS"),
  "Day.js": () => dj(wall).format("HH:mm:ss.SSS"),
  "ical.js":
    "RFC5545 Time has whole seconds and cannot preserve the .123 milliseconds.",
});
row("clock.round", "09:30:00", {
  "Date / Intl": () =>
    iso(Math.floor(Date.parse(wall + "Z") / 900000) * 900000).slice(11, 19),
  Temporal: () =>
    pt().round({
      smallestUnit: "minute",
      roundingIncrement: 15,
      roundingMode: "floor",
    }).toString(),
  "date-fns": () =>
    fns.format(
      fns.roundToNearestMinutes(js(wall + "Z"), {
        nearestTo: 15,
        roundingMethod: "floor",
      }),
      "HH:mm:ss",
    ),
  Luxon: () =>
    lx(wall).set({
      minute: Math.floor(lx(wall).minute / 15) * 15,
      second: 0,
      millisecond: 0,
    }).toFormat(
      "HH:mm:ss",
    ),
  "Day.js": () =>
    dj(wall).minute(Math.floor(dj(wall).minute() / 15) * 15).second(0)
      .millisecond(0).format("HH:mm:ss"),
  "ical.js": () => {
    const t = ic("2024-02-29T09:37:42");
    t.minute = Math.floor(t.minute / 15) * 15;
    t.second = 0;
    return t.toString().slice(11);
  },
});
row("clock.add", "10:07:42.123", {
  "Date / Intl": () => iso(Date.parse(wall + "Z") + 1800000).slice(11, 23),
  Temporal: () => pt().add({ minutes: 30 }).toString(),
  "date-fns": () =>
    fns.format(fns.addMinutes(js(wall + "Z"), 30), "HH:mm:ss.SSS"),
  Luxon: () => lx(wall).plus({ minutes: 30 }).toFormat("HH:mm:ss.SSS"),
  "Day.js": () => dj(wall).add(30, "minute").format("HH:mm:ss.SSS"),
  "ical.js":
    "Time/Duration arithmetic loses the fixture's .123 millisecond fraction.",
});
row("clock.datetime-parse", wall, {
  "Date / Intl": () => iso(Date.parse(wall + "Z")).slice(0, -1),
  Temporal: () => pdt().toString(),
  "date-fns": () => fns.format(fns.parseISO(wall), "yyyy-MM-dd'T'HH:mm:ss.SSS"),
  Luxon: () => lx(wall).toISO({ includeOffset: false }),
  "Day.js": () => dj(wall).format("YYYY-MM-DDTHH:mm:ss.SSS"),
  "ical.js":
    "RFC5545 parser does not accept fractional seconds from this wall-time fixture.",
});
row("clock.datetime-format", "20240229T093742Z", {
  "Date / Intl": () =>
    iso(Date.parse(wall + "Z")).replace(/[-:]/g, "").slice(0, 15) + "Z",
  Temporal: () =>
    pdt().toString({ smallestUnit: "second" }).replace(/[-:]/g, "") + "Z",
  "date-fns": () => fns.format(js(wall + "Z"), "yyyyMMdd'T'HHmmss'Z'"),
  Luxon: () => lx(wall).toFormat("yyyyMMdd'T'HHmmss'Z'"),
  "Day.js": () => dj(wall).format("YYYYMMDDTHHmmss[Z]"),
  "ical.js": () => ic(wall.slice(0, 19) + "Z").toICALString(),
});
for (
  const [id, input, unit, out] of [
    [
      "clock.month-clamp",
      "2024-01-31T09:37:42.123",
      "month",
      "2024-02-29T09:37:42.123",
    ],
    ["clock.leap-year-clamp", wall, "year", "2025-02-28T09:37:42.123"],
    ["clock.roll-midnight", wall, "hour", "2024-03-01T01:37:42.123"],
  ] as const
) {
  const amount = unit === "hour" ? 16 : 1;
  row(id, out, {
    "Date / Intl": () => {
      const d = js(input + "Z");
      if (unit === "hour") d.setUTCHours(d.getUTCHours() + amount);
      else {
        const anchor = d.getUTCDate();
        d.setUTCDate(1);
        if (unit === "month") d.setUTCMonth(d.getUTCMonth() + 1);
        else d.setUTCFullYear(d.getUTCFullYear() + 1);
        const last = new Date(
          Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
        ).getUTCDate();
        d.setUTCDate(Math.min(anchor, last));
      }
      return iso(+d).slice(0, -1);
    },
    Temporal: () =>
      pdt(input).add(
        unit === "month"
          ? { months: 1 }
          : unit === "year"
          ? { years: 1 }
          : { hours: 16 },
      ).toString(),
    "date-fns": () =>
      fns.format(
        unit === "month"
          ? fns.addMonths(js(input + "Z"), 1)
          : unit === "year"
          ? fns.addYears(js(input + "Z"), 1)
          : fns.addHours(js(input + "Z"), 16),
        "yyyy-MM-dd'T'HH:mm:ss.SSS",
      ),
    Luxon: () =>
      lx(input).plus(
        unit === "month"
          ? { months: 1 }
          : unit === "year"
          ? { years: 1 }
          : { hours: 16 },
      ).toISO({ includeOffset: false }),
    "Day.js": () =>
      dj(input).add(amount, unit).format("YYYY-MM-DDTHH:mm:ss.SSS"),
    "ical.js":
      "Whole-second Time arithmetic cannot retain fixture milliseconds; month/year normalization also differs from clamping.",
  });
}
row("clock.duration-build", 5400000, {
  "Date / Intl": "Date and Intl have no duration construction API.",
  Temporal: () =>
    T.Duration.from({ hours: 1, minutes: 30 }).total("milliseconds"),
  "date-fns": () => fns.milliseconds({ hours: 1, minutes: 30 }),
  Luxon: () =>
    LuxonDuration.fromObject({ hours: 1, minutes: 30 }).as("milliseconds"),
  "Day.js": () => dayjs.duration({ hours: 1, minutes: 30 }).asMilliseconds(),
  "ical.js": () => ICAL.Duration.fromString("PT1H30M").toSeconds() * 1000,
});
row("clock.duration-add", 5445000, {
  "Date / Intl": "Date and Intl have no duration addition API.",
  Temporal: () =>
    T.Duration.from({ hours: 1, minutes: 30 }).add({ seconds: 45 }).total(
      "milliseconds",
    ),
  "date-fns": () =>
    fns.milliseconds({ hours: 1, minutes: 30 }) +
    fns.milliseconds({ seconds: 45 }),
  Luxon: () =>
    LuxonDuration.fromObject({ hours: 1, minutes: 30 }).plus({ seconds: 45 })
      .as("milliseconds"),
  "Day.js": () =>
    dayjs.duration({ hours: 1, minutes: 30 }).add(45, "seconds")
      .asMilliseconds(),
  "ical.js": () =>
    ICAL.Duration.fromSeconds(
      ICAL.Duration.fromString("PT1H30M").toSeconds() + 45,
    ).toSeconds() * 1000,
});
row("clock.relative-past", "3h", {
  "Date / Intl": () =>
    Math.floor(
      ((Date.UTC(2024, 1, 29) + 10800000) - Date.UTC(2024, 1, 29)) / 3600000,
    ) + "h",
  Temporal: () =>
    T.Instant.fromEpochMilliseconds(Date.UTC(2024, 1, 29)).until(
      T.Instant.fromEpochMilliseconds(Date.UTC(2024, 1, 29) + 10800000),
    ).total("hours") + "h",
  "date-fns": () =>
    fns.differenceInHours(new Date(Date.UTC(2024, 1, 29) + 10800000), js()) +
    "h",
  Luxon: () => LuxonDuration.fromMillis(10800000).toFormat("h'h'"),
  "Day.js": () => dayjs.duration(10800000).format("H[h]"),
  "ical.js": () => ICAL.Duration.fromSeconds(10800).hours + "h",
});
row("clock.relative-future", "14m 32s", {
  "Date / Intl": () => {
    const delta = (Date.UTC(2024, 1, 29) + 872000) - Date.UTC(2024, 1, 29);
    return Math.floor(delta / 60000) + "m " + Math.floor(delta / 1000) % 60 +
      "s";
  },
  Temporal: () => {
    const d = T.Instant.fromEpochMilliseconds(Date.UTC(2024, 1, 29)).until(
      T.Instant.fromEpochMilliseconds(Date.UTC(2024, 1, 29) + 872000),
      { largestUnit: "minutes" },
    );
    return d.minutes + "m " + d.seconds + "s";
  },
  "date-fns": () => {
    const seconds = fns.differenceInSeconds(
      new Date(Date.UTC(2024, 1, 29) + 872000),
      js(),
    );
    return Math.floor(seconds / 60) + "m " + seconds % 60 + "s";
  },
  Luxon: () => LuxonDuration.fromMillis(872000).toFormat("m'm' s's'"),
  "Day.js": () => dayjs.duration(872000).format("m[m] s[s]"),
  "ical.js": () => {
    const d = ICAL.Duration.fromSeconds(872);
    return d.minutes + "m " + d.seconds + "s";
  },
});
const parsePeers = (texts: string[]): Record<string, Cell> => ({
  "Date / Intl": () => texts.map(Date.parse),
  Temporal: () => texts.map((s) => T.Instant.from(s).epochMilliseconds),
  "date-fns": () => texts.map((s) => +fns.parseISO(s)),
  Luxon: () => texts.map((s) => lx(s).toMillis()),
  "Day.js": () => texts.map((s) => dayjs(s).valueOf()),
  "ical.js":
    "RFC5545 Time does not parse RFC3339 millisecond/offset inputs without lossy conversion.",
});
for (const size of [64, 256]) {
  const inputs = Array.from(
    { length: size },
    (_, i) => iso(Date.UTC(2026, 0, 1, 0, 0, i, 123)),
  );
  row("instant.parse-" + size, inputs.map(Date.parse), parsePeers(inputs));
}
row("instant.parse-offset", epoch, {
  "Date / Intl": () => Date.parse(offsetStamp),
  Temporal: () => T.Instant.from(offsetStamp).epochMilliseconds,
  "date-fns": () => +fns.parseISO(offsetStamp),
  Luxon: () => lx(offsetStamp).toMillis(),
  "Day.js": () => dayjs(offsetStamp).valueOf(),
  "ical.js":
    "RFC5545 Time does not parse RFC3339 millisecond/offset inputs without lossy conversion.",
});
row("instant.reject", true, {
  "Date / Intl": () => Number.isNaN(Date.parse("2026-05-01T24:01:00Z")),
  Temporal: () => {
    try {
      T.Instant.from("2026-05-01T24:01:00Z");
      return false;
    } catch {
      return true;
    }
  },
  "date-fns": () => !fns.isValid(fns.parseISO("2026-05-01T24:01:00Z")),
  Luxon: () => !lx("2026-05-01T24:01:00Z").isValid,
  "Day.js": () => !dayjs("2026-05-01T24:01:00Z").isValid(),
  "ical.js":
    "Time parser is RFC5545 rather than strict RFC3339; invalid fields may normalize.",
});
row("instant.from-epoch", stamp, {
  "Date / Intl": () => iso(epoch),
  Temporal: () =>
    T.Instant.fromEpochMilliseconds(epoch).toString({
      fractionalSecondDigits: 3,
    }),
  "date-fns": () =>
    fns.format(fns.fromUnixTime(epoch / 1000), "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"),
  Luxon: () => Luxon.fromMillis(epoch, { zone: "utc" }).toISO(),
  "Day.js": () => dayjs.utc(epoch).toISOString(),
  "ical.js":
    "Time.fromUnixTime cannot represent the .123 millisecond fraction.",
});
row("instant.format-offset", offsetStamp, {
  "Date / Intl": () => {
    const offset = 330;
    const local = iso(Date.parse(offsetStamp) + offset * 60000);
    return local.slice(0, -1) + "+05:30";
  },
  Temporal: () =>
    T.Instant.from(offsetStamp).toZonedDateTimeISO("+05:30").toString({
      fractionalSecondDigits: 3,
      timeZoneName: "never",
      calendarName: "never",
    }),
  "date-fns":
    "Date does not retain the parsed offset; formatISO omits millisecond fractions. Retaining +05:30 requires extra offset state or another timezone package.",
  Luxon: () => lx(offsetStamp).toISO(),
  "Day.js": () =>
    dayjs.utc(Date.parse(offsetStamp)).utcOffset(330).format(
      "YYYY-MM-DDTHH:mm:ss.SSSZ",
    ),
  "ical.js":
    "Time has whole seconds and cannot preserve .123 in RFC3339 formatting.",
});
row("instant.to-utc", stamp, {
  "Date / Intl": () => iso(Date.parse(offsetStamp)),
  Temporal: () =>
    T.Instant.from(offsetStamp).toString({ fractionalSecondDigits: 3 }),
  "date-fns": () =>
    fns.format(fns.parseISO(offsetStamp), "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"),
  Luxon: () => lx(offsetStamp).toUTC().toISO(),
  "Day.js": () => dayjs(offsetStamp).utc().toISOString(),
});
row("instant.add", "2026-05-01T03:30:00.123Z", {
  "Date / Intl": () => iso(epoch + 1800000),
  Temporal: () =>
    T.Instant.from(stamp).add({ minutes: 30 }).toString({
      fractionalSecondDigits: 3,
    }),
  "date-fns": () => iso(+fns.addMinutes(js(stamp), 30)),
  Luxon: () => lx(stamp).plus({ minutes: 30 }).toISO(),
  "Day.js": () => dj(stamp).add(30, "minute").toISOString(),
});
row("instant.round", "2026-05-01T03:00:00Z", {
  "Date / Intl": () => trimSeconds(iso(Math.floor(epoch / 1000) * 1000)),
  Temporal: () =>
    T.Instant.from(stamp).round({
      smallestUnit: "second",
      roundingMode: "floor",
    }).toString(),
  "date-fns": () => trimSeconds(iso(+fns.startOfSecond(js(stamp)))),
  Luxon: () =>
    lx(stamp).startOf("second").toISO({ suppressMilliseconds: true }),
  "Day.js": () => trimSeconds(dj(stamp).startOf("second").toISOString()),
});
row("instant.difference", 0, {
  "Date / Intl": () => Date.parse(stamp) - Date.parse(offsetStamp),
  Temporal: () =>
    T.Instant.from(stamp).since(T.Instant.from(offsetStamp)).total(
      "milliseconds",
    ),
  "date-fns": () => fns.differenceInMilliseconds(js(stamp), js(offsetStamp)),
  Luxon: () => lx(stamp).diff(lx(offsetStamp)).toMillis(),
  "Day.js": () => dayjs(stamp).diff(dayjs(offsetStamp)),
});
row("instant.js-date", epoch, {
  "Date / Intl": () => new Date(offsetStamp).getTime(),
  Temporal: () =>
    new Date(T.Instant.from(offsetStamp).epochMilliseconds).getTime(),
  "date-fns": () => fns.parseISO(offsetStamp).getTime(),
  Luxon: () => lx(offsetStamp).toJSDate().getTime(),
  "Day.js": () => dayjs(offsetStamp).toDate().getTime(),
});
// Tagged keys are translated at the boundary; parsing/arithmetic/field reads
// still use each peer. This is output coverage, not a claim of native wire support.
const partialGap =
  "rrule.js has recurrence rules/sets but no standalone partial-date or semantic-key parser; its occurrence dates do not represent partial precision.";
for (
  const [id, expected] of [
    ["partial.parse", "ym-2024-2"],
    ["partial.parse-iso-week", "2020-12-28"],
    ["partial.range", ["2024-02-01", "2024-03-01"]],
    ["partial.add", "ym-2024-3"],
    [
      "partial.subdivide",
      Array.from({ length: 29 }, (_, i) => "ymd-2024-2-" + (i + 1)),
    ],
    ["partial.semantic", "ymd-2024-2-29"],
    ["partial.semantic-instant", stamp],
    ["partial.semantic-read", "ymd-2026-5-1"],
  ] as [string, unknown][]
) row(id, expected, Object.fromEntries(names.map((n) => [n, partialGap])));

type CivilAdapter = {
  fields: (s: string) => number[];
  addMonth: (s: string) => string;
  addDay: (s: string, n: number) => string;
  monthDays: (s: string) => number;
  isoWeek: (year: number, week: number) => string;
};
const adapters: Record<string, CivilAdapter> = {
  "Date / Intl": {
    fields: (s) => {
      const d = js(s);
      return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
    },
    addMonth: (s) => {
      const d = js(s);
      d.setUTCMonth(d.getUTCMonth() + 1);
      return civil(+d);
    },
    addDay: (s, n) => civil(+js(s) + n * day),
    monthDays: (s) => {
      const d = js(s);
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))
        .getUTCDate();
    },
    isoWeek: (year, week) => {
      const d = new Date(Date.UTC(year, 0, 4));
      d.setUTCDate(4 - (d.getUTCDay() + 6) % 7 + (week - 1) * 7);
      return civil(+d);
    },
  },
  Temporal: {
    fields: (s) => {
      const d = pd(s);
      return [d.year, d.month, d.day];
    },
    addMonth: (s) => pd(s).add({ months: 1 }).toString(),
    addDay: (s, n) => pd(s).add({ days: n }).toString(),
    monthDays: (s) => pd(s).daysInMonth,
    isoWeek: (year, week) => {
      const d = pd(year + "-01-04");
      return d.add({ days: 1 - d.dayOfWeek + (week - 1) * 7 }).toString();
    },
  },
  "date-fns": {
    fields: (s) => {
      const d = fns.parseISO(s);
      return [fns.getYear(d), fns.getMonth(d) + 1, fns.getDate(d)];
    },
    addMonth: (s) => civil(+fns.addMonths(js(s), 1)),
    addDay: (s, n) => civil(+fns.addDays(js(s), n)),
    monthDays: (s) => fns.getDaysInMonth(js(s)),
    isoWeek: (year, week) =>
      civil(
        +fns.addWeeks(fns.startOfISOWeekYear(new Date(year, 5, 1)), week - 1),
      ),
  },
  Luxon: {
    fields: (s) => {
      const d = lx(s);
      return [d.year, d.month, d.day];
    },
    addMonth: (s) => lx(s).plus({ months: 1 }).toISODate()!,
    addDay: (s, n) => lx(s).plus({ days: n }).toISODate()!,
    monthDays: (s) => lx(s).daysInMonth!,
    isoWeek: (year, week) =>
      Luxon.fromObject({ weekYear: year, weekNumber: week, weekday: 1 }, {
        zone: "utc",
      }).toISODate()!,
  },
  "Day.js": {
    fields: (s) => {
      const d = dj(s);
      return [d.year(), d.month() + 1, d.date()];
    },
    addMonth: (s) => dj(s).add(1, "month").format("YYYY-MM-DD"),
    addDay: (s, n) => dj(s).add(n, "day").format("YYYY-MM-DD"),
    monthDays: (s) => dj(s).daysInMonth(),
    isoWeek: (year, week) =>
      dj(year + "-01-04").startOf("isoWeek").add(week - 1, "week").format(
        "YYYY-MM-DD",
      ),
  },
  "ical.js": {
    fields: (s) => {
      const d = ic(s);
      return [d.year, d.month, d.day];
    },
    addMonth: (s) =>
      icDate(s, (t) => {
        t.month += 1;
      }),
    addDay: (s, n) => icDate(s, (t) => t.adjust(n, 0, 0, 0)),
    monthDays: (s) => {
      const t = ic(s);
      return ICAL.Time.daysInMonth(t.month, t.year);
    },
    isoWeek: (year, week) => {
      const d = ic(year + "-01-04");
      d.adjust(-((d.dayOfWeek() + 5) % 7) + (week - 1) * 7, 0, 0, 0);
      return d.toString();
    },
  },
};
const keyDate = (key: string) => {
  const [, year, month, date = "1"] = key.split("-");
  return year + "-" + month.padStart(2, "0") + "-" + date.padStart(2, "0");
};
for (const [name, a] of Object.entries(adapters)) {
  datetimeCases["partial.parse"].peers[name] = () => {
    const [y, m] = a.fields(keyDate("ym-2024-2"));
    return "ym-" + y + "-" + m;
  };
  datetimeCases["partial.parse-iso-week"].peers[name] = () => {
    const [, y, w] = "yw-2020-53".split("-");
    return a.isoWeek(+y, +w);
  };
  datetimeCases["partial.range"].peers[name] = () => {
    const start = keyDate("ym-2024-2");
    return [start, a.addMonth(start)];
  };
  datetimeCases["partial.add"].peers[name] = () => {
    const [y, m] = a.fields(a.addMonth(keyDate("ym-2024-2")));
    return "ym-" + y + "-" + m;
  };
  datetimeCases["partial.subdivide"].peers[name] = () => {
    const start = keyDate("ym-2024-2");
    return Array.from({ length: a.monthDays(start) }, (_, i) => {
      const [y, m, d] = a.fields(a.addDay(start, i));
      return "ymd-" + y + "-" + m + "-" + d;
    });
  };
  datetimeCases["partial.semantic"].peers[name] = () => {
    const [y, m, d] = a.fields(keyDate("ymd-2024-02-29"));
    return "ymd-" + y + "-" + m + "-" + d;
  };
  datetimeCases["partial.semantic-read"].peers[name] = () => {
    const [y, m, d] = a.fields(stamp.slice(0, 10));
    return "ymd-" + y + "-" + m + "-" + d;
  };
}
datetimeCases["partial.semantic-instant"].peers = {
  ...datetimeCases["instant.to-utc"].peers,
};
const span = Array.from(
  { length: 30 },
  (_, i) => civil(Date.UTC(2024, 0, 31 + i)),
);
const yearDates = Array.from(
  { length: 365 },
  (_, i) => civil(Date.UTC(2026, 0, 1 + i)),
);
row("range.contains", true, {
  "Date / Intl": () => +js() >= +js("2024-01-31") && +js() < +js("2024-03-01"),
  Temporal: () =>
    T.PlainDate.compare(pd(), pd("2024-01-31")) >= 0 &&
    T.PlainDate.compare(pd(), pd("2024-03-01")) < 0,
  "date-fns": () =>
    fns.isWithinInterval(js(), {
      start: js("2024-01-31"),
      end: js("2024-03-01"),
    }) && +js() !== +js("2024-03-01"),
  Luxon: () =>
    Interval.fromDateTimes(lx("2024-01-31"), lx("2024-03-01")).contains(lx()),
  "Day.js": () =>
    dj().valueOf() >= dj("2024-01-31").valueOf() &&
    dj().valueOf() < dj("2024-03-01").valueOf(),
});
function dailyRange(start: string, count: number): Record<string, Cell> {
  return {
    "Date / Intl": () =>
      Array.from(
        { length: count },
        (_, i) => civil(Date.parse(start) + i * day),
      ),
    Temporal: () =>
      Array.from(
        { length: count },
        (_, i) => pd(start).add({ days: i }).toString(),
      ),
    "date-fns": () =>
      fns.eachDayOfInterval({
        start: js(start),
        end: fns.addDays(js(start), count - 1),
      }).map((d) => fns.formatISO(d, { representation: "date" })),
    Luxon: () =>
      Array.from(
        { length: count },
        (_, i) => lx(start).plus({ days: i }).toISODate(),
      ),
    "Day.js": () =>
      Array.from(
        { length: count },
        (_, i) => dj(start).add(i, "day").format("YYYY-MM-DD"),
      ),
    "rrule.js": () =>
      new rrule.RRule({ freq: rrule.RRule.DAILY, dtstart: js(start), count })
        .all().map((d) => civil(+d)),
    "ical.js": () => {
      const iter = ICAL.Recur.fromString("FREQ=DAILY;COUNT=" + count).iterator(
        ic(start),
      );
      const out = [];
      for (let v = iter.next(); v; v = iter.next()) out.push(v.toString());
      return out;
    },
  };
}
row("range.days-fresh", span, dailyRange("2024-01-31", 30));
row("range.days-cached", span, {
  "Date / Intl":
    "Date has no cached date-range collection; the fresh enumeration is checked separately.",
  Temporal:
    "Temporal has no cached date-range collection; fresh enumeration is checked separately.",
  "date-fns":
    "eachDayOfInterval constructs a new array; no range cache primitive.",
  Luxon:
    "Interval.splitBy constructs fresh intervals; no cached civil-date array.",
  "Day.js": "No cached date-range primitive.",
  "rrule.js": (() => {
    // Cache construction and population are setup, as for memoized peers.
    const r = new rrule.RRule({
      freq: rrule.RRule.DAILY,
      dtstart: js("2024-01-31"),
      count: 30,
    });
    r.all();
    return () => r.all().map((d) => civil(+d));
  })(),
  "ical.js":
    "Recur iterator is stateful and does not expose a cached range array.",
});
row("range.instant-duration", 3600000, {
  "Date / Intl": () =>
    Date.parse("2024-02-29T10:00:00Z") - Date.parse("2024-02-29T09:00:00Z"),
  Temporal: () =>
    T.Instant.from("2024-02-29T09:00:00Z").until(
      T.Instant.from("2024-02-29T10:00:00Z"),
    ).total("milliseconds"),
  "date-fns": () =>
    fns.differenceInMilliseconds(
      js("2024-02-29T10:00:00Z"),
      js("2024-02-29T09:00:00Z"),
    ),
  Luxon: () =>
    Interval.fromDateTimes(
      lx("2024-02-29T09:00:00Z"),
      lx("2024-02-29T10:00:00Z"),
    ).length("milliseconds"),
  "Day.js": () => dj("2024-02-29T10:00:00Z").diff(dj("2024-02-29T09:00:00Z")),
  "ical.js": () =>
    ic("2024-02-29T10:00:00Z").subtractDate(ic("2024-02-29T09:00:00Z"))
      .toSeconds() * 1000,
});
row("range.every-day", yearDates, dailyRange("2026-01-01", 365));
const weekdays = ["02", "05", "09", "12", "16", "19", "23", "26", "30"].map(
  (d) => "2026-01-" + d,
);
const fridays = [
  "01-30",
  "02-27",
  "03-27",
  "04-24",
  "05-29",
  "06-26",
  "07-31",
  "08-28",
  "09-25",
  "10-30",
  "11-27",
  "12-25",
].map((d) => "2026-" + d);
const weekdaysPeers = dailyRange("2026-01-01", 31);
for (const n of names) {
  const run = weekdaysPeers[n];
  if (typeof run === "function") {
    weekdaysPeers[n] = () =>
      (run() as string[]).filter((s) => [1, 5].includes(js(s).getUTCDay()));
  }
}
weekdaysPeers["rrule.js"] = () =>
  new rrule.RRule({
    freq: rrule.RRule.DAILY,
    dtstart: js("2026-01-01"),
    until: js("2026-01-31"),
    byweekday: [rrule.RRule.MO, rrule.RRule.FR],
  }).all().map((d) => civil(+d));
row("range.filter-weekdays", weekdays, weekdaysPeers);
const fridayPeers: Record<string, Cell> = {};
for (const n of ["Date / Intl", "Temporal", "date-fns", "Luxon", "Day.js"]) {
  const run = dailyRange("2026-01-01", 365)[n] as Run;
  fridayPeers[n] = () => {
    const dates = (run() as string[]).filter((s) => js(s).getUTCDay() === 5);
    return dates.filter((s, i) =>
      !dates[i + 1] || dates[i + 1].slice(0, 7) !== s.slice(0, 7)
    );
  };
}
fridayPeers["rrule.js"] = () =>
  new rrule.RRule({
    freq: rrule.RRule.MONTHLY,
    dtstart: js("2026-01-01"),
    count: 12,
    byweekday: [rrule.RRule.FR],
    bysetpos: -1,
  }).all().map((d) => civil(+d));
fridayPeers["ical.js"] = () => {
  // The source range starts Jan 1; an iCalendar DTSTART must match its
  // RRULE. Derive the first eligible last Friday instead of treating the
  // arbitrary range lower bound as a recurrence occurrence.
  const first = ic("2026-01-01");
  first.day = ICAL.Time.daysInMonth(first.month, first.year);
  first.adjust(-((first.dayOfWeek() - ICAL.Time.FRIDAY + 7) % 7), 0, 0, 0);
  const i = ICAL.Recur.fromString("FREQ=MONTHLY;COUNT=12;BYDAY=FR;BYSETPOS=-1")
    .iterator(first);
  const out = [];
  for (let d = i.next(); d; d = i.next()) out.push(d.toString());
  return out;
};
row("range.filter-last-friday", fridays, fridayPeers);
const summer = "2026-07-10T16:00:00Z";
const folds = ["2026-11-01T08:30:00Z", "2026-11-01T09:30:00Z"];
const projected = ["2026-11-01T01:30:00-07:00", "2026-11-01T01:30:00-08:00"];
const zdt = (s: string) => T.Instant.from(s).toZonedDateTimeISO(zone);
const zs = (z: Temporal.ZonedDateTime) =>
  z.toString({ timeZoneName: "never", calendarName: "never" });
function intlProject(s: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  }).formatToParts(js(s));
  const get = (k: string) => parts.find((p) => p.type === k)!.value;
  return get("year") + "-" + get("month") + "-" + get("day") + "T" +
    get("hour") + ":" + get("minute") + ":" + get("second") +
    get("timeZoneName").replace("GMT", "");
}
const icalProject = (instant: string) =>
  ic(instant).convertToZone(icalLosAngeles);
function icalWall(wall: string) {
  const time = ic(wall);
  time.zone = icalLosAngeles;
  return time;
}
function icalWithOffset(time: ICAL.Time) {
  const offset = time.utcOffset();
  const minutes = Math.floor(Math.abs(offset) / 60);
  return time.toString() + (offset < 0 ? "-" : "+") +
    String(Math.floor(minutes / 60)).padStart(2, "0") + ":" +
    String(minutes % 60).padStart(2, "0");
}
const project = (s: string): Record<string, Cell> => ({
  "Date / Intl": () => intlProject(s),
  Temporal: () => zs(zdt(s)),
  "date-fns":
    "@date-fns/tz tzOffset provides offsets only; no named-zone wall formatter imported at this peer pin. Date/Intl projection is checked separately.",
  Luxon: () => Luxon.fromISO(s, { zone }).toISO({ suppressMilliseconds: true }),
  "Day.js": () => dayjs(s).tz(zone).format("YYYY-MM-DDTHH:mm:ssZ"),
  "ical.js": () => icalWithOffset(icalProject(s)),
});
row("timezone.offset", -420, {
  "Date / Intl": () => {
    const label = new Intl.DateTimeFormat("en", {
      timeZone: zone,
      timeZoneName: "shortOffset",
    }).formatToParts(js(summer)).find((p) => p.type === "timeZoneName")!
      .value;
    return Number(label.slice(3)) * 60;
  },
  Temporal: () => zdt(summer).offsetNanoseconds / 60e9,
  "date-fns": () => tzOffset(zone, js(summer)),
  Luxon: () => Luxon.fromISO(summer, { zone }).offset,
  "Day.js": () => dayjs(summer).tz(zone).utcOffset(),
  "ical.js": () => icalProject(summer).utcOffset() / 60,
});
row("timezone.project", "2026-07-10T09:00:00-07:00", project(summer));
row(
  "timezone.project-fold",
  projected,
  Object.fromEntries(
    Object.entries(project(folds[0])).map((
      [n, v],
    ) => [
      n,
      typeof v === "function"
        ? (() => {
          const runs = folds.map((s) => project(s)[n] as Run);
          return () => runs.map((run) => run());
        })()
        : v,
    ]),
  ),
);
row("timezone.wall-fold", projected[1], {
  "Date / Intl":
    "Intl projects instants; it has no inverse wall-time resolver or later-fold policy.",
  Temporal: () =>
    zs(
      T.ZonedDateTime.from("2026-11-01T01:30:00[" + zone + "]", {
        disambiguation: "later",
      }),
    ),
  "date-fns":
    "tzOffset is instant-to-offset only, with no wall-time disambiguation API.",
  Luxon: () =>
    Luxon.fromISO("2026-11-01T01:30:00", { zone }).getPossibleOffsets().sort((
      a,
      b,
    ) => a.toMillis() - b.toMillis()).at(-1)!.toISO({
      suppressMilliseconds: true,
    }),
  "Day.js":
    "timezone plugin has no explicit later/earlier disambiguation option; its ambiguous parse depends on the current zone offset.",
  "ical.js": () => icalWithOffset(icalWall("2026-11-01T01:30:00")),
});
row("timezone.rfc-fold", projected[0], {
  "Date / Intl": "Intl has no inverse wall-time resolver.",
  Temporal: () =>
    zs(
      T.ZonedDateTime.from("2026-11-01T01:30:00[" + zone + "]", {
        disambiguation: "earlier",
      }),
    ),
  "date-fns": "tzOffset cannot resolve wall times.",
  Luxon: () =>
    Luxon.fromISO("2026-11-01T01:30:00", { zone }).getPossibleOffsets().sort((
      a,
      b,
    ) => a.toMillis() - b.toMillis())[0].toISO({ suppressMilliseconds: true }),
  "Day.js": "No explicit first-fold resolution option.",
  "ical.js": () => icalWithOffset(icalWall("2026-11-01T01:30:00")),
});
row("timezone.rfc-gap", Date.UTC(2026, 2, 8, 10, 30), {
  "Date / Intl": "Intl has no inverse wall-time resolver.",
  Temporal: () =>
    T.ZonedDateTime.from("2026-03-08T02:30:00[" + zone + "]", {
      disambiguation: "compatible",
    }).epochMilliseconds,
  "date-fns": "tzOffset cannot resolve nonexistent wall times.",
  Luxon: () => Luxon.fromISO("2026-03-08T02:30:00", { zone }).toMillis(),
  "Day.js": () => dayjs.tz("2026-03-08T02:30:00", zone).valueOf(),
  "ical.js": () => icalWall("2026-03-08T02:30:00").toUnixTime() * 1_000,
});
row("timezone.region-from-instant", projected[0], project(folds[0]));
row("timezone.fold-range", 3600000, {
  "Date / Intl": () => Date.parse(folds[1]) - Date.parse(folds[0]),
  Temporal: () => zdt(folds[0]).until(zdt(folds[1])).total("milliseconds"),
  "date-fns": () => fns.differenceInMilliseconds(js(folds[1]), js(folds[0])),
  Luxon: () =>
    Interval.fromDateTimes(
      Luxon.fromISO(folds[0], { zone }),
      Luxon.fromISO(folds[1], { zone }),
    ).length("milliseconds"),
  "Day.js": () => dayjs(folds[1]).tz(zone).diff(dayjs(folds[0]).tz(zone)),
  "ical.js": () =>
    (icalProject(folds[1]).toUnixTime() - icalProject(folds[0]).toUnixTime()) *
    1_000,
});
row("timezone.day-fragments", 90000000, {
  "Date / Intl":
    "Intl has no day-boundary inverse resolver or region fragment API.",
  Temporal: () => {
    const start = T.ZonedDateTime.from("2026-11-01T00:00:00[" + zone + "]");
    return start.until(start.add({ days: 1 })).total("milliseconds");
  },
  "date-fns": "tzOffset does not resolve named-zone day boundaries.",
  Luxon: () => {
    const start = Luxon.fromISO("2026-11-01", { zone });
    return start.plus({ days: 1 }).diff(start).toMillis();
  },
  "Day.js":
    "Timezone arithmetic retains an offset across DST; no region fragments primitive.",
  "ical.js": () =>
    (icalWall("2026-11-02T00:00:00").toUnixTime() -
      icalWall("2026-11-01T00:00:00").toUnixTime()) * 1_000,
});
for (const id of ["timezone.get", "timezone.parse-name"]) {
  row(id, zone, {
    "Date / Intl": () =>
      new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions()
        .timeZone,
    Temporal: () =>
      T.ZonedDateTime.from("2026-07-10T09:00:00[" + zone + "]").timeZoneId,
    "date-fns": () => {
      const n = tzOffset(zone, js(summer));
      if (!Number.isFinite(n)) throw Error("invalid zone");
      return zone;
    },
    Luxon: () => Luxon.fromISO(summer, { zone }).zoneName,
    "Day.js": () => {
      const d = dayjs(summer).tz(zone);
      if (!d.isValid()) throw Error("invalid zone");
      return zone;
    },
    "ical.js": () => ICAL.TimezoneService.get(zone).tzid,
  });
}
function calendarFields(s: string, calendar: string): number[] {
  const parts = new Intl.DateTimeFormat("en-u-ca-" + calendar + "-nu-latn", {
    timeZone: "UTC",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(js(s));
  const n = (k: string) => Number(parts.find((p) => p.type === k)!.value);
  return [
    n(calendar === "chinese" ? "relatedYear" : "year"),
    n("month"),
    n("day"),
  ];
}
for (
  const [id, s, cal, expected] of [
    ["calendar.chinese", "2024-02-10", "chinese", [2024, 1, 1]],
    ["calendar.hebrew", "2024-04-23", "hebrew", 15],
    ["calendar.islamic", "2024-07-07", "islamic-tbla", [1446, 1, 1]],
    ["calendar.persian", "2024-03-20", "persian", [1403, 1, 1]],
    ["calendar.ethiopian", "2024-09-11", "ethiopic", [2017, 1, 1]],
    ["calendar.indian", "2024-03-21", "indian", [1946, 1, 1]],
    ["calendar.thai", "2024-01-01", "buddhist", 2567],
  ] as const
) {
  row(id, expected, {
    "Date / Intl": () => {
      if (cal === "hebrew") {
        return +new Intl.DateTimeFormat("en-u-ca-hebrew", {
          timeZone: "UTC",
          day: "numeric",
        }).format(js(s));
      }
      const f = calendarFields(s, cal);
      return cal === "buddhist" ? f[0] : f;
    },
    Temporal: () => {
      const d = pd(s).withCalendar(cal);
      return cal === "hebrew"
        ? d.day
        : cal === "buddhist"
        ? d.year
        : [d.year, d.month, d.day];
    },
    "date-fns": "date-fns@4.1.0 operates on Gregorian JS Date fields; no " +
      cal + " conversion API.",
    Luxon: () => {
      const d = lx(s).reconfigure({
        outputCalendar: cal,
        numberingSystem: "latn",
        locale: "en",
      });
      if (cal === "hebrew") return +d.toFormat("d");
      if (cal === "buddhist") return +d.toFormat("yyyy");
      const parts = d.toLocaleParts({
        year: "numeric",
        month: "numeric",
        day: "numeric",
      });
      const num = (k: string) =>
        Number(parts.find((p) => (p.type as string) === k)!.value);
      return [
        num(cal === "chinese" ? "relatedYear" : "year"),
        num("month"),
        num("day"),
      ];
    },
    "Day.js": cal === "buddhist"
      ? "BuddhistEra formatting plugin is available but not enabled in the pinned baseline; Gregorian year+543 is a trivial composition."
      : "Day.js core/plugins at this pin have no " + cal +
        " calendar conversion.",
    "rrule.js":
      "rrule.js recurrence calendars are Gregorian; no secondary-calendar converter.",
    "ical.js": "RFC5545 Time is Gregorian; no " + cal + " calendar conversion.",
  });
}
datetimeCases["calendar.thai"].peers["Day.js"] = () =>
  dj("2024-01-01").year() + 543;

// Additional direct compositions. Fixed-offset formatting retains the input's
// explicit offset as adapter state; it does not infer a named region.
datetimeCases["instant.format-offset"].peers["date-fns"] = () => {
  const parsed = fns.parseISO(offsetStamp);
  const sign = offsetStamp.slice(-6, -5) === "-" ? -1 : 1;
  const minutes = sign *
    (+offsetStamp.slice(-5, -3) * 60 + +offsetStamp.slice(-2));
  return fns.format(
    fns.addMinutes(parsed, minutes),
    "yyyy-MM-dd'T'HH:mm:ss.SSS",
  ) + offsetStamp.slice(-6);
};
function dateFnsProject(s: string) {
  const parsed = fns.parseISO(s);
  const offset = tzOffset(zone, parsed);
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  return fns.format(fns.addMinutes(parsed, offset), "yyyy-MM-dd'T'HH:mm:ss") +
    sign + String(Math.floor(abs / 60)).padStart(2, "0") + ":" +
    String(abs % 60).padStart(2, "0");
}
datetimeCases["timezone.project"].peers["date-fns"] = () =>
  dateFnsProject(summer);
datetimeCases["timezone.project-fold"].peers["date-fns"] = () =>
  folds.map(dateFnsProject);
datetimeCases["timezone.region-from-instant"].peers["date-fns"] = () =>
  dateFnsProject(folds[0]);
datetimeCases["timezone.day-fragments"].peers["Day.js"] = () => {
  // Resolve each boundary independently; add(1,"day") alone retains the old offset.
  const start = dayjs.tz("2026-11-01T00:00:00", zone);
  const end = dayjs.tz("2026-11-02T00:00:00", zone);
  return end.diff(start);
};
// For peers without a range cache, memoization is application-side. This
// validates the cached result, with no claim about library cache performance.
// TZDate (same @date-fns/tz pin) supplies the inverse resolver omitted by
// tzOffset itself. Its default fold choice is earlier, with no later policy.
datetimeCases["timezone.rfc-fold"].peers["date-fns"] = () =>
  new TZDate(2026, 10, 1, 1, 30, 0, zone).toISOString().replace(".000", "");
datetimeCases["timezone.rfc-gap"].peers["date-fns"] = () =>
  +new TZDate(2026, 2, 8, 2, 30, 0, zone);
datetimeCases["timezone.day-fragments"].peers["date-fns"] = () =>
  fns.differenceInMilliseconds(
    new TZDate(2026, 10, 2, 0, 0, 0, zone),
    new TZDate(2026, 10, 1, 0, 0, 0, zone),
  );
datetimeCases["timezone.wall-fold"].peers["date-fns"] =
  "TZDate defaults to the earlier fold occurrence and exposes no explicit later-fold disambiguation policy.";

// Buddhist year numbering is a fixed era shift on the Gregorian year.
datetimeCases["calendar.thai"].peers["date-fns"] = () =>
  fns.getYear(js("2024-01-01")) + 543;
datetimeCases["calendar.thai"].peers["ical.js"] = () =>
  ic("2024-01-01").year + 543;

// Composed ical.js adapters: parsing flexible fields and detecting normalization
// are boundary work, as in the Date adapter. No invalid Time is retained.
datetimeCases["civil.parse-flexible"].peers["ical.js"] = () => {
  const [year, month, day] = "2024-2-9".split("-").map(Number);
  return ICAL.Time.fromData({ year, month, day, isDate: true }).toString();
};
datetimeCases["civil.reject"].peers["ical.js"] = () => {
  const input = "2023-02-29";
  return ic(input).toString() !== input;
};
// Calendar-month delta is composed from public Gregorian fields, rather than
// interpreting a fixed-day duration as months.
datetimeCases["civil.month-delta"].peers["ical.js"] = () => {
  const a = ic(leap), b = ic("2024-01-31");
  return (a.year - b.year) * 12 + a.month - b.month;
};
datetimeCases["range.contains"].peers["ical.js"] = () => {
  const value = ic(leap);
  return value.compare(ic("2024-01-31")) >= 0 &&
    value.compare(ic("2024-03-01")) < 0;
};
// This operation explicitly floors to whole seconds. Discarding the fraction
// is its requested rounding, unlike the precision-preserving instant cases.
datetimeCases["instant.round"].peers["ical.js"] = () =>
  ic(stamp.replace(/\.\d+Z$/, "Z")).toString();

// Timing-only application-side anchor state; raw direct parity stays above.
// Preparation matches Chrono's pre-parsed jan31. Timed calls perform peer
// month arithmetic and serialize its year/month with the retained source day.
const anchorInput = "2024-01-31";
const anchorDay = Number(anchorInput.slice(8));
const monthInput = anchorInput.slice(0, 7) + "-01";
const anchorJs = js(monthInput);
const anchorYm = T.PlainYearMonth.from(anchorInput.slice(0, 7));
const anchorLuxon = lx(monthInput);
const anchorDayjs = dj(monthInput);
const anchorIcal = ic(monthInput);
const withAnchor = (month: string) =>
  month.slice(0, 7) + "-" + String(anchorDay).padStart(2, "0");
export const profiledDatetimeCases: Record<string, Case> = {
  ...datetimeCases,
  "civil.step-month": {
    ...datetimeCases["civil.step-month"],
    peers: {
      ...datetimeCases["civil.step-month"].peers,
      "Date / Intl": () => {
        const shifted = new Date(+anchorJs);
        shifted.setUTCMonth(shifted.getUTCMonth() + 1);
        return withAnchor(shifted.toISOString());
      },
      Temporal: () => withAnchor(anchorYm.add({ months: 1 }).toString()),
      "date-fns": () =>
        withAnchor(fns.formatISO(fns.addMonths(anchorJs, 1), {
          representation: "date",
        })),
      Luxon: () => withAnchor(anchorLuxon.plus({ months: 1 }).toISODate()!),
      "Day.js": () =>
        withAnchor(anchorDayjs.add(1, "month").format("YYYY-MM-DD")),
      "ical.js": () => {
        const shifted = anchorIcal.clone();
        shifted.month += 1;
        return withAnchor(shifted.toString());
      },
    },
  },
};
