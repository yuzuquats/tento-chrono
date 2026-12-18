// Loaded by the first dateutil read. A bound rule keeps this module in its
// context so ruleString and replace can use the same codec synchronously.
export { createDateutilDateContext, dateutilUntil, readDateutilDate, scanDateutilProperties } from "./dateutil-dates.ts";
export { dateutilSelectors, serializeDateutilRule } from "./dateutil-serialization.ts";
