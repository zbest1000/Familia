import { beforeEach, describe, expect, it } from "vitest";

import {
  NO_TRIES,
  readGrace,
  readHas,
  readPin,
  readTries,
  removeAll,
  writeGrace,
  writeHas,
  writePin,
  writeTries,
  type KeptPin,
} from "../src/lib/lock/kept";

import { kept, lock } from "./secure-store";

beforeEach(() => {
  kept.clear();
  lock.isOn = false;
});

const PIN: KeptPin = {
  v: 1,
  owner: "ada",
  n: 1024,
  salt: "ab".repeat(16),
  hash: "cd".repeat(32),
  quick: null,
};

describe("what the phone keeps of the lock", () => {
  it("gives back what was kept", async () => {
    await writePin(PIN);
    await writeHas("ada");
    await writeTries({ count: 3, last: { boot: "one", ms: 5 } });
    await writeGrace(0);
    expect(await readPin()).toEqual(PIN);
    expect(await readHas()).toBe("ada");
    expect(await readTries()).toEqual({ count: 3, last: { boot: "one", ms: 5 } });
    expect(await readGrace()).toBe(0);
  });

  it("is nothing at first, and one minute", async () => {
    expect([await readPin(), await readHas()]).toEqual([null, null]);
    expect(await readTries()).toEqual(NO_TRIES);
    expect(await readGrace()).toBe(60_000);
  });

  it.each([
    "",
    "null",
    "7",
    "{",
    JSON.stringify({ ...PIN, v: 2 }),
    JSON.stringify({ ...PIN, owner: 7 }),
    // Cheaper than the least, or no cost at all.
    JSON.stringify({ ...PIN, n: 2 }),
    JSON.stringify({ ...PIN, n: 1500 }),
    JSON.stringify({ ...PIN, hash: "" }),
    JSON.stringify({ ...PIN, salt: "zz".repeat(16) }),
  ])("a PIN that makes no sense is none: %s", async (json) => {
    kept.set("familia.lock.pin", json);
    expect(await readPin()).toBeNull();
  });

  it.each(["{", "[]", "{}", '{"count":-1}', '{"count":"0"}', '{"count":1.5}'])(
    "a count that makes no sense gives no new tries: %s",
    async (json) => {
      kept.set("familia.lock.tries", json);
      expect(await readTries()).toEqual({ count: 9, last: null });
    },
  );

  it("a time that makes no sense is the strictest", async () => {
    kept.set("familia.lock.grace", "99999999");
    expect(await readGrace()).toBe(0);
  });

  it("goes all at once, and says if it can't", async () => {
    await writePin(PIN);
    await writeHas("ada");
    lock.isOn = true;
    await expect(removeAll()).rejects.toThrow();
    await expect(readPin()).rejects.toThrow();
    lock.isOn = false;
    await removeAll();
    expect(kept.size).toBe(0);
  });
});
