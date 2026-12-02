// The Graph reader's input snapshot, which `GraphRecurrence.make` copies
// before its first suspension.
import type { GraphRecurrenceOptions, GraphRecurringMaster } from "./graph.ts";

/**
 * Copy a Graph master and its options field by field, reading prototype
 * getters and copying `daysOfWeek`, so a caller can reuse its objects as soon
 * as this returns. The resolver is bound to its options object, so a resolver
 * written as a method that uses `this` keeps working.
 */
export function captureGraphInput(
  master: GraphRecurringMaster,
  options?: GraphRecurrenceOptions,
): { master: GraphRecurringMaster; options: GraphRecurrenceOptions | undefined } {
  const { start, end, recurrence: { pattern, range } } = master;
  return {
    master: {
      start: { dateTime: start.dateTime, timeZone: start.timeZone },
      end: end == null ? undefined : { dateTime: end.dateTime, timeZone: end.timeZone },
      originalStartTimeZone: master.originalStartTimeZone,
      originalEndTimeZone: master.originalEndTimeZone,
      isAllDay: master.isAllDay,
      recurrence: {
        pattern: {
          type: pattern.type,
          interval: pattern.interval,
          daysOfWeek: pattern.daysOfWeek?.slice(),
          firstDayOfWeek: pattern.firstDayOfWeek,
          index: pattern.index,
          dayOfMonth: pattern.dayOfMonth,
          month: pattern.month,
        },
        range: {
          type: range.type,
          startDate: range.startDate,
          endDate: range.endDate,
          numberOfOccurrences: range.numberOfOccurrences,
          recurrenceTimeZone: range.recurrenceTimeZone,
        },
      },
    },
    options: options == null ? undefined : {
      resolveTimeZone: options.resolveTimeZone?.bind(options),
      allDayTimeZone: options.allDayTimeZone,
      rangeStartOccurrence: options.rangeStartOccurrence,
    },
  };
}
