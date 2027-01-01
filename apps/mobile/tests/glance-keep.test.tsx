// When the files for widgets and Siri are written, and when they go.

import { ForWatch, Glance, GlanceDoses, GlanceWhose, readGlanceFile } from "@familia/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { forgetAll } from "../src/lib/at-sign-out";
import {
  forget,
  glanceNow,
  heardOfCard,
  look,
  refresh,
  rest,
  turnSwitch,
} from "../src/lib/glance/keep";
import { SWITCHES, type SwitchName } from "../src/lib/glance/switches";

import { newPhone, phone } from "./glance-module";
import { deleteItemAsync, kept, setItemAsync } from "./secure-store";

vi.mock("expo", () => import("./glance-module"));
const { api, who } = vi.hoisted(() => ({
  api: { getComingDoses: vi.fn(), listCheckIns: vi.fn(), shownEmergencyCard: vi.fn() },
  who: { id: "ada-user-id" as string | null },
}));
vi.mock("../src/lib/api", () => ({ api, getUserId: () => who.id, onSaved: () => () => {} }));

const med = "00000000-0000-4000-8000-000000000001";
const today = () => {
  const now = new Date();
  const two = (one: number) => String(one).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};
const coming = (at = "08:00") => ({
  now: `${today()}T00:01`,
  hasTimes: true,
  doses: [{ medicationId: med, at: `${today()}T${at}`, state: "open" }],
});
const card = (name = "Example allergy") => ({
  card: {
    country: "GB",
    updatedAt: "2026-12-28T10:00:00.000Z",
    allergies: [{ name, status: "active" }],
    ...{ medications: [], conditions: [], contacts: [], bloodType: null },
  },
  hasSensitiveAllergy: false,
});

const glance = () => readGlanceFile(Glance, phone.files.get("glance") ?? null);
const doses = () => readGlanceFile(GlanceDoses, phone.files.get("doses") ?? null);
const parts = () =>
  Object.keys(glance() ?? {}).filter((key) => ["nextDose", "checkIn", "allergies"].includes(key));
const asked = () => Object.values(api).reduce((all, { mock }) => all + mock.calls.length, 0);
const offline = () => {
  for (const one of Object.values(api)) one.mockRejectedValue(new TypeError("Network failed"));
};
const online = () => {
  api.getComingDoses.mockResolvedValue(coming());
  api.listCheckIns.mockResolvedValue([{ scoredAt: new Date().toISOString() }]);
  api.shownEmergencyCard.mockResolvedValue(card());
};
async function turnOnAll() {
  for (const name of SWITCHES) await turnSwitch(name, true);
}

beforeEach(async () => {
  who.id = "ada-user-id";
  newPhone();
  await forget("signedOut");
  newPhone();
  kept.clear();
  vi.clearAllMocks();
  online();
});

describe("before anything is turned on", () => {
  it("there is only that someone is signed in, and the API is asked for nothing", async () => {
    await refresh();
    expect(asked()).toBe(0);
    expect(parts()).toEqual([]);
    expect(glance()).not.toBeNull();
    expect(phone.files.has("doses")).toBe(false);
    expect(glanceNow()).toEqual({ on: new Set(), notYet: new Set(), watch: null });
  });

  it("nothing is written for nobody", async () => {
    who.id = null;
    await refresh();
    expect(phone.files.size).toBe(0);
    expect(kept.size).toBe(0);
    await expect(turnSwitch("nextDose", true)).rejects.toThrow();
  });
});

describe("what is written", () => {
  const sets = Array.from({ length: 2 ** SWITCHES.length }, (_, bits) =>
    SWITCHES.filter((_, at) => bits & (1 << at)),
  );
  it.each(sets.map((on) => [on.join(", ") || "nothing", on] as const))(
    "is only what is on: %s",
    async (_, on) => {
      phone.watch = { isPaired: true, hasApp: true, id: "one" };
      await refresh();
      for (const name of on) await turnSwitch(name, true);
      expect(parts()).toEqual(
        on.filter((name) => ["nextDose", "checkIn", "allergies"].includes(name)),
      );
      const sent = readGlanceFile(ForWatch, phone.states.at(-1) ?? null);
      expect(sent?.face != null).toBe(on.includes("watchFace"));
      expect(sent?.doses != null).toBe(on.includes("watchDoses"));
      expect(sent?.card.is).toBe(on.includes("watchCard") ? "keep" : "remove");
      expect(phone.cards.some((one) => one !== null)).toBe(on.includes("watchCard"));
      expect(doses() !== null).toBe(on.includes("siri"));
      // Each is asked for only if it is needed.
      const needs = (...names: SwitchName[]) => names.some((name) => on.includes(name));
      expect(api.getComingDoses.mock.calls.length > 0).toBe(
        needs("nextDose", "siri", "watchFace", "watchDoses"),
      );
      expect(api.listCheckIns.mock.calls.length > 0).toBe(needs("checkIn"));
      expect(api.shownEmergencyCard.mock.calls.length > 0).toBe(needs("allergies", "watchCard"));
      // Nothing in any file says who it is, or opens anything.
      const all = [...phone.files.values()].join("\n");
      for (const secret of ["ada-user-id", "@", "http", "oken"]) expect(all).not.toContain(secret);
      // The ID of a medicine is only for Siri.
      expect(phone.files.get("glance")).not.toContain(med);
    },
  );

  it("the widgets are told after each change", async () => {
    await turnSwitch("nextDose", true);
    const write = phone.calls.lastIndexOf("write glance");
    expect(phone.calls.indexOf("reloadWidgets", write)).toBeGreaterThan(write);
  });

  it("a second change while the API is asked is asked for once more, and not more", async () => {
    await turnSwitch("nextDose", true);
    api.getComingDoses.mockClear();
    const first = refresh();
    await vi.waitFor(() => expect(api.getComingDoses).toHaveBeenCalledTimes(1));
    await Promise.all([first, refresh(), refresh(), refresh()]);
    expect(api.getComingDoses).toHaveBeenCalledTimes(2);
  });
});

describe("without an answer", () => {
  it("what is there stays, with the time of the last answer", async () => {
    await turnOnAll();
    const before = { glance: glance(), doses: doses() };
    offline();
    await refresh();
    expect({ glance: glance(), doses: doses() }).toEqual(before);
  });

  it("dose times stay old while only they have no answer, and allergies are new", async () => {
    await turnOnAll();
    const before = glance();
    api.getComingDoses.mockRejectedValue(new TypeError("Network failed"));
    api.shownEmergencyCard.mockResolvedValue(card("Another one"));
    await refresh();
    expect(glance()?.writtenAt).toBe(before?.writtenAt);
    expect(glance()?.nextDose).toEqual(before?.nextDose);
    expect(glance()?.allergies?.names).toEqual(["Another one"]);
  });

  it("new doses are written all the same if only the check-ins have no answer", async () => {
    await turnOnAll();
    const before = glance();
    const { now, doses: all } = coming();
    const taken = { now, hasTimes: true, doses: all.map((one) => ({ ...one, state: "taken" })) };
    api.getComingDoses.mockResolvedValue(taken);
    api.listCheckIns.mockRejectedValue(new TypeError("Network failed"));
    await refresh();
    expect(glance()?.nextDose?.times).toMatchObject([{ all: 1, open: 0 }]);
    expect(glance()?.checkIn).toEqual(before?.checkIn);
    // They have one time at which they are too old: that of the older one.
    expect(glance()?.writtenAt).toBe(before?.writtenAt);
    expect(glance()?.freshUntil).toBe(before?.freshUntil);
  });

  it("doses that were just turned on are there, also if the check-ins have no answer", async () => {
    await turnSwitch("checkIn", true);
    api.listCheckIns.mockRejectedValue(new TypeError("Network failed"));
    await turnSwitch("nextDose", true);
    expect(parts().sort()).toEqual(["checkIn", "nextDose"]);
    expect(glanceNow()?.notYet).toEqual(new Set());
  });

  it("what is too old, or of another time zone, never holds back what is new", async () => {
    for (const other of [
      { timeZone: "Etc/GMT+12" },
      { freshUntil: new Date(Date.now() - 1000).toISOString() },
    ]) {
      online();
      await turnOnAll();
      await refresh();
      phone.files.set("glance", JSON.stringify({ ...glance(), ...other }));
      api.listCheckIns.mockRejectedValue(new TypeError("Network failed"));
      await refresh();
      expect(parts().sort()).toEqual(["allergies", "nextDose"]);
      expect(glance()).not.toMatchObject(other);
    }
  });

  it("a switch can be turned on, and the page says that nothing is there yet", async () => {
    offline();
    await turnSwitch("nextDose", true);
    expect(parts()).toEqual([]);
    expect(glanceNow()).toMatchObject({ on: new Set(["nextDose"]), notYet: new Set(["nextDose"]) });
    online();
    await refresh();
    expect(parts()).toEqual(["nextDose"]);
    expect(glanceNow()?.notYet).toEqual(new Set());
  });

  it("a switch can be turned off, and only its part goes", async () => {
    await turnOnAll();
    const before = glance();
    offline();
    await turnSwitch("nextDose", false);
    expect(parts()).toEqual(["checkIn", "allergies"]);
    expect(glance()?.writtenAt).toBe(before?.writtenAt);
    expect(doses()).not.toBeNull();
    await turnSwitch("siri", false);
    expect(phone.files.has("doses")).toBe(false);
  });
});

describe("a switch that is turned off", () => {
  it("takes all of the widgets back if only its part can't go", async () => {
    await turnOnAll();
    phone.fails.set("write glance", "noRoom");
    await turnSwitch("allergies", false);
    expect(phone.files.has("glance")).toBe(false);
    expect(glanceNow()?.on.has("allergies")).toBe(false);
  });

  it("stays on in the page while it may still show, and goes at the next try", async () => {
    await turnSwitch("allergies", true);
    phone.fails.set("write glance", "noRoom").set("remove glance", "failed");
    await expect(turnSwitch("allergies", false)).rejects.toThrow();
    expect(parts()).toEqual(["allergies"]);
    expect(glanceNow()?.on.has("allergies")).toBe(true);
    phone.fails.clear();
    await refresh();
    expect(parts()).toEqual([]);
    expect(glanceNow()?.on.size).toBe(0);
  });

  it("stays off if the answer from before comes after it", async () => {
    await turnSwitch("nextDose", true);
    let answer = (_: object) => {};
    api.getComingDoses.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const late = refresh();
    await vi.waitFor(() => expect(api.getComingDoses).toHaveBeenCalledTimes(2));
    await turnSwitch("nextDose", false);
    answer(coming("09:00"));
    await late;
    expect(parts()).toEqual([]);
  });
});

describe("the emergency card", () => {
  it("that is deleted takes its allergies and the switch with it", async () => {
    await turnSwitch("allergies", true);
    api.shownEmergencyCard.mockResolvedValue({ card: null, hasSensitiveAllergy: false });
    await refresh();
    expect(parts()).toEqual([]);
    // A new card doesn't show by itself.
    online();
    await refresh();
    expect(parts()).toEqual([]);
    expect(glanceNow()?.on.size).toBe(0);
  });

  it("that another page finds changed is asked for again, and the same one is not", async () => {
    await turnSwitch("allergies", true);
    api.shownEmergencyCard.mockClear();
    heardOfCard("2026-12-28T10:00:00.000Z");
    expect(api.shownEmergencyCard).not.toHaveBeenCalled();
    heardOfCard("2026-12-29T10:00:00.000Z");
    await vi.waitFor(() => expect(api.shownEmergencyCard).toHaveBeenCalledTimes(1));
  });

  describe("after a start whose own question had no answer", () => {
    /** As after a start: what is on the phone stays, and nothing is in memory. */
    async function startAgain() {
      await turnSwitch("allergies", true);
      const before = { files: new Map(phone.files), kept: new Map(kept) };
      await forget("ended");
      for (const [name, json] of before.files) phone.files.set(name, json);
      for (const [key, value] of before.kept) kept.set(key, value);
      offline();
      await refresh();
      expect(parts()).toEqual(["allergies"]);
      api.shownEmergencyCard.mockClear();
    }

    it("goes at once if another page finds it deleted, without a question", async () => {
      await startAgain();
      heardOfCard(null);
      await vi.waitFor(() => expect(parts()).toEqual([]));
      await vi.waitFor(() => expect(glanceNow()?.on.size).toBe(0));
      await refresh();
      expect(api.shownEmergencyCard).not.toHaveBeenCalled();
    });

    it("is asked for again if another page finds one", async () => {
      await startAgain();
      api.shownEmergencyCard.mockResolvedValue(card("Another one"));
      heardOfCard("2026-12-28T10:00:00.000Z");
      await vi.waitFor(() => expect(glance()?.allergies?.names).toEqual(["Another one"]));
      expect(api.shownEmergencyCard).toHaveBeenCalledTimes(1);
    });
  });

  it("that may have changed by a save here names nothing until it is loaded again", async () => {
    await turnSwitch("allergies", true);
    api.shownEmergencyCard.mockRejectedValue(new TypeError("Network failed"));
    // Without a save, the names stay as long as they may.
    await refresh();
    expect(glance()?.allergies).toMatchObject({ names: ["Example allergy"], count: 1 });
    await refresh({ afterSave: true });
    expect(glance()?.allergies).toMatchObject({ names: null, count: 1 });
    await refresh();
    expect(glance()?.allergies?.names).toBeNull();
    online();
    await refresh();
    expect(glance()?.allergies?.names).toEqual(["Example allergy"]);
  });

  it("is not named by an answer from before the save, if there is none after it", async () => {
    await turnSwitch("allergies", true);
    let answer = (_: object) => {};
    api.shownEmergencyCard
      .mockReset()
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    api.shownEmergencyCard.mockRejectedValue(new TypeError("Network failed"));
    const early = refresh();
    await vi.waitFor(() => expect(api.shownEmergencyCard).toHaveBeenCalledTimes(1));
    const late = refresh({ afterSave: true });
    answer(card());
    await Promise.all([early, late]);
    expect(glance()?.allergies?.names).toBeNull();
  });

  it("is not asked for twice if another page has the same news first", async () => {
    await turnSwitch("allergies", true);
    await rest();
    api.shownEmergencyCard.mockClear();
    const own = refresh();
    heardOfCard("2026-12-28T10:00:00.000Z");
    await own;
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(api.shownEmergencyCard).toHaveBeenCalledTimes(1);
  });
});

const action = (id: number, owner: string) =>
  JSON.stringify({
    ...{
      v: 1,
      id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
      owner,
      from: "watch",
    },
    ...{
      n: id,
      // Not a fixed day: one that is more than 7 days old goes by itself.
      tappedAt: new Date().toISOString(),
      timeZone: "Europe/Madrid",
      is: "checkIn",
      pain: 1,
    },
  });
const put = (id: number, owner: string) => {
  const json = action(id, owner);
  phone.actions.set((JSON.parse(json) as { id: string }).id, { json, triedAt: null });
};
const owner = () => readGlanceFile(GlanceWhose, phone.files.get("whose") ?? null)?.owner ?? "";

const putBroken = (id: string, json: string) => phone.actions.set(id, { json, triedAt: null });

describe("an action that this version can't read", () => {
  const changed: [string, object][] = [
    ["of a newer version", { v: 2 }],
    ["with a field that is not known", { more: 1 }],
    ["with a time zone that is refused", { timeZone: "Not/AZone" }],
    ["with a time that is not in UTC", { tappedAt: "2027-01-04T08:05:00+01:00" }],
    ["with half a number", { n: 1.5 }],
  ];
  it.each(changed)("stays for the outbox if it is theirs: %s", async (_, other) => {
    await refresh();
    const broken = (whose: string) =>
      JSON.stringify({ ...(JSON.parse(action(1, whose)) as object), ...other });
    putBroken("theirs", broken(owner()));
    putBroken("of someone else", broken("b".repeat(64)));
    await refresh();
    expect([...phone.actions.keys()]).toEqual(["theirs"]);
  });

  it("stays if it is cut off, until someone signs in anew: then nobody knows whose it is", async () => {
    await refresh();
    putBroken("half", '{"v":1,"pain":');
    await refresh();
    expect(phone.actions.size).toBe(1);
    await forget("ended");
    expect(phone.actions.size).toBe(1);
    who.id = "ben";
    await refresh();
    expect(phone.actions.size).toBe(0);
  });

  it("goes when they sign out", async () => {
    await refresh();
    putBroken("half", '{"v":1,"pain":');
    putBroken("nothing", "null");
    await forget("signedOut");
    expect(phone.actions.size).toBe(0);
  });
});

describe("the files that are left", () => {
  const all = ["doses", "glance", "waiting", "whose"];
  const left = () => [...phone.files.keys()].sort();
  const fill = async () => {
    await turnOnAll();
    phone.files.set("waiting", "{}");
    expect(left()).toEqual(all);
  };
  it.each(SWITCHES)("after %s is turned off", async (name) => {
    await fill();
    phone.calls = [];
    await turnSwitch(name, false);
    const gone = { nextDose: "waiting", siri: "doses" }[name as string];
    expect(left()).toEqual(all.filter((one) => one !== gone));
    if (name !== "nextDose") return;
    expect(phone.calls.indexOf("remove waiting")).toBeLessThan(
      phone.calls.lastIndexOf("reloadWidgets"),
    );
  });
  it("while the account can't be used", async () => {
    await fill();
    await rest();
    expect(left()).toEqual(["whose"]);
    expect(phone.calls.at(-1)).toBe("reloadWidgets");
  });
});

describe("the name of the time zone", () => {
  it("is the one that iOS has, which the widgets compare it with", async () => {
    phone.zone = "Asia/Kolkata";
    vi.stubGlobal("Intl", {
      ...Intl,
      DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: "Asia/Calcutta" }) }),
    });
    try {
      await turnSwitch("nextDose", true);
      await turnSwitch("siri", true);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(glance()?.timeZone).toBe("Asia/Kolkata");
    expect(doses()?.timeZone).toBe("Asia/Kolkata");
    expect(api.getComingDoses).toHaveBeenLastCalledWith("Asia/Kolkata");
  });
});

describe("when it goes", () => {
  it("signing out takes everything, also what waits to be sent", async () => {
    await turnOnAll();
    put(1, owner());
    phone.files.set("waiting", "{}").set("settled", "{}");
    await forgetAll("ada-user-id", "signedOut");
    expect(phone.files.size).toBe(0);
    expect(phone.actions.size).toBe(0);
    // Drawn anew once everything of theirs has gone from here.
    const removed = Math.max(
      ...["glance", "waiting", "doses"].map((one) => phone.calls.lastIndexOf(`remove ${one}`)),
    );
    expect(phone.calls.lastIndexOf("reloadWidgets")).toBeGreaterThan(removed);
    expect([...kept.keys()]).toEqual(["familia.glance.salt"]);
    expect(glanceNow()).toBeNull();
  });

  it("a session that only ended leaves what waits, for the same person alone", async () => {
    await refresh();
    const ada = owner();
    put(1, ada);
    await forgetAll("ada-user-id", "ended");
    expect(phone.files.size).toBe(0);
    expect(phone.actions.size).toBe(1);

    await refresh();
    expect(owner()).toBe(ada);
    expect(phone.actions.size).toBe(1);

    await forget("ended");
    who.id = "ben";
    await refresh();
    expect(owner()).not.toBe(ada);
    expect(phone.actions.size).toBe(0);
  });

  it("everything is off again after the next sign-in, which has another turn", async () => {
    await turnOnAll();
    const before = glance()?.turn;
    await forget("signedOut");
    await refresh();
    expect(parts()).toEqual([]);
    expect(glance()?.turn).not.toBe(before);
  });

  it("someone else finds nothing, also if signing out was never noticed", async () => {
    await turnOnAll();
    who.id = "ben";
    offline();
    await refresh();
    expect(parts()).toEqual([]);
    expect(phone.files.has("doses")).toBe(false);
    expect(glanceNow()?.on.size).toBe(0);
  });

  it("an answer that comes after signing out writes nothing", async () => {
    await turnSwitch("nextDose", true);
    let answer = (_: object) => {};
    api.getComingDoses.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const late = refresh();
    await vi.waitFor(() => expect(api.getComingDoses).toHaveBeenCalledTimes(2));
    // It doesn't wait for the API either.
    await forget("signedOut");
    answer(coming());
    await late;
    expect(phone.files.size).toBe(0);
    expect([...kept.keys()]).toEqual(["familia.glance.salt"]);
  });

  it("fails if something is left, and removes all the rest", async () => {
    await turnOnAll();
    phone.fails.set("remove doses", "failed");
    await expect(forgetAll("ada-user-id", "signedOut")).rejects.toThrow();
    expect([...phone.files.keys()]).toEqual(["doses"]);
  });

  it("an account that can't be used shows nothing, and has its switches again later", async () => {
    await turnOnAll();
    await rest();
    expect(phone.files.has("glance")).toBe(false);
    expect(phone.files.has("doses")).toBe(false);
    await refresh();
    expect(parts()).toEqual(["nextDose", "checkIn", "allergies"]);
  });

  it("says if something of that account is left", async () => {
    await turnOnAll();
    phone.fails.set("remove glance", "failed");
    await expect(rest()).rejects.toThrow();
    expect([...phone.files.keys()].sort()).toEqual(["glance", "whose"]);
  });

  it("news of the card that comes late brings nothing back to that account", async () => {
    await turnOnAll();
    await rest();
    api.shownEmergencyCard.mockClear();
    heardOfCard("2026-12-29T10:00:00.000Z");
    heardOfCard(null);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect([...phone.files.keys()]).toEqual(["whose"]);
    expect(api.shownEmergencyCard).not.toHaveBeenCalled();
  });
});

describe("a phone that can't read now", () => {
  it("is not taken for one without switches", async () => {
    await turnOnAll();
    phone.fails.set("read", "locked");
    await refresh();
    await expect(look()).rejects.toThrow();
    phone.fails.clear();
    await look();
    expect(glanceNow()?.on).toEqual(new Set(SWITCHES));
  });

  it("a switch that can't be kept is not on", async () => {
    await refresh();
    setItemAsync.mockRejectedValueOnce(new Error("locked"));
    await expect(turnSwitch("nextDose", true)).rejects.toThrow();
    await look();
    expect(glanceNow()?.on.size).toBe(0);
    await deleteItemAsync("familia.glance.switches");
  });
});
