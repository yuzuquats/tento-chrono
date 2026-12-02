/** Prepared recurrence workloads shared by the article benchmarks and catalog. */
import rrule from "npm:rrule@2.8.1";
import {
  DateUnit,
  Month,
  NaiveDate,
  naivedate,
  Weekday,
} from "../chrono/mod.ts";

const { RRule, RRuleSet, datetime } = rrule;
const { Filter } = NaiveDate;
const dayMs = 86_400_000;

export function articleWorkloads(years: number) {
  const endYear = 2023 + years;
  const start = naivedate(2024, 1, 1);
  const end = naivedate(endYear, 12, 31);
  const lunchEnd = years === 1 ? naivedate(2024, 3, 31) : end;
  const dtstart = datetime(2024, 1, 1);
  const until = datetime(endYear, 12, 31);
  const dayNumber = (day: Date) => day.getTime() / dayMs;

  const summer = Filter.compose([
    Filter.byMonthOfYear([Month.JUN, Month.JUL, Month.AUG]),
    Filter.byNthWeekday([Weekday.FRI.nth(1)]),
  ]);
  const summerRule = new RRule({
    dtstart,
    until,
    freq: RRule.YEARLY,
    bymonth: [6, 7, 8],
    byweekday: RRule.FR.nth(1),
  }, true);

  const quarters = Filter.compose([
    Filter.byMonthOfYear([Month.MAR, Month.JUN, Month.SEP, Month.DEC]),
    Filter.bySetPos(Filter.byWeekday([Weekday.TUE, Weekday.THU]), [-1]),
  ]);
  const quarterRule = new RRule({
    dtstart: datetime(2024, 3, 1),
    until,
    freq: RRule.MONTHLY,
    interval: 3,
    byweekday: [RRule.TU, RRule.TH],
    bysetpos: -1,
  }, true);

  const lunch = Filter.bySetPos(
    Filter.compose([
      Filter.byWeekday([Weekday.FRI]),
      function* ([day, unit]) {
        if (String(day) !== "2024-03-29") yield [day, unit];
      },
    ]),
    [-1],
  );
  const lunchRule = new RRuleSet(true);
  lunchRule.rrule(
    new RRule({
      dtstart,
      until: years === 1 ? datetime(2024, 3, 31) : until,
      freq: RRule.MONTHLY,
      byweekday: RRule.FR,
    }, true),
  );
  lunchRule.exdate(datetime(2024, 3, 29));

  const dailyRule = new RRule({ dtstart, until, freq: RRule.DAILY }, true);

  return {
    summer: {
      chrono: () =>
        Array.from(
          start.range(DateUnit.years(1), { end, filter: summer }),
          (day) => day.dse,
        ),
      rrule: () => summerRule.all().map(dayNumber),
    },
    quarter: {
      chrono: () =>
        Array.from(
          start.range(DateUnit.years(1), { end, filter: quarters }),
          (day) => day.dse,
        ),
      rrule: () => quarterRule.all().map(dayNumber),
    },
    lunch: {
      chrono: () =>
        Array.from(
          start.range(DateUnit.months(1), {
            end: lunchEnd,
            filter: lunch,
          }),
          (day) => day.dse,
        ),
      rrule: () => {
        // Apply the last-Friday selection to the set of eligible Fridays.
        const result: number[] = [];
        let month = -1;
        for (const day of lunchRule.all()) {
          const key = day.getUTCFullYear() * 12 + day.getUTCMonth();
          if (key !== month) {
            month = key;
            result.push(dayNumber(day));
          } else {
            result[result.length - 1] = dayNumber(day);
          }
        }
        return result;
      },
    },
    daily: {
      chrono: () =>
        Array.from(
          start.range(DateUnit.days(1), {
            end,
            recurLimit: years * 366 + 1,
          }),
          (day) => day.dse,
        ),
      rrule: () => dailyRule.all().map(dayNumber),
    },
  };
}

const rruleWeekdays = [
  RRule.SU,
  RRule.MO,
  RRule.TU,
  RRule.WE,
  RRule.TH,
  RRule.FR,
  RRule.SA,
];
export const weekdays = {
  friday: [5],
  "tue-thu": [2, 4],
  weekend: [0, 6],
  weekdays: [1, 2, 3, 4, 5],
  "all-days": [0, 1, 2, 3, 4, 5, 6],
};
export type WeekdaySelection = keyof typeof weekdays;

export function monthly(
  start: NaiveDate,
  end: NaiveDate,
  interval: number,
  selection: WeekdaySelection,
  positions: number[] | undefined,
) {
  const selected = weekdays[selection];
  const byWeekday = Filter.byWeekday(
    selected.map((index) => Weekday.DOW1[index]),
  );
  const filter = positions == null
    ? byWeekday
    : Filter.bySetPos(byWeekday, positions);
  const options = { end, filter, recurLimit: end.dse - start.dse + 1 };
  const rule = new RRule({
    freq: RRule.MONTHLY,
    dtstart: datetime(start.yr, start.mth, start.day),
    until: datetime(end.yr, end.mth, end.day),
    interval,
    byweekday: selected.map((index) => rruleWeekdays[index]),
    bysetpos: positions,
  }, true);
  const dates = () => start.range(DateUnit.months(interval), options);
  return {
    dates,
    chrono: () => Array.from(dates(), (day) => day.dse),
    rrule: () => rule.all().map((day) => day.getTime() / dayMs),
    raw: {
      chrono: () => Array.from(dates()),
      rrule: () => rule.all(),
    },
  };
}

export function filterWorkloads() {
  const monthlyStart = naivedate(2024, 1, 31);
  const monthlyEnd = naivedate(2123, 12, 15);
  const article = articleWorkloads(100);

  function articleRow(
    id: string,
    label: string,
    lines: string[],
    workload: { chrono: () => number[]; rrule: () => number[] },
    source: "recurrence_bench.ts" | "monthly_permutations.ts",
  ) {
    return {
      id: "filters." + id,
      label,
      rule: lines.join("\n"),
      source,
      chrono: workload.chrono,
      rrule: workload.rrule,
    };
  }

  function recurrenceRow(
    name: keyof typeof article,
    label: string,
    body: string,
    start = "20240101",
    exceptions: string[] = [],
  ) {
    return articleRow(
      name,
      label,
      [
        "DTSTART:" + start + "T000000Z",
        "RRULE:" + body + ";UNTIL=21231231T000000Z",
        ...exceptions,
      ],
      article[name],
      "recurrence_bench.ts",
    );
  }

  function monthlyRow(
    id: string,
    label: string,
    interval: number,
    selection: WeekdaySelection,
    positions?: number[],
  ) {
    const byDay = selection === "all-days"
      ? "MO,TU,WE,TH,FR,SA,SU"
      : weekdays[selection].map((day) => rruleWeekdays[day]).join(",");
    const ruleParts = ["FREQ=MONTHLY"];
    if (interval !== 1) ruleParts.push("INTERVAL=" + interval);
    ruleParts.push("BYDAY=" + byDay);
    if (positions != null) ruleParts.push("BYSETPOS=" + positions.join(","));
    ruleParts.push("UNTIL=21231215T000000Z");
    return articleRow(
      id,
      label,
      ["DTSTART:20240131T000000Z", "RRULE:" + ruleParts.join(";")],
      monthly(monthlyStart, monthlyEnd, interval, selection, positions),
      "monthly_permutations.ts",
    );
  }

  return [
    recurrenceRow(
      "summer",
      "First summer Fridays",
      "FREQ=YEARLY;BYMONTH=6,7,8;BYDAY=1FR",
    ),
    recurrenceRow(
      "quarter",
      "Quarter-end reviews",
      "FREQ=MONTHLY;INTERVAL=3;BYDAY=TU,TH;BYSETPOS=-1",
      "20240301",
    ),
    recurrenceRow(
      "lunch",
      "Lunch with closure",
      "FREQ=MONTHLY;BYDAY=FR",
      "20240101",
      ["EXDATE:20240329T000000Z"],
    ),
    recurrenceRow("daily", "Unfiltered daily", "FREQ=DAILY"),
    monthlyRow("last-friday", "Last Friday", 1, "friday", [-1]),
    monthlyRow("last-tue-thu", "Last Tue or Thu, every 3 months", 3, "tue-thu", [-1]),
    monthlyRow("last-day", "Last day of the month", 1, "all-days", [-1]),
    monthlyRow("first-friday", "First Friday", 1, "friday", [1]),
    monthlyRow(
      "alternate-weekends",
      "First and last weekend day, alternate months",
      2,
      "weekend",
      [1, -1],
    ),
    monthlyRow("penultimate-weekday", "Second-to-last weekday", 1, "weekdays", [-2]),
    monthlyRow("all-days", "All days via monthly filter", 1, "all-days"),
  ];
}
