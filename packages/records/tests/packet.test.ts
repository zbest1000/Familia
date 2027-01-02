import { type PacketChoices, type PacketItem, PacketSection } from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  isPacketIncomplete,
  isPrinted,
  itemKey,
  NO_PACKET,
  packetToSend,
  unprintableRecords,
} from "../src/index";

const item = (some: Partial<PacketItem>): PacketItem => ({
  ...{ kind: "condition", id: "c1", section: "conditions" },
  ...{ name: "Depression", details: [], notes: "" },
  ...some,
});
const CONDITION = item({});
const ALLERGY = item({ kind: "allergy", id: "a1", section: "allergies", name: "Latex" });
/** It belongs to no part, so that it can't be left out with one. */
const ANSWER = item({ kind: "answer", id: "alcohol", section: null, name: "Alcohol" });
const ITEMS = [CONDITION, ALLERGY, ANSWER];
const choices = (some: Partial<PacketChoices> = {}): PacketChoices => ({
  items: ITEMS,
  unchecked: [],
  nameByHand: false,
  ...some,
});
const refs = (items: PacketItem[]) => items.map(({ kind, id }) => ({ kind, id }));

describe("what is sent for the PDF", () => {
  it("has all parts at first, and nothing sensitive, which it says is left out", () => {
    expect(packetToSend(choices(), NO_PACKET)).toEqual({
      sections: PacketSection.options,
      includeSensitive: [],
      leftOut: refs(ITEMS),
      nameByHand: false,
    });
  });

  it("has the reason without spaces around it, and none at all if it is empty", () => {
    const sent = (reason: string) => packetToSend(choices(), { ...NO_PACKET, reason });
    expect(sent("  heart check ")).toHaveProperty("reason", "heart check");
    expect(sent("   ")).not.toHaveProperty("reason");
  });

  // Each part left out or not, and each sensitive item chosen or not.
  const everyChoice = ITEMS.reduce<PacketItem[][]>(
    (all, one) => [...all, ...all.map((some) => [...some, one])],
    [[]],
  );
  it.each(
    [null, ...PacketSection.options].flatMap((left) =>
      everyChoice.map((chosen) => ({
        left,
        chosen,
        name: `${left ?? "nothing"} left out, ${chosen.map(({ name }) => name).join(" and ") || "none"} chosen`,
      })),
    ),
  )("names exactly what is missing: $name", ({ left, chosen }) => {
    const draft = { reason: "", left: left ? [left] : [], chosen: chosen.map(itemKey) };
    const sent = packetToSend(choices(), draft);
    const isOff = (one: PacketItem) => one.section !== null && one.section === left;
    expect(sent.sections).toEqual(PacketSection.options.filter((one) => one !== left));
    expect(sent.includeSensitive).toEqual(
      refs(ITEMS.filter((one) => chosen.includes(one) && !isOff(one))),
    );
    // What belongs to a part that is off is not named: the part itself says it.
    expect(sent.leftOut).toEqual(refs(ITEMS.filter((one) => !chosen.includes(one) && !isOff(one))));
    for (const one of ITEMS) {
      expect(isPrinted(one, draft)).toBe(chosen.includes(one) && !isOff(one));
    }
  });

  it("names unchecked records of the parts that go in, and never an answer", () => {
    const unchecked = [
      { kind: "medication", id: "m1" },
      { kind: "encounter", id: "e1" },
      { kind: "answer", id: "x" },
    ] as const;
    const of = (left: PacketSection[]) =>
      packetToSend(choices({ items: [], unchecked: [...unchecked] }), { ...NO_PACKET, left })
        .leftOut;
    expect(of([])).toEqual([unchecked[0], unchecked[1]]);
    expect(of(["visits"])).toEqual([unchecked[0]]);
  });

  it("says whether they were told that their name is missing", () => {
    expect(packetToSend(choices({ nameByHand: true }), NO_PACKET).nameByHand).toBe(true);
  });
});

it("says that the PDF may not be complete whenever something is missing", () => {
  const all = { ...NO_PACKET, chosen: ITEMS.map(itemKey) };
  expect(isPacketIncomplete(choices(), all)).toBe(false);
  expect(isPacketIncomplete(choices({ items: [] }), NO_PACKET)).toBe(false);
  expect(isPacketIncomplete(choices(), NO_PACKET)).toBe(true);
  expect(isPacketIncomplete(choices(), { ...all, left: ["basics"] })).toBe(true);
  expect(isPacketIncomplete(choices({ unchecked: [{ kind: "allergy", id: "a2" }] }), all)).toBe(
    true,
  );
});

describe("records with letters that can't be printed", () => {
  const place = { id: "r1", sensitive: false } as const;
  it("have one line each, with all fields, as their form calls them", () => {
    const lines = unprintableRecords([
      { ...place, kind: "medication", field: "doseText" },
      { ...place, kind: "medication", field: "doseUnit" },
      { ...place, kind: "medication", field: "reason" },
      { ...place, kind: "encounter", id: "r2", field: "reason" },
    ]);
    expect(lines).toEqual([
      { kind: "medications", id: "r1", text: "Medication: Dose, Why you take it" },
      { kind: "visits", id: "r2", text: "Visit: Why you went, or will go" },
    ]);
  });
  it("say of a sensitive one that it is one, and leave out what is no record", () => {
    const lines = unprintableRecords([
      { ...place, kind: "condition", sensitive: true, field: "name" },
      { kind: "answer", id: null, sensitive: false, field: "x" },
      { kind: "reason", id: null, sensitive: false, field: "reason" },
      // A name that only exists on every object.
      { ...place, id: "r3", kind: "condition", field: "constructor" },
    ]);
    expect(lines.map(({ text }) => text)).toEqual(["Sensitive condition: Name", "Condition: "]);
  });
});
