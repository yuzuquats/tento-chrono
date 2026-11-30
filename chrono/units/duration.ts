import { DateUnit } from "./date-unit.ts";
import { DurationTime } from "./duration-time.ts";
import type { Optional } from "../option.ts";
import { linkCycleAlias } from "../cycle-alias.ts";

// export class Duration {}

export namespace Duration {
  // biome-ignore lint/suspicious/noShadowRestrictedNames: <explanation>
  export const Date = DateUnit;
  export type Date = DateUnit;

  // Linked, not copied by a const: duration-time.ts and this module import
  // each other, so a const would read DurationTime before it is assigned
  // whenever a bundle evaluates this module first. Whichever module evaluates
  // second sets the value (see cycle-alias.ts).
  linkCycleAlias(() => Duration, "Time", () => DurationTime);

  export type Parts = DurationTime.Parts & DateUnit.Parts;
  export namespace Parts {
    export type Opt = Optional<Parts>;
  }
}

export declare namespace Duration {
  export const Time: typeof DurationTime;
  export type Time = DurationTime;
}
