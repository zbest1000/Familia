// On Android there is no module: what the widgets show is in the encrypted storage of the app.

import { Glance, readGlanceFile } from "@familia/domain";
import { beforeEach, expect, it, vi } from "vitest";

const { api } = vi.hoisted(() => ({
  api: { getComingDoses: vi.fn(), listCheckIns: vi.fn(), shownEmergencyCard: vi.fn() },
}));
vi.mock("../src/lib/api", () => ({ api, getUserId: () => "ada", onSaved: () => () => {} }));

async function start(OS: string) {
  vi.resetModules();
  const { Platform } = await import("react-native");
  Platform.OS = OS as never;
  const { kept } = await import("./secure-store");
  const { inParts } = await import("../src/lib/in-parts");
  const parts = inParts("familia.glance");
  const glance = async () => readGlanceFile(Glance, await parts.read());
  return { keep: await import("../src/lib/glance/keep"), kept, parts, glance };
}
const MANY = Array.from({ length: 40 }, (_, n) => ({
  medicationId: "00000000-0000-4000-8000-000000000001",
  at: `2027-01-04T08:${String(n).padStart(2, "0")}`,
  state: "open",
}));

beforeEach(() => {
  vi.clearAllMocks();
  api.getComingDoses.mockResolvedValue({ now: "2027-01-04T07:00", hasTimes: true, doses: MANY });
  api.listCheckIns.mockResolvedValue([]);
});

it("keeps it there in parts, and leaves nothing of it", async () => {
  const { keep, kept, glance } = await start("android");
  expect(keep.hasWidgets()).toBe(true);
  await keep.turnSwitch("nextDose", true);
  expect((await glance())?.nextDose?.times).toHaveLength(40);
  expect(kept.has("familia.glance.1")).toBe(true);
  // What one key may hold on every phone.
  expect(Math.max(...[...kept.values()].map(({ length }) => length))).toBeLessThan(2048);
  await keep.forget("signedOut");
  expect([...kept.keys()]).toEqual(["familia.glance.salt"]);
});

it("an iPhone without the module keeps nothing, and asks nothing", async () => {
  const { keep, kept } = await start("ios");
  expect(keep.hasWidgets()).toBe(false);
  await keep.refresh();
  await expect(keep.turnSwitch("nextDose", true)).rejects.toThrow();
  await keep.rest();
  await keep.forget("ended");
  expect(kept.size).toBe(0);
  expect(api.getComingDoses).not.toHaveBeenCalled();
});

it("removes all parts also if their number can't be read any more", async () => {
  const { kept, parts } = await start("android");
  await parts.write("x".repeat(5000), () => true);
  kept.set("familia.glance", "broken");
  await parts.remove();
  expect(kept.size).toBe(0);
});
