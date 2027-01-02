// What counts as a link to join a family, or of a teen. Everything else is refused, and nothing of it is repeated.

import { en, t } from "@familia/copy";
import { afterEach, expect, it, vi } from "vitest";

import { readLink, whyNoLink, type LinkProblem } from "../src/lib/our-link";

vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { webBaseUrl: "https://app.our-app.test" } } },
}));
afterEach(() => void vi.resetModules());

const TOKEN = "aB3_-".repeat(8) + "xyz";
const OURS = `https://app.our-app.test/join#${TOKEN}`;

it("takes the link of a family, also with spaces or a line around it", () => {
  for (const text of [OURS, ` ${OURS}\n`, OURS.replace("https://app", "HTTPS://APP")]) {
    expect(readLink(text, "/join")).toEqual({ token: TOKEN });
  }
});

it("takes the whole message that the app sends, but not one with another link in it", () => {
  const message = t("en", "family.link.message", { url: OURS });
  expect(readLink(message, "/join")).toEqual({ token: TOKEN });
  expect(readLink(`${message}\nSent from my phone`, "/join")).toEqual({ token: TOKEN });
  expect(readLink(`${message} https://evil.test/`, "/join")).toEqual({ problem: "notALink" });
  expect(readLink("Look: https://evil.test/join", "/join")).toEqual({ problem: "otherSite" });
});

const WRONG: [string, LinkProblem][] = [
  ["", "none"],
  ["  \n", "none"],
  ["Rivera", "notALink"],
  [TOKEN, "notALink"],
  ["app.our-app.test/join", "notALink"],
  [`familia://join#${TOKEN}`, "notALink"],
  [`javascript:alert(1)//join#${TOKEN}`, "notALink"],
  // Another site, also one that looks a little like ours.
  [`https://evil.test/join#${TOKEN}`, "otherSite"],
  [`http://app.our-app.test/join#${TOKEN}`, "otherSite"],
  [`https://app.our-app.test:8443/join#${TOKEN}`, "otherSite"],
  [`https://app.our-app.test.evil.test/join#${TOKEN}`, "otherSite"],
  [`https://app.our-app.test@evil.test/join#${TOKEN}`, "otherSite"],
  [`https://our-app.test/join#${TOKEN}`, "otherSite"],
  // Another page of ours.
  [`https://app.our-app.test/#${TOKEN}`, "otherPage"],
  [`https://app.our-app.test/join/more#${TOKEN}`, "otherPage"],
  [`https://app.our-app.test/joined#${TOKEN}`, "otherPage"],
  [`https://app.our-app.test/guardian#${TOKEN}`, "otherPage"],
  [`https://app.our-app.test/e#${TOKEN}`, "otherPage"],
  // The right page, and not all of the secret.
  ["https://app.our-app.test/join", "cutOff"],
  [`https://app.our-app.test/join?token=${TOKEN}`, "cutOff"],
  [OURS.slice(0, -1), "cutOff"],
  [`${OURS}a`, "cutOff"],
  [`${OURS.slice(0, -1)}!`, "cutOff"],
  [`${OURS.slice(0, -3)}%20`, "cutOff"],
];
it.each(WRONG)("refuses %j: %s", (text, problem) => {
  expect(readLink(text, "/join")).toEqual({ problem });
});

it("takes the link of a teen only where that is asked for, and says so", () => {
  const teen = `https://app.our-app.test/guardian#${TOKEN}`;
  expect(readLink(teen, "/guardian")).toEqual({ token: TOKEN });
  expect(readLink(OURS, "/guardian")).toEqual({ problem: "otherPage" });
  expect(readLink(teen.slice(0, -1), "/guardian")).toEqual({ problem: "cutOff" });
  const why = (problem: LinkProblem) => whyNoLink(problem, "/guardian");
  for (const problem of ["notALink", "otherPage"] as const) {
    expect(why(problem)).toBe(t("en", "phone.teen.notALink"));
  }
  expect(why("otherSite")).toBe(t("en", "phone.teen.otherSite"));
  for (const problem of ["none", "cutOff"] as const) expect(why(problem)).not.toMatch(/famil/i);
});

it("says why in words of its own, and never with what was pasted", () => {
  for (const [text, problem] of WRONG) {
    const why = whyNoLink(problem, "/join");
    expect(Object.values(en)).toContain(why);
    expect(why).not.toMatch(/[{}]/);
    if (text.trim()) expect(why).not.toContain(text.trim());
    expect(why).not.toContain(TOKEN.slice(0, 20));
  }
  expect(whyNoLink("otherSite", "/join")).toBe(t("en", "join.otherSite"));
});

it("takes http only from the computer of a developer, also from an Android emulator", async () => {
  vi.doMock("expo-constants", () => ({
    default: { expoConfig: { extra: { webBaseUrl: "http://localhost:3001" } } },
  }));
  const { Platform } = await import("react-native");
  Platform.OS = "android";
  const { readLink: readHere } = await import("../src/lib/our-link");
  // The server writes the one, and the emulator calls the same computer the other.
  for (const host of ["localhost", "10.0.2.2"]) {
    expect(readHere(`http://${host}:3001/join#${TOKEN}`, "/join")).toEqual({ token: TOKEN });
  }
  expect(readHere(`http://localhost:3002/join#${TOKEN}`, "/join")).toEqual({
    problem: "otherSite",
  });
  expect(readHere(OURS, "/join")).toEqual({ problem: "otherSite" });
});
