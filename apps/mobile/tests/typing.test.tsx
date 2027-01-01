// Someone types faster than the app answers: what they type stays as it is, in every field.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { NO_DATE } from "@familia/domain";
import { useState } from "react";
import { Platform } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CodeField, sizeOfCode } from "../src/lib/me/code-field";
import { DateField, TextField } from "../src/ui";

import { close, field, root, setPhone, show, type } from "./helpers";
import { written } from "./react-native";

import type { ReactNode } from "react";

beforeEach(() => {
  written.length = 0;
});
afterEach(async () => {
  vi.useRealTimers();
  Platform.OS = "ios";
  await close();
});

/** What a form does from outside, while a field is shown. */
let set: (text: string) => void;
let value: string;
let isBusy = false;
let setOff: (is: boolean) => void;

type Field = (of: {
  value: string;
  onChange: (text: string) => void;
  disabled: boolean;
}) => ReactNode;
function Form({ start = "", children }: { start?: string; children: Field }) {
  const [text, setText] = useState(start);
  const [disabled, setDisabled] = useState(false);
  [set, value, setOff] = [setText, text, setDisabled];
  return children({ value: text, disabled, onChange: (to) => (isBusy ? undefined : setText(to)) });
}
const NAME = "Name";
const text: Field = (of) => <TextField label={NAME} {...of} />;
const long: Field = (of) => <TextField label={NAME} lines={3} {...of} />;
const code: Field = ({ disabled: _, ...of }) => (
  <CodeField label={NAME} {...of} onReturn={() => {}} problem={null} />
);

/**
 * The keys arrive faster than the app hears of them: it is `behind` by so many. If the app then writes
 * into the field, an iPhone puts the cursor to where it was for the text that was written, and they
 * type on from there.
 */
async function typeFast(all: string, behind: number): Promise<string> {
  let inField = "";
  let cursor = 0;
  let isPutBack = false;
  const waiting: string[] = [];
  const hears = async () => {
    const before = written.length;
    await type(NAME, waiting.shift() ?? "");
    const again = written.at(-1);
    // Once is enough to mix it up. After that the letters look the same to the phone.
    if (written.length > before && !isPutBack) {
      isPutBack = true;
      cursor = (again ?? "").length;
    }
  };
  for (const key of all) {
    inField = inField.slice(0, cursor) + key + inField.slice(cursor);
    cursor += 1;
    waiting.push(inField);
    if (waiting.length > behind) await hears();
  }
  while (waiting.length > 0) await hears();
  return inField;
}

const rest = (time: number) => act(async () => void vi.advanceTimersByTime(time));

it.each([
  ["Testaminol 10 mg", text],
  ["Testaminol 10 mg", long],
  ["46500122", code],
  ["ABCDE-FGHJK-MNPQR-STUVW", code],
  ["ada.lovelace+one@example.com", text],
])("%s stays as it is typed, however late the app hears of it", async (all, one) => {
  for (const behind of [0, 1, 3, 5, 100]) {
    await show(<Form>{one}</Form>);
    expect(await typeFast(all, behind)).toBe(all);
    expect(value).toBe(all);
    expect(field(NAME).props.value).toBe(all);
    // Nothing was written into the field meanwhile, late or not.
    expect(written).toEqual([]);
  }
});

it("is a test that sees the fault: writing back what was heard mixes it up", async () => {
  // As it was on the iPhone, where every text went back into the field.
  Platform.OS = "android";
  await show(<Form>{text}</Form>);
  expect(await typeFast("Testaminol 10 mg", 5)).toBe("Tinol 10 mgestam");
});

it("what is pasted or filled in by the phone at once stays too", async () => {
  await show(<Form>{code}</Form>);
  await type(NAME, "46500122");
  expect([value, field(NAME).props.value]).toEqual(["46500122", "46500122"]);
  expect(written).toEqual([]);
});

it("a form can still empty a field, also twice, and fill it", async () => {
  await show(<Form>{text}</Form>);
  for (const typed of ["Ada", "Ada"]) {
    await type(NAME, typed);
    await act(async () => set(""));
    expect(field(NAME).props.value).toBe("");
  }
  await act(async () => set("Grace"));
  expect(field(NAME).props.value).toBe("Grace");
  await type(NAME, "Grace H");
  expect(written).toEqual(["", "", "Grace"]);
});

it("a form that takes nothing now keeps what was there", async () => {
  await show(<Form start="1234">{code}</Form>);
  isBusy = true;
  await type(NAME, "12345");
  await type(NAME, "12346");
  isBusy = false;
  expect(field(NAME).props.value).toBe("1234");
});

it("what they typed is still there when the look of the field changes", async () => {
  await show(<Form start="Saved before">{text}</Form>);
  await type(NAME, "Typed now");
  // Its letters are gray while it is saved, and then React Native writes the text again.
  await act(async () => setOff(true));
  expect(field(NAME).props.value).toBe("Typed now");
  await act(async () => setOff(false));
  await setPhone({ fontScale: 1.3 });
  expect(field(NAME).props.value).toBe("Typed now");
  expect(new Set(written)).toEqual(new Set(["Typed now"]));
});

it("a date takes only digits, and writes only where it left something out", async () => {
  function When() {
    const [date, setDate] = useState(NO_DATE);
    return <DateField label="Began" value={date} onChange={setDate} />;
  }
  await show(<When />);
  await type("Began: Year", "2");
  await type("Began: Year", "20");
  expect(written).toEqual([]);
  await type("Began: Year", "20a");
  expect(field("Began: Year").props.value).toBe("20");
  expect(written).toEqual(["20"]);
});

it("a long text is written once they rest, so that its field can grow", async () => {
  await show(<Form>{long}</Form>);
  vi.useFakeTimers();
  await type(NAME, "One");
  await rest(600);
  await type(NAME, "One two");
  await rest(600);
  expect(written).toEqual([]);
  await rest(200);
  expect(written).toEqual(["One two"]);
  await type(NAME, "One two three");
  await rest(2000);
  expect(written).toEqual(["One two"]);
  expect(field(NAME).props.value).toBe("One two three");
});

it("the letters of a code change their size when they rest, and at once if it is filled in", async () => {
  const LONG = "ABCDE-FGHJK-MNPQR-STUVW";
  const size = () =>
    (field(NAME).props.style as object[]).reduce<number>(
      (last, one) => Number(Reflect.get(one || {}, "fontSize") ?? last),
      0,
    );
  const room = 390 - 64;
  await show(<Form>{code}</Form>);
  vi.useFakeTimers();
  await typeFast(LONG, 0);
  expect(size()).toBe(sizeOfCode(1, room, 1)?.fontSize);
  await rest(800);
  expect(size()).toBe(sizeOfCode(LONG.length, room, 1)?.fontSize);
  expect(field(NAME).props.value).toBe(LONG);
  vi.useRealTimers();
  await show(<Form>{code}</Form>);
  await type(NAME, LONG);
  expect(size()).toBe(sizeOfCode(LONG.length, room, 1)?.fontSize);
});

it("names are not corrected and get no red line, and other words are", async () => {
  await show(
    <>
      <TextField label="Medicine" isName value="" onChange={() => {}} />
      <TextField label="Notes" value="" onChange={() => {}} />
    </>,
  );
  expect(field("Medicine").props).toMatchObject({ autoCorrect: false, spellCheck: false });
  expect(field("Notes").props.spellCheck).toBe(true);
  expect(root().findAll(({ type: is }) => String(is) === "TextInput")).toHaveLength(2);
});

it("no field goes past the one that knows this", () => {
  const src = fileURLToPath(new URL("../src", import.meta.url));
  const uses = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .filter((name) => /<TextInput(\n| [^|])/.test(readFileSync(`${src}/${name}`, "utf8")));
  expect(uses).toEqual(["ui/Input.tsx"]);
});
