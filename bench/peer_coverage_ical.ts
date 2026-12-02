import ICAL from "npm:ical.js@2.2.1";

// The LA tests use 2026 fixtures. ical.js accepts VTIMEZONE observances
// instead of loading an IANA database itself.
const component = new ICAL.Component(ICAL.parse([
  "BEGIN:VTIMEZONE",
  "TZID:America/Los_Angeles",
  "BEGIN:DAYLIGHT",
  "DTSTART:20250309T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
  "TZOFFSETFROM:-0800",
  "TZOFFSETTO:-0700",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "DTSTART:20251102T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
  "TZOFFSETFROM:-0700",
  "TZOFFSETTO:-0800",
  "END:STANDARD",
  "END:VTIMEZONE",
].join("\r\n")));
ICAL.TimezoneService.register(component);
export const icalLosAngeles = ICAL.TimezoneService.get("America/Los_Angeles");
