// What JavaScript can do with the native part, with it and without it.

import { describe, expect, it, vi } from "vitest";

/** As the app starts: on this phone, in a build with or without the native part. */
async function start(OS: string, has: boolean) {
  vi.resetModules();
  const there = await import("./glance-module");
  vi.doMock("expo", () => (has ? there : { requireOptionalNativeModule: () => null }));
  const { Platform } = await import("react-native");
  Platform.OS = OS as never;
  return { ...there, glance: await import("../modules/glance") };
}

describe("on an iPhone", () => {
  it("keeps, gives and removes a file", async () => {
    const { glance } = await start("ios", true);
    expect(glance.canKeep).toBe(true);
    expect(await glance.read("glance")).toBeNull();
    await glance.write("glance", "{}");
    expect(await glance.read("glance")).toBe("{}");
    await glance.remove("glance");
    expect(await glance.read("glance")).toBeNull();
  });

  it("says why something failed", async () => {
    const { glance, phone } = await start("ios", true);
    phone.fails.set("read doses", "locked");
    await expect(glance.read("doses")).rejects.toMatchObject({ code: "locked" });
  });

  it("gives back the time that it asked for, also if the job fails", async () => {
    const { glance, phone } = await start("ios", true);
    expect(await glance.withTime(async () => phone.open)).toBe(1);
    expect(phone.open).toBe(0);
    await expect(glance.withTime(async () => Promise.reject(new Error("no")))).rejects.toThrow(
      "no",
    );
    expect(phone.open).toBe(0);
  });

  it("hears of something until it is stopped", async () => {
    const { glance, say } = await start("ios", true);
    const heard = vi.fn();
    const stop = glance.on("fromWatch", heard);
    say("fromWatch", "{}");
    stop();
    say("fromWatch", "again");
    expect(heard.mock.calls).toEqual([["{}"]]);
  });

  it("has no alarm for its widgets: iOS draws them itself", async () => {
    const { glance, phone } = await start("ios", true);
    await glance.drawAgainAt(new Date());
    expect(phone.calls).toEqual([]);
  });
});

describe("on an Android phone", () => {
  it("only sets when the widgets change next", async () => {
    const { glance, phone } = await start("android", true);
    expect(glance.canKeep).toBe(false);
    await glance.drawAgainAt(new Date(5));
    await glance.drawAgainAt(null);
    expect(phone.calls).toEqual(["drawAgainAt 5", "drawAgainAt null"]);
    await expect(glance.write("glance", "{}")).rejects.toMatchObject({ code: "notHere" });
  });
});

it.each(["ios", "android"])(
  "without the native part nothing is kept, and nothing breaks: %s",
  async (OS) => {
    const { glance, phone } = await start(OS, false);
    expect(glance.canKeep).toBe(false);
    for (const fails of [
      glance.read("glance"),
      glance.write("glance", "{}"),
      glance.actions(),
      glance.withTime(async () => 1),
      glance.sendToWatch("{}"),
    ]) {
      await expect(fails).rejects.toMatchObject({ code: "notHere" });
    }
    await glance.drawAgainAt(new Date());
    glance.on("action", () => {})();
    expect(phone.calls).toEqual([]);
  },
);
