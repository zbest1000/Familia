import { describe, expect, it } from "vitest";

import { NO_DATE, problemOfParts } from "../src/index.js";

const at = (some: object) =>
  problemOfParts({ ...NO_DATE, year: "2026", month: "5", day: "4", ...some });

describe("a time that can't be right", () => {
  it("is called wrong, also while something else of it is missing", () => {
    expect(at({ hour: "25" })).toEqual({ part: "hour", message: "date.timeWrong" });
    expect(at({ hour: "13", clock: "pm" })).toEqual({ part: "hour", message: "date.timeWrong" });
    expect(at({ hour: "0", minute: "10", clock: "am" })?.part).toBe("hour");
    expect(at({ minute: "75" })).toEqual({ part: "minute", message: "date.timeWrong" });
  });

  it("is only missing something if all that is there can be right", () => {
    expect(at({ hour: "9" })).toEqual({ part: "minute", message: "date.notWhole" });
    expect(at({ minute: "30", clock: "24" })).toEqual({ part: "hour", message: "date.notWhole" });
    // Whether they mean 1 PM is for the last field to say.
    expect(at({ hour: "13", minute: "30" })).toEqual({ part: "clock", message: "date.notWhole" });
    expect(at({ hour: "9", minute: "30", clock: "am" })).toBeNull();
    expect(at({ hour: "0", minute: "00", clock: "24" })).toBeNull();
  });
});
