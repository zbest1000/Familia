// The widgets of Android, as the parts that they are drawn with: what each says in every state, that
// all of it has room, and that drawing them asks nobody anything.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { t } from "@familia/copy";
import { Glance, readGlanceFile } from "@familia/domain";
import { FONTS, LETTERS } from "@familia/ui-mobile";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { forget, refresh, turnSwitch } from "../src/lib/glance/keep";
import { WIDTHS } from "../src/widgets/fit";
import { nextChange } from "../src/widgets/next-change";
import { registerWidgets } from "../src/widgets/register.android";

import { ask, broken, drawn, home, newHome, order, widget, type Tree } from "./android-widget";
import { newPhone, phone } from "./glance-module";
import { kept, lock } from "./secure-store";

import type * as ReactNative from "./react-native";

const { api, zone } = vi.hoisted(() => ({
  api: { getComingDoses: vi.fn(), listCheckIns: vi.fn(), shownEmergencyCard: vi.fn() },
  zone: { here: "Europe/Madrid", locale: "en-US" },
}));
vi.mock("../src/lib/api", () => ({ api, getUserId: () => "ada", onSaved: () => () => {} }));
vi.mock("expo", () => import("./glance-module"));
vi.mock("../src/widgets/draw", () => import("../src/widgets/draw.android"));
vi.mock("react-native", async (original) => {
  const all = await original<typeof ReactNative>();
  return { ...all, Platform: { ...all.Platform, OS: "android" } };
});
vi.mock("../src/widgets/here", () => ({
  here: () => ({ now: new Date(), zone: zone.here, locale: zone.locale }),
}));

const folder = new URL("../../../packages/domain/fixtures/glance/", import.meta.url);
const file = (name: string) => readFileSync(new URL(`${name}.json`, folder), "utf8");
const glance = (name: string): Glance => {
  const read = readGlanceFile(Glance, file(name));
  if (!read) throw new Error(`${name} is no glance`);
  return read;
};
/** What the app keeps for them. Null: it was never opened, or they are signed out. */
function keep(what: Glance | string | null): void {
  kept.clear();
  if (what === null) return;
  kept.set("familia.glance", "1");
  kept.set("familia.glance.0", typeof what === "string" ? what : JSON.stringify(what));
}

const allOf = (tree: Tree): Tree[] => [tree, ...tree.children.flatMap(allOf)];
const textsIn = (tree: Tree) =>
  allOf(tree)
    .filter(({ type }) => type === "TextWidget")
    .map(({ props }) => String(props.text).replaceAll("\u00a0", " "));

type Some = Parameters<typeof widget>[0];
/** What it shows, line by line, and what a screen reader says. */
async function see(some: Some = {}) {
  await ask(widget(some));
  const { light, dark } = drawn.get(1) ?? expect.fail("nothing is drawn");
  expect(textsIn(dark)).toEqual(textsIn(light));
  return {
    texts: textsIn(light),
    said: String(light.props.accessibilityLabel).replaceAll("\u00a0", " "),
    ...{ light, dark },
  };
}
/** By the clock in Madrid, where it is one hour later than UTC in winter. */
const at = (local: string) => vi.setSystemTime(new Date(`${local}:00.000+01:00`));

registerWidgets();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.clearAllMocks();
  newPhone();
  newHome();
  Object.assign(zone, { here: "Europe/Madrid", locale: "en-US" });
  at("2027-01-04T10:00"); // a Monday
});

const ALL = glance("glance.all");
const withTimes = (...times: [at: string, all: number, open: number][]): Glance => ({
  ...ALL,
  nextDose: { hasTimes: true, times: times.map(([at, all, open]) => ({ at, all, open })) },
});

describe("the next dose", () => {
  it.each([
    ["signed out", null, ["Today", t("en", "widget.start")], t("en", "widget.start")],
    ["broken", "{", ["Today", "Open to see your day."], t("en", "widget.said.private")],
    [
      "of a newer version",
      JSON.stringify({ ...ALL, v: 2 }),
      ["Today", "Open to see your day."],
      t("en", "widget.said.private"),
    ],
    [
      "private",
      glance("glance.private"),
      ["Today", "Open to see your day."],
      t("en", "widget.said.private"),
    ],
    [
      "without dose times in the records",
      glance("glance.no-times"),
      ["Today", "No dose times yet."],
      "No dose times yet.",
    ],
    [
      "without any today or tomorrow",
      withTimes(["2027-01-09T08:00", 1, 1]),
      ["Next dose", "No dose times on Monday."],
      "No dose times on Monday.",
    ],
    [
      "all marked, and nothing tomorrow",
      withTimes(["2027-01-04T08:00", 2, 0]),
      ["Monday", "2 of 2 marked"],
      "Monday, 2 of 2 marked.",
    ],
    [
      "next",
      withTimes(["2027-01-04T13:00", 2, 2]),
      ["Next dose", "1:00", "PM", "Monday, 2 doses"],
      "Next dose on Monday at 1:00 PM, 2 doses.",
    ],
    [
      "next, with an earlier one open",
      withTimes(["2027-01-04T08:00", 1, 1], ["2027-01-04T21:00", 1, 1]),
      ["Next dose", "9:00", "PM", "Monday, 1 earlier to mark"],
      "Next dose on Monday at 9:00 PM, 1 dose. 1 still to mark on Monday.",
    ],
    [
      "now",
      withTimes(["2027-01-04T10:00", 3, 2]),
      ["Now", "10:00", "AM", "Monday, 2 to mark"],
      "Now: Monday at 10:00 AM, 2 to mark.",
    ],
    [
      "done for the day",
      withTimes(["2027-01-04T08:00", 2, 0], ["2027-01-05T08:00", 2, 2]),
      ["Tuesday", "8:00", "AM"],
      "Next dose on Tuesday at 8:00 AM, 2 doses.",
    ],
    [
      "only tomorrow left, and something not marked",
      withTimes(["2027-01-04T08:00", 2, 1], ["2027-01-05T08:00", 2, 2]),
      ["Tuesday", "8:00", "AM", "Monday, 1 still to mark"],
      "Next dose on Tuesday at 8:00 AM, 2 doses. 1 still to mark on Monday.",
    ],
  ])("%s", async (_, what, texts, said) => {
    keep(what);
    expect(await see()).toMatchObject({ texts, said });
  });

  it("is over a day old, of another time zone, or from a clock that was set back", async () => {
    keep(ALL);
    const old = { texts: ["Today", t("en", "widget.old")], said: t("en", "widget.said.old") };
    at("2027-01-05T07:31");
    expect(await see()).toMatchObject(old);
    at("2027-01-04T07:20");
    expect(await see()).toMatchObject(old);
    at("2027-01-04T10:00");
    zone.here = "Asia/Tokyo";
    expect(await see()).toMatchObject(old);
  });

  it("just after midnight, now is still of the day before", async () => {
    at("2027-01-05T00:20");
    keep(withTimes(["2027-01-04T23:50", 1, 1], ["2027-01-05T08:00", 1, 1]));
    for (const width of [170, 330]) {
      expect((await see({ width })).texts).toEqual(["Now", "11:50", "PM", "Monday, 1 to mark"]);
    }
  });

  it("wide enough, it has the whole day", async () => {
    keep(
      withTimes(
        ["2027-01-04T08:00", 2, 0],
        ["2027-01-04T13:00", 1, 1],
        ["2027-01-04T21:00", 1, 1],
        ["2027-01-05T08:00", 2, 2],
      ),
    );
    const { texts, said } = await see({ width: 330 });
    expect(texts).toEqual([
      ...["Monday", "2 of 4 marked", "8:00 AM", "2 marked"],
      ...["Now", "1:00 PM", "1 dose", "9:00 PM", "1 dose"],
    ]);
    expect(said).toBe(
      "Monday, 2 of 4 marked. 8:00 AM, 2 marked. Now. 1:00 PM, 1 dose. 9:00 PM, 1 dose.",
    );
    at("2027-01-04T13:10");
    expect((await see({ width: 330 })).texts.slice(2)).toEqual([
      ...["8:00 AM", "2 marked", "Now", "1:00 PM", "1 to mark", "9:00 PM", "1 dose"],
    ]);
    // With large letters it is the small one again.
    expect((await see({ width: 330, fontScale: 1.3 })).texts[0]).toBe("Now");
  });

  it("the day that is done says what comes next, with its day", async () => {
    keep(withTimes(["2027-01-04T08:00", 2, 0], ["2027-01-05T08:00", 2, 2]));
    const { texts, said } = await see({ width: 330 });
    expect(texts).toEqual(["Monday", "2 of 2 marked", "8:00 AM", "2 marked", "Tuesday, 8:00 AM"]);
    expect(said).toContain("Next dose on Tuesday at 8:00 AM, 2 doses.");
  });

  it("has at most four times, and says how many others there are", async () => {
    const hours = ["06", "07", "08", "12", "16", "20"];
    keep(withTimes(...hours.map((hour) => [`2027-01-04T${hour}:00`, 1, 1] as [string, 1, 1])));
    const { texts } = await see({ width: 340 });
    expect(texts).toContain("3 earlier times");
    expect(texts).toEqual(expect.arrayContaining(["12:00 PM", "4:00 PM", "8:00 PM"]));
    // Before the first one, those at the end have to wait.
    keep({
      ...withTimes(...hours.map((hour) => [`2027-01-05T${hour}:00`, 1, 1] as [string, 1, 1])),
      ...{ writtenAt: "2027-01-04T20:00:00.000Z", freshUntil: "2027-01-05T20:00:00.000Z" },
    });
    at("2027-01-05T05:00");
    const early = (await see({ width: 340 })).texts;
    expect(early).toEqual(expect.arrayContaining(["6:00 AM", "7:00 AM", "8:00 AM"]));
    expect(early).toContain("3 later times");
  });

  it("writes times as the country of the phone does", async () => {
    keep(withTimes(["2027-01-04T13:00", 2, 2]));
    zone.locale = "en-GB";
    expect((await see()).texts).toEqual(["Next dose", "13:00", "Monday, 2 doses"]);
  });

  it("opens the day, and only that, wherever it is pressed", async () => {
    for (const what of [null, ALL, glance("glance.private")]) {
      keep(what);
      const { light } = await see({ width: 330 });
      const press = allOf(light).filter(({ props }) => props.clickAction);
      expect(press).toEqual([light]);
      expect(light.props).toMatchObject({
        clickAction: "OPEN_URI",
        clickActionData: { uri: "familia://doses" },
      });
    }
  });

  it("keeps the count of what is open earlier for as long as it has room without the day", async () => {
    keep(withTimes(["2027-01-04T08:00", 1, 1], ["2027-01-04T21:00", 1, 1]));
    for (const [width, height, fontScale] of [
      [110, 110, 0.85],
      [150, 150, 1.3],
      [160, 190, 1.5],
    ] as const) {
      // The day is never left out: it goes above the time.
      expect(await see({ width, height, fontScale }), `${width} x ${height}`).toMatchObject({
        texts: ["Monday", "9:00", "PM", "1 earlier to mark"],
        said: "Next dose on Monday at 9:00 PM, 1 dose. 1 still to mark on Monday.",
      });
    }
    // 2 x 2 cells with the largest letters: the last line goes first, and is still said.
    expect(await see({ width: 179, height: 212, fontScale: 2 })).toMatchObject({
      texts: ["Monday", "9:00", "PM"],
      said: "Next dose on Monday at 9:00 PM, 1 dose. 1 still to mark on Monday.",
    });
  });
});

describe("the check-in", () => {
  const CheckIn = (some: Some = {}) => see({ widgetName: "CheckIn", ...some });
  const asks = { texts: ["How are you today?", "Start"], said: "Start a check-in." };

  it("asks, and never says that there was none", async () => {
    for (const what of [null, "{", "glance.private", "glance.not-checked-in"]) {
      keep(what && what !== "{" ? glance(what) : what);
      expect(await CheckIn()).toMatchObject(asks);
    }
    // The next day, and once it is old.
    keep(ALL);
    at("2027-01-05T00:01");
    expect(await CheckIn()).toMatchObject(asks);
    at("2027-01-06T08:00");
    expect(await CheckIn()).toMatchObject(asks);
  });

  it("with its switch on, says when the one of that day was saved", async () => {
    keep(ALL);
    expect(await CheckIn()).toMatchObject({
      texts: ["Saved Monday, 7:10 AM", "Start"],
      said: "Check-in saved on Monday at 7:10 AM. Start another one.",
    });
  });

  it("in one line it only has its name", async () => {
    keep(ALL);
    const { texts, said, light } = await CheckIn({ width: 110, height: 40 });
    expect({ texts, said }).toEqual({ texts: ["Check-in"], said: "Start a check-in." });
    expect(light.props.clickActionData).toEqual({ uri: "familia://check-in" });
  });

  it("has the sky of the hour, also on a dark phone", async () => {
    const grounds = new Set<unknown>();
    for (const hour of ["06", "12", "18", "23"]) {
      at(`2027-01-04T${hour}:00`);
      const { light, dark } = await CheckIn();
      expect(dark).toEqual(light);
      grounds.add((light.props.style as { backgroundColor: string }).backgroundColor);
    }
    expect(grounds.size).toBe(4);
  });

  /** The picture of the sky, and the numbers in it. */
  const skyIn = (light: Tree) => {
    const { svg, style } = allOf(light).find(({ type }) => type === "SvgWidget")?.props ?? {};
    const text = String(svg);
    const numbersOf = (from: string, to: string) => {
      const start = text.indexOf(from) + from.length;
      return text.slice(start, text.indexOf(to, start)).split(" ").map(Number);
    };
    const frame = text.slice(0, text.indexOf(">"));
    const circles = text.split("<circle ");
    const sun = (circles.at(-1) ?? "").split('"');
    const [left = NaN, top = NaN] = numbersOf("translate(", ")");
    const [across = NaN, up = NaN] = numbersOf("scale(", ")");
    return {
      ...{ frame, style: style as { width: string; height: number } },
      sun: { x: Number(sun[1]), y: Number(sun[3]), size: Number(sun[5]) },
      hills: { left, top, across, up },
    };
  };
  const HOURS = ["06", "12", "18", "23"];
  /** From the smallest one with a sky to all of a tablet, wide and tall. */
  const SKY_SIZES = [
    ...[110, 179, 250, 330, 412, 800].flatMap((width) =>
      [110, 130, 170, 212, 330, 640].map((height) => [width, height] as const),
    ),
  ];

  it("has a sky as wide as itself, with a round sun, at every size", async () => {
    keep(ALL);
    for (const hour of HOURS) {
      at(`2027-01-04T${hour}:00`);
      for (const [width, height] of SKY_SIZES) {
        for (const fontScale of [1, 2]) {
          const about = `at ${hour}, ${width} x ${height}, letters ${fontScale}`;
          const { light, texts } = await CheckIn({ width, height, fontScale });
          if (texts[0] === "Check-in") continue;
          const { frame, style, sun, hills } = skyIn(light);
          // Without its own size, Android makes a square of it, and puts that in the middle.
          expect(frame, about).toContain(` width="${width}" height="${style.height}"`);
          expect(frame, about).toContain(` viewBox="0 0 ${width} ${style.height}"`);
          expect(style.width, about).toBe("match_parent");
          expect(sun.size, about).toBeGreaterThanOrEqual(4);
          expect(sun.y - sun.size, about).toBeGreaterThan(0);
          expect(sun.x + sun.size, about).toBeLessThan(width);
          // The hills go from edge to edge and down to the ground, and are never steeper than drawn.
          expect(hills.left, about).toBeLessThanOrEqual(0);
          expect(hills.left + 400 * hills.across, about).toBeGreaterThanOrEqual(width - 0.01);
          expect(hills.top + 120 * hills.up, about).toBeCloseTo(style.height);
          expect(hills.up / hills.across, about).toBeLessThanOrEqual(1.21);
        }
      }
    }
  });

  it("never has only a scrap of sky: before that, the button goes", async () => {
    keep(ALL);
    for (const [width, height] of SKY_SIZES) {
      for (const fontScale of [0.85, 1, 1.3, 1.5, 2]) {
        const { light, texts } = await CheckIn({ width, height, fontScale });
        if (texts[0] === "Check-in") continue;
        const { style } = skyIn(light);
        const about = `${width} x ${height}, letters ${fontScale}`;
        expect(style.height, about).toBeGreaterThanOrEqual(Math.max(24, height / 5));
      }
    }
    const large = await CheckIn({ width: 179, height: 212, fontScale: 2 });
    expect(large).toMatchObject({
      texts: ["Saved Monday, 7:10 AM"],
      said: "Check-in saved on Monday at 7:10 AM. Start another one.",
    });
    const { style } = allOf(large.light).find(({ type }) => type === "TextWidget")?.props ?? {};
    // Large letters are there because somebody needs them.
    expect((style as { fontSize: number }).fontSize).toBeGreaterThanOrEqual(0.85 * 2 * 17);
    expect((await CheckIn({ width: 179, height: 212 })).texts).toContain("Start");
  });
});

describe("the emergency card", () => {
  const Card = (some: Some = {}) => see({ widgetName: "EmergencyCard", ...some });
  const wide = { width: 330, height: 170 };
  const closed = { texts: ["Emergency card", "Open"], said: "Open emergency card." };

  it("only leads to the card, until its switch is on", async () => {
    for (const what of [null, "{", "glance.private", "glance.next-dose"]) {
      keep(what && what !== "{" ? glance(what) : what);
      expect(await Card()).toMatchObject(closed);
      expect(await Card(wide)).toMatchObject(closed);
    }
    // The small one never has more: it has no room for "not verified".
    keep(ALL);
    const { light, ...rest } = await Card();
    expect(rest).toMatchObject(closed);
    expect(light.props.clickActionData).toEqual({ uri: "familia://card" });
  });

  it("wide enough, it has all allergies with their date", async () => {
    keep(ALL);
    const { texts, said, light, dark } = await Card(wide);
    expect(texts).toEqual([
      ...["Allergies", "Example allergy A, Example allergy B"],
      ...["Entered by the patient, not verified.", "Updated 28 December 2026"],
    ]);
    expect(said).toBe(
      "Emergency card. Allergies: Example allergy A, Example allergy B. Entered by the patient, not verified. Updated 28 December 2026.",
    );
    // White with an edge of ink, also on a dark phone.
    expect(dark).toEqual(light);
    expect(light.props.style).toMatchObject({ backgroundColor: "#FFFFFF", borderWidth: 2 });
  });

  it("says only how many, if one may not be named", async () => {
    keep(glance("glance.allergies-not-named"));
    const { texts, said } = await Card(wide);
    const { count } = glance("glance.allergies-not-named").allergies ?? expect.fail();
    expect(texts[1]).toBe(
      count === 1 ? t("en", "widget.card.count.one") : t("en", "widget.card.count", { count }),
    );
    expect(said).toContain(texts[1]);
    expect(texts.at(-1)).toMatch(/^Updated /);
  });

  it("never cuts them: if one has no room, it says only how many", async () => {
    const names = Array.from({ length: 12 }, (_, n) => `A rather long made-up allergy ${n}`);
    const { allergies } = ALL;
    keep({ ...ALL, allergies: allergies && { ...allergies, names, count: 12 } });
    const { texts, said } = await Card(wide);
    expect(texts[1]).toBe("12 allergies. Open the card to read them.");
    expect(said).not.toContain("made-up");
    // Fewer have room with larger letters.
    const three = names.slice(0, 3);
    keep({ ...ALL, allergies: allergies && { ...allergies, names: three, count: 3 } });
    expect((await Card(wide)).texts[1]).toContain("made-up allergy 2");
    expect((await Card({ ...wide, fontScale: 1.5 })).texts[1]).not.toContain("made-up");
  });

  it("says that none on the card doesn't mean that there are none", async () => {
    keep(glance("glance.no-allergies"));
    expect((await Card(wide)).texts[1]).toBe(t("en", "emergency.card.noAllergies"));
  });

  it("keeps them for 30 days, also in another time zone, and then no longer", async () => {
    keep(ALL);
    zone.here = "Asia/Tokyo";
    at("2027-02-03T07:29");
    expect((await Card(wide)).texts[0]).toBe("Allergies");
    at("2027-02-03T07:31");
    expect(await Card(wide)).toMatchObject(closed);
  });
});

/** Everything they can be in, at every size of the letters that Android has. */
const STATES: [string, Glance | string | null][] = [
  ["nothing", null],
  ["private", glance("glance.private")],
  ["all", ALL],
  ["no times", glance("glance.no-times")],
  ["now, late", withTimes(["2027-01-04T10:00", 12, 12], ["2027-01-04T22:30", 12, 12])],
  ["next", withTimes(["2027-01-04T08:00", 9, 9], ["2027-01-04T22:30", 12, 12])],
  ["tomorrow", withTimes(["2027-01-04T08:00", 9, 1], ["2027-01-05T10:30", 1, 1])],
  ["nothing ahead", withTimes(["2027-01-04T08:00", 9, 1])],
];
const SIZES = [
  ...[
    [110, 40],
    [110, 110],
    [150, 60],
    [170, 170],
    [250, 40],
  ],
  ...[
    [179, 212],
    [250, 110],
    [250, 170],
    [330, 170],
    [400, 400],
  ],
];
/** Android makes none smaller than it says in plugins/with-glance.js. */
const sizesOf = (name: string) =>
  name === "EmergencyCard"
    ? [...SIZES, ...EDGES]
    : SIZES.filter(([, height]) => name !== "NextDose" || height >= 110);
/** Around where the allergies of the card begin to have room, in one line and in two. */
const EDGES = [250, 330].flatMap((width) =>
  [114, 116, 118, 120, 122, 138, 140, 142, 144, 146].map((height) => [width, height]),
);

describe("in every state, size and size of letters", () => {
  /** Reckoned apart from the app: how wide a line of text is, in the files of the letters. */
  const fonts = new Map<string, ReturnType<typeof readFont>>(
    Object.values(FONTS).map((name) => [name, readFont(name)]),
  );

  it.each(["NextDose", "CheckIn", "EmergencyCard"])("%s has room for all it says", async (name) => {
    for (const [state, what] of STATES) {
      keep(what);
      for (const [width, height] of sizesOf(name)) {
        for (const fontScale of [0.85, 1, 1.15, 1.3, 1.5, 2]) {
          const about = `${state}, ${width} x ${height}, letters ${fontScale}`;
          const { light, said } = await see({ widgetName: name, width, height, fontScale });
          expect(said, about).not.toBe("");
          const texts = allOf(light).filter(({ type }) => type === "TextWidget");
          expect(texts, about).not.toEqual([]);
          for (const { props } of texts) {
            // Nothing may cut it, and Android may not make it larger again.
            expect(props, about).not.toHaveProperty("truncate");
            expect(props, about).not.toHaveProperty("maxLines");
            expect(props.allowFontScaling, about).toBe(false);
            const { fontFamily, fontSize } = props.style as Letters;
            for (const word of String(props.text).split(" ")) {
              const wide = (fonts.get(fontFamily)?.(word) ?? Infinity) * fontSize;
              expect(wide, `${about}: ${word}`).toBeLessThanOrEqual(width - 16);
            }
          }
          expect(highOf(light, width), about).toBeLessThanOrEqual(height);
        }
      }
    }
  });

  type Letters = { fontFamily: string; fontSize: number; lineHeight: number };
  /** The least that it needs, as Android lays it out. */
  function highOf({ type, props, children }: Tree, width: number): number {
    const style = (props.style ?? {}) as Record<string, number | string | undefined>;
    const number = (key: string) => (typeof style[key] === "number" ? (style[key] as number) : 0);
    // The library adds the frame to the padding.
    const frame = 2 * number("borderWidth");
    const inner =
      (typeof style.width === "number" ? style.width : width) -
      frame -
      2 * (number("padding") || number("paddingHorizontal")) -
      number("paddingLeft") -
      number("paddingRight");
    const around =
      frame +
      2 * (number("padding") || number("paddingVertical")) +
      number("paddingBottom") +
      number("marginTop");
    if (typeof style.height === "number") return style.height;
    if (type === "TextWidget") {
      const { fontFamily, fontSize, lineHeight } = props.style as Letters;
      const wide = fonts.get(fontFamily) ?? expect.fail();
      let [lines, line] = [1, ""];
      for (const word of String(props.text).split(" ")) {
        const longer = line ? `${line} ${word}` : word;
        if (wide(longer) * fontSize <= inner) line = longer;
        else [lines, line] = [lines + 1, word];
      }
      return (lines - 1) * lineHeight + 1.41 * fontSize - 0.5;
    }
    const highs = children.map((child) => highOf(child, inner));
    const isBeside = style.flexDirection === "row" || type === "OverlapWidget";
    return around + (isBeside ? Math.max(0, ...highs) : highs.reduce((a, b) => a + b, 0));
  }

  it("the name of the day is wherever a time is", async () => {
    const days = /Monday|Tuesday/;
    for (const [state, what] of STATES) {
      keep(what);
      for (const [width, height] of SIZES) {
        for (const fontScale of [1, 2]) {
          for (const widgetName of ["NextDose", "CheckIn"]) {
            const { texts, said } = await see({ widgetName, width, height, fontScale });
            for (const all of [texts.join(" "), said]) {
              if (!/\d:\d\d/.test(all)) continue;
              expect(all, state).toMatch(days);
              expect(all, state).not.toMatch(/today|tomorrow/i);
            }
          }
        }
      }
    }
  });
});

it("a full and an empty account look the same while the switches are off", async () => {
  const { turn, writtenAt, freshUntil, timeZone } = ALL;
  for (const widgetName of ["NextDose", "CheckIn", "EmergencyCard"]) {
    keep(glance("glance.private"));
    const empty = await see({ widgetName, width: 330 });
    keep({ v: 1, turn, writtenAt, freshUntil, timeZone });
    expect(await see({ widgetName, width: 330 })).toEqual(empty);
  }
});

describe("drawing", () => {
  it("asks nobody anything, also if Android starts it without the app", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    keep(ALL);
    const actions = ["WIDGET_ADDED", "WIDGET_UPDATE", "WIDGET_RESIZED"] as const;
    for (const widgetName of ["NextDose", "CheckIn", "EmergencyCard"]) {
      for (const action of actions) await ask(widget({ widgetName }), action);
    }
    await ask(widget(), "WIDGET_DELETED");
    expect(fetch).not.toHaveBeenCalled();
    Object.values(api).forEach((call) => expect(call).not.toHaveBeenCalled());
    vi.unstubAllGlobals();
  });

  it("sets when to draw again, and none once the last widget is gone", async () => {
    keep(ALL);
    await see();
    // The dose at 20:00.
    const next = new Date("2027-01-04T20:00:00+01:00").getTime();
    expect(phone.calls).toEqual([`drawAgainAt ${next}`]);
    newHome(widget());
    await ask(widget({ widgetId: 2 }), "WIDGET_DELETED");
    expect(phone.calls).toHaveLength(1);
    newHome();
    await ask(widget(), "WIDGET_DELETED");
    expect(phone.calls.at(-1)).toBe("drawAgainAt null");
  });

  it("follows a switch, and goes back to the first look when they sign out", async () => {
    kept.clear();
    newHome(
      widget({ width: 330 }),
      widget({ widgetName: "CheckIn", widgetId: 2 }),
      widget({ widgetName: "EmergencyCard", widgetId: 3, width: 330 }),
    );
    api.getComingDoses.mockResolvedValue({
      now: "2027-01-04T10:00",
      hasTimes: true,
      doses: [
        {
          medicationId: "00000000-0000-4000-8000-000000000001",
          ...{ at: "2027-01-04T13:00", state: "open" },
        },
      ],
    });
    zone.here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    vi.setSystemTime(new Date(2027, 0, 4, 10));
    const texts = (id: number) => textsIn(drawn.get(id)?.light ?? expect.fail("not drawn"));
    await turnSwitch("nextDose", true);
    expect(texts(1)).toContain("1:00 PM");
    await turnSwitch("nextDose", false);
    expect(texts(1)).toContain(t("en", "widget.dose.private"));
    await turnSwitch("nextDose", true);
    await forget("signedOut");
    expect(texts(1)).toContain(t("en", "widget.start"));
    expect(texts(2)).toEqual(["How are you today?", "Start"]);
    expect(texts(3)).toEqual(["Emergency card", "Open"]);
    expect(phone.calls.at(-1)).toBe("drawAgainAt null");
    expect(home).toHaveLength(3);
  });

  describe("when they sign out", () => {
    beforeEach(async () => {
      kept.clear();
      zone.here = Intl.DateTimeFormat().resolvedOptions().timeZone;
      vi.setSystemTime(new Date(2027, 0, 4, 10));
      api.listCheckIns.mockResolvedValue([{ scoredAt: new Date().toISOString() }]);
      newHome(
        widget(),
        widget({ widgetName: "CheckIn", widgetId: 2 }),
        widget({ widgetName: "EmergencyCard", widgetId: 3 }),
      );
      // Nothing is left of the test before.
      await forget("signedOut");
      await turnSwitch("checkIn", true);
      expect(texts()).toContain("Saved Monday, 10:00 AM");
      order.length = 0;
    });
    const texts = () => textsIn(drawn.get(2)?.light ?? expect.fail("not drawn"));
    const ids = () => order.map(({ id }) => id);

    it("those that showed something go first, and each is drawn once", async () => {
      // The app does both: the one of api.ts, and the one of a screen without anyone.
      await Promise.all([forget("signedOut"), forget("ended")]);
      expect(texts()).toEqual(["How are you today?", "Start"]);
      expect(ids()).toEqual([2, 1, 3]);
    });

    it("without anything that was shown, the one with the sky goes last", async () => {
      await turnSwitch("checkIn", false);
      order.length = 0;
      await forget("signedOut");
      expect(ids()).toEqual([1, 3, 2]);
    });

    it("draws again if something may be left, or was written since", async () => {
      lock.isOn = true;
      await expect(forget("signedOut")).rejects.toThrow();
      lock.isOn = false;
      order.length = 0;
      await forget("ended");
      expect(ids()).toHaveLength(3);
      await turnSwitch("checkIn", true);
      expect(texts()).toContain("Saved Monday, 10:00 AM");
      await forget("signedOut");
      expect(texts()).toEqual(["How are you today?", "Start"]);
    });
  });

  it("makes one picture, and not two, of what is the same on a dark phone", async () => {
    keep(ALL);
    for (const [some, pictures] of [
      [{ widgetName: "CheckIn" }, 1],
      [{ widgetName: "CheckIn", height: 50 }, 2],
      [{ widgetName: "EmergencyCard", width: 330 }, 1],
      [{}, 2],
    ] as const) {
      order.length = 0;
      await see(some);
      expect(order, JSON.stringify(some)).toEqual([{ id: 1, pictures }]);
    }
  });

  it("takes away what a failed drawing has left, the next time the app opens", async () => {
    kept.clear();
    newHome(widget({ widgetName: "EmergencyCard", width: 330 }));
    const texts = () => textsIn(drawn.get(1)?.light ?? expect.fail("not drawn"));
    api.shownEmergencyCard.mockResolvedValue({
      card: {
        ...{ country: "GB", updatedAt: "2026-12-28T10:00:00.000Z" },
        allergies: [{ name: "Example allergy", status: "active" }],
      },
      hasSensitiveAllergy: false,
    });
    await turnSwitch("allergies", true);
    expect(texts()).toContain("Example allergy");
    broken.is = true;
    await turnSwitch("allergies", false);
    expect(texts()).toContain("Example allergy");
    broken.is = false;
    await refresh();
    expect(texts()).toEqual(["Emergency card", "Open"]);
  });

  it("draws what is there at once, before the API answers", async () => {
    kept.clear();
    newHome(widget({ width: 330 }));
    api.getComingDoses.mockRejectedValue(new TypeError("Network failed"));
    await turnSwitch("nextDose", true);
    drawn.clear();
    let fail = (_: Error) => {};
    api.getComingDoses.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const opened = refresh();
    await vi.waitFor(() => expect(drawn.has(1)).toBe(true));
    fail(new TypeError("Network failed"));
    await opened;
  });
});

describe("the next change", () => {
  const next = (what: Glance | null, now: string, where = "Europe/Madrid") =>
    nextChange(what, new Date(`${now}:00+01:00`), where)?.toISOString() ?? null;
  const day = withTimes(["2027-01-04T08:00", 1, 1], ["2027-01-04T20:00", 1, 1]);
  const { nextDose, checkIn, allergies, ...bare } = day;

  it("is a dose time, an hour after it, midnight, or when it is too old", () => {
    expect(next(day, "2027-01-04T07:45")).toBe("2027-01-04T07:00:00.000Z");
    expect(next(day, "2027-01-04T08:00")).toBe("2027-01-04T08:00:00.000Z");
    expect(next(day, "2027-01-04T21:30")).toBe("2027-01-04T23:00:00.000Z");
    expect(next(day, "2027-01-05T00:30")).toBe("2027-01-05T06:30:01.000Z");
    expect(next(day, "2027-01-05T09:00")).toBe("2027-02-03T06:30:01.000Z");
    expect(next({ ...bare, checkIn }, "2027-01-04T09:00")).toBe("2027-01-04T23:00:00.000Z");
  });

  it("is only about what is shown", () => {
    expect(next({ ...bare, allergies }, "2027-01-04T07:45")).toBe("2027-02-03T06:30:01.000Z");
    expect(next({ ...bare, nextDose }, "2027-01-04T07:45", "Asia/Tokyo")).toBeNull();
    expect(next(bare, "2027-01-04T07:45")).toBeNull();
    expect(next(null, "2027-01-04T07:45")).toBeNull();
    expect(next({ ...bare, nextDose }, "2027-01-06T07:45")).toBeNull();
  });
});

/** How wide letters are in the file of a font, as a part of their size. */
function readFont(name: string): (words: string) => number {
  const all = readFileSync(
    fileURLToPath(new URL(`../src/assets/fonts/${name}.ttf`, import.meta.url)),
  );
  const tables = Array.from({ length: all.readUInt16BE(4) }, (_, i) => 12 + i * 16);
  const table = (tag: string) => {
    const found = tables.find((one) => all.toString("latin1", one, one + 4) === tag);
    return all.readUInt32BE((found ?? expect.fail(tag)) + 8);
  };
  const cmap = table("cmap");
  const parts = Array.from({ length: all.readUInt16BE(cmap + 2) }, (_, i) => cmap + 4 + i * 8);
  const map = parts
    .map((one) => cmap + all.readUInt32BE(one + 4))
    .find((one) => all.readUInt16BE(one) === 4);
  if (map === undefined) return expect.fail("no letters");
  const count = all.readUInt16BE(map + 6);
  const glyphOf = (code: number): number => {
    for (let at = 0; at < count; at += 2) {
      if (all.readUInt16BE(map + 14 + at) < code) continue;
      const start = all.readUInt16BE(map + 16 + count + at);
      if (start > code) return 0;
      const delta = all.readUInt16BE(map + 16 + 2 * count + at);
      const range = map + 16 + 3 * count + at;
      const offset = all.readUInt16BE(range);
      if (offset === 0) return (code + delta) % 65536;
      const glyph = all.readUInt16BE(range + offset + 2 * (code - start));
      return glyph === 0 ? 0 : (glyph + delta) % 65536;
    }
    return 0;
  };
  const last = all.readUInt16BE(table("hhea") + 34) - 1;
  const units = all.readUInt16BE(table("head") + 18);
  const widths = table("hmtx");
  return (words) =>
    [...words].reduce((sum, letter) => {
      const glyph = Math.min(glyphOf(letter.codePointAt(0) ?? 0), last);
      return sum + all.readUInt16BE(widths + 4 * glyph) / units;
    }, 0);
}

it("reckons with letters that are at least as wide as they are", () => {
  const used = new Set(Object.values(LETTERS).map(({ fontFamily }) => fontFamily));
  for (const name of used) {
    const wide = readFont(name);
    WIDTHS.forEach((width, at) => {
      const letter = String.fromCharCode(32 + at);
      expect(width / 100, `${name} ${letter}`).toBeGreaterThanOrEqual(wide(letter));
    });
  }
  expect(WIDTHS).toHaveLength(95);
});
