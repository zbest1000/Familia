import { scryptSync } from "node:crypto";

import { scryptAsync } from "@noble/hashes/scrypt";
import { bytesToHex } from "@noble/hashes/utils";
import { describe, expect, it } from "vitest";

import { isSamePin, LEAST_N, makeHash, sameBytes, tuneCost } from "../src/lib/lock/hash";

const PIN = "402817";

describe("the slow hash", () => {
  it("gives the values that are published in RFC 7914", async () => {
    const some = await scryptAsync("password", "NaCl", { N: 1024, r: 8, p: 16, dkLen: 64 });
    expect(bytesToHex(some)).toBe(
      "fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b3731622eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640",
    );
  });

  it("is scrypt with a salt of 16 bytes", async () => {
    const { n, salt, hash } = await makeHash(PIN, 2048);
    expect([n, salt.length, hash.length]).toEqual([2048, 32, 64]);
    const same = scryptSync(PIN, Buffer.from(salt, "hex"), 32, { N: 2048, r: 8, p: 1 });
    expect(hash).toBe(same.toString("hex"));
  });

  it("has another salt each time, so nobody sees that two are the same", async () => {
    const [a, b] = [await makeHash(PIN, LEAST_N), await makeHash(PIN, LEAST_N)];
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it("knows the right one, and no other", async () => {
    const kept = await makeHash(PIN, LEAST_N);
    expect(await isSamePin(PIN, kept)).toBe(true);
    for (const no of ["402818", "302817", "", "4028170"]) {
      expect(await isSamePin(no, kept)).toBe(false);
    }
    expect(JSON.stringify(kept)).not.toContain(PIN);
  });

  it("refuses what is cheaper than the least", async () => {
    await expect(makeHash(PIN, 512)).rejects.toThrow();
  });
});

describe("comparing", () => {
  it("looks at every byte, also after a difference", () => {
    const looked: string[] = [];
    const watched = new Proxy(new Uint8Array(32).fill(7), {
      get: (bytes, key) => {
        if (typeof key === "string" && key !== "length") looked.push(key);
        return Reflect.get(bytes, key, bytes);
      },
    });
    expect(sameBytes(watched, new Uint8Array(32).fill(8))).toBe(false);
    expect(looked).toHaveLength(32);
  });

  it("says no to another length", () => {
    expect(sameBytes(new Uint8Array(32), new Uint8Array(31))).toBe(false);
    expect(sameBytes(new Uint8Array(32), new Uint8Array(32))).toBe(true);
  });
});

describe("what it costs", () => {
  /** A pretend clock, for a phone that needs so long for 1024. */
  const phoneWith = (least: number) => {
    let now = 0;
    let isEnd = false;
    let n = 1024;
    return () => {
      if (isEnd) {
        now += (least * n) / 1024;
        n *= 2;
      }
      isEnd = !isEnd;
      return now;
    };
  };
  it.each([
    [1, 16384],
    [37, 16384],
    [38, 8192],
    [150, 4096],
    [151, 2048],
    [300, 2048],
    [301, 1024],
    [600, 1024],
    // Slower than it should be, but never cheaper than the least.
    [5000, 1024],
  ])("a phone that needs %i ms for the least takes %i", async (least, n) =>
    expect(await tuneCost(phoneWith(least))).toBe(n),
  );
});
