import { act, create } from "react-test-renderer";
import { describe, expect, it } from "vitest";

import {
  endErrands,
  errand,
  ERRAND_MS,
  GRACES,
  isTooLong,
  onErrand,
  USUAL_GRACE,
  useErrand,
} from "../src/lib/lock/away";

import { wait } from "./lock-module";

import type { Grace } from "../src/lib/lock/away";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  IS_REACT_NATIVE_TEST_ENVIRONMENT: true,
});

const at = (ms: number, boot: string | null = "one") => ({ boot, ms });
const MINUTE = 60_000;
/** Whether the app locks after so long. */
const locks = (ms: number, grace: Grace, isErrand = false) =>
  isTooLong(at(7), at(7 + ms), grace, isErrand);

describe("being away", () => {
  it("is one of three times, and one minute for everyone who didn't choose", () => {
    expect(GRACES).toEqual([0, MINUTE, 5 * MINUTE]);
    expect(USUAL_GRACE).toBe(MINUTE);
  });

  it("is too long from just that time on", () => {
    expect(locks(59_999, MINUTE)).toBe(false);
    expect(locks(60_000, MINUTE)).toBe(true);
    expect(locks(0, 0)).toBe(true);
    expect(locks(5 * MINUTE - 1, 300_000)).toBe(false);
    expect(locks(5 * MINUTE, 300_000)).toBe(true);
  });

  it.each([
    ["the time went back", at(500), at(499)],
    ["the phone was started again", at(0), at(1, "two")],
    ["nobody knows when they left", null, at(1)],
    ["nobody knows the time now", at(0), null],
  ])("is too long if %s, also on an errand", (_, left, now) => {
    expect(isTooLong(left, now, 300_000, false)).toBe(true);
    expect(isTooLong(left, now, 300_000, true)).toBe(true);
  });

  it("is fine for five minutes on an errand, also with 'At once'", () => {
    for (const grace of GRACES) {
      expect(locks(5 * MINUTE - 1000, grace, true)).toBe(false);
      expect(locks(5 * MINUTE, grace, true)).toBe(true);
    }
  });
});

describe("an errand", () => {
  it("lasts as long as its job, and ends with what the job gives", async () => {
    let done = (_: string) => {};
    const job = errand(() => new Promise<string>((resolve) => (done = resolve)));
    expect(onErrand()).toBe(true);
    done("a photo");
    expect(await job).toBe("a photo");
    expect(onErrand()).toBe(false);
  });

  it("ends if its job fails, at once or later", async () => {
    await expect(errand(async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    await expect(
      errand(() => {
        throw new Error("at once");
      }),
    ).rejects.toThrow("at once");
    expect(onErrand()).toBe(false);
  });

  it("ends by itself after five minutes, if its job never does", () => {
    void errand(() => new Promise(() => {}));
    wait(ERRAND_MS - 1);
    expect(onErrand()).toBe(true);
    wait(1);
    expect(onErrand()).toBe(false);
  });

  it("excuses one absence, but a page that says so each one of them", async () => {
    void errand(() => new Promise(() => {}));
    expect(onErrand()).toBe(true);
    endErrands();
    expect(onErrand()).toBe(false);
    let page = create(<></>);
    const Page = () => (useErrand(true), null);
    await act(async () => void (page = create(<Page />)));
    wait(ERRAND_MS);
    endErrands();
    expect(onErrand()).toBe(true);
    await act(async () => page.unmount());
  });

  it("is on while a page says so, and two don't end each other", async () => {
    const Page = ({ isOn }: { isOn: boolean }) => (useErrand(isOn), null);
    let page = create(<></>);
    await act(async () => void (page = create(<Page isOn />)));
    await errand(async () => {});
    expect(onErrand()).toBe(true);
    await act(async () => page.update(<Page isOn={false} />));
    expect(onErrand()).toBe(false);
    await act(async () => page.update(<Page isOn />));
    await act(async () => page.unmount());
    expect(onErrand()).toBe(false);
  });
});
