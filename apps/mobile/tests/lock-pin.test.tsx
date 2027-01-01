import { describe, expect, it } from "vitest";

import { isPin, whyWeak } from "../src/lib/lock/pin";

describe("a PIN", () => {
  it("has six digits and nothing else", () => {
    for (const pin of ["402817", "000000"]) expect(isPin(pin)).toBe(true);
    for (const no of [
      "",
      "40281",
      "4028170",
      "40281a",
      "4028 7",
      "٤٠٢٨١٧",
      "４０２８１７",
      "-40281",
    ]) {
      expect(isPin(no), no).toBe(false);
    }
  });

  it.each([
    ["000000", "same"],
    ["999999", "same"],
    ["123456", "run"],
    ["654321", "run"],
    ["890123", "run"],
    ["210987", "run"],
    ["121212", "repeat"],
    ["123123", "repeat"],
    ["909090", "repeat"],
    ["112233", "common"],
    ["332211", "common"],
    ["123321", "common"],
    ["159753", "common"],
    ["147258", "common"],
    ["111222", "common"],
    ["222111", "common"],
  ])("%s is too easy to guess: %s", (pin, why) => expect(whyWeak(pin)).toBe(why));

  it.each(["402817", "135790", "123457", "120212", "311287"])("%s is good enough", (pin) =>
    expect(whyWeak(pin)).toBeNull(),
  );
});
