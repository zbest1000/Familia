// Getting a link of ours from a code or from a field: when the camera is on, and what stays of it.

import { t } from "@familia/copy";
import { encode } from "jpeg-js";
import { Linking, Platform } from "react-native";
import { act } from "react-test-renderer";
import { encode as draw } from "uqr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onErrand } from "../src/lib/lock/away";
import { readCode } from "../src/lib/read-code";
import { keepNoCopies } from "../src/records/picked";
import { Screen } from "../src/ui";
import { ScanOrPaste } from "../src/ui/ScanOrPaste";

import { camera, Camera, newCamera } from "./camera";
import { onPhone } from "./files";
import {
  close,
  field,
  goTo,
  press,
  pressablesWithoutNameOrRoom,
  root,
  show,
  type,
  words,
} from "./helpers";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api: {}, signOut: vi.fn(), onAuthChange: vi.fn() }));
const here = { focused: true };
vi.mock("@react-navigation/native", async (real) => ({
  ...(await real<object>()),
  useIsFocused: () => here.focused,
}));

const TOKEN = "aB3_-".repeat(8) + "xyz";
const OURS = `http://localhost:3001/join#${TOKEN}`;
const SCAN = t("en", "join.scan");
const STOP = t("en", "join.closeCamera");
const LINK = t("en", "join.paste");
const OPEN = t("en", "join.openLink");

/** A picture of 640 by 480, with a code of this text in the middle, or none. */
function picture(text: string | null, [width, height] = [640, 480]): Uint8Array {
  const pixels = Buffer.alloc(width * height * 4, 200);
  if (text !== null) {
    const { size, data } = draw(text, { ecc: "M", border: 4 });
    const one = Math.floor((height * 0.6) / size);
    const [left, top] = [(width - one * size) >> 1, (height - one * size) >> 1];
    for (let y = 0; y < one * size; y++) {
      for (let x = 0; x < one * size; x++) {
        const isDark = data[Math.floor(y / one)]?.[Math.floor(x / one)];
        pixels.fill(
          isDark ? 20 : 240,
          ((top + y) * width + left + x) * 4,
          ((top + y) * width + left + x) * 4 + 4,
        );
      }
    }
  }
  return new Uint8Array(encode({ width, height, data: pixels }, 50).data);
}

const onToken = vi.fn();
const open = () =>
  show(
    <Screen title="Join">
      <ScanOrPaste path="/join" onToken={onToken} />
    </Screen>,
  );
/** Whether the camera is on. */
const isOn = () => view() !== undefined;
const view = () => root().findAll((node) => String(node.type) === "CameraView")[0];
const wait = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const until = (isSo: () => void) =>
  vi.waitFor(
    async () => {
      await wait(20);
      isSo();
    },
    { timeout: 8000 },
  );

beforeEach(() => {
  newCamera();
  onPhone.clear();
  onToken.mockClear();
  here.focused = true;
});
afterEach(async () => {
  await close();
  Platform.OS = "ios";
});

describe("reading a picture", () => {
  it("finds the code in the middle of it, and nothing where there is none", async () => {
    expect(await readCode(picture(OURS))).toBe(OURS);
    expect(await readCode(picture(null))).toBeNull();
  });

  it("refuses one that would keep the phone busy for long", async () => {
    await expect(readCode(picture(null, [2400, 1800]))).rejects.toThrow();
  });
});

it("asks for the camera only after the press, and that excuses a moment away", async () => {
  await open();
  expect(camera.asked).toBe(0);
  expect(isOn()).toBe(false);
  let was = false;
  vi.spyOn(Camera, "requestCameraPermissionsAsync").mockImplementationOnce(async () => {
    was = onErrand();
    return { granted: true };
  });
  await press(SCAN);
  expect(was).toBe(true);
  expect(onErrand()).toBe(false);
  expect(isOn()).toBe(true);
  expect(words()).toContain(t("en", "join.scanning"));
  expect(pressablesWithoutNameOrRoom()).toEqual([]);
});

it("says so if they refuse, with the way to the settings, and pasting still works", async () => {
  camera.allows = false;
  const settings = vi.spyOn(Linking, "openSettings");
  await open();
  await press(SCAN);
  expect(words()).toContain(t("en", "phone.join.cameraRefused"));
  expect(isOn()).toBe(false);
  await press(t("en", "reminders.phone.off.open"));
  expect(settings).toHaveBeenCalledOnce();
  await type(LINK, OURS);
  await press(OPEN);
  expect(onToken).toHaveBeenCalledExactlyOnceWith(TOKEN);
});

it("says what to do if it finds nothing for a while", async () => {
  await open();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await press(SCAN);
    expect(words()).toContain(t("en", "join.scanning"));
    await act(async () => void vi.advanceTimersByTime(8000));
    expect(words()).toContain(t("en", "phone.join.nothingYet"));
    expect(isOn()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
  expect(words()).toContain(t("en", "phone.join.pasteHint"));
});

describe("on an iPhone", () => {
  const sees = (data: string) => act(async () => view()?.props.onBarcodeScanned({ data }));

  it("the camera looks only for QR codes, and stops at the first one", async () => {
    await open();
    await press(SCAN);
    expect(view()?.props.barcodeScannerSettings).toEqual({ barcodeTypes: ["qr"] });
    const { onBarcodeScanned } = view()?.props as { onBarcodeScanned: (of: object) => void };
    await act(async () => {
      onBarcodeScanned({ data: OURS });
      onBarcodeScanned({ data: OURS });
    });
    expect(onToken).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(isOn()).toBe(false);
    expect(camera.pictures).toEqual([]);
  });

  it("a code of something else stops it too, and nothing of that is shown", async () => {
    await open();
    await press(SCAN);
    await sees("https://evil.test/join#secret");
    expect(isOn()).toBe(false);
    expect(onToken).not.toHaveBeenCalled();
    expect(words()).toContain(t("en", "join.otherSite"));
    expect(words()).not.toMatch(/evil|secret/);
    await press(SCAN);
    expect(words()).not.toContain(t("en", "join.otherSite"));
  });

  it.each(["background", "inactive"] as const)("stops when the app is %s", async (state) => {
    await open();
    await press(SCAN);
    await goTo(state);
    expect(isOn()).toBe(false);
    await goTo("active");
    expect(isOn()).toBe(false);
    expect(words()).toContain(t("en", "join.cameraStopped"));
  });

  it("stops on its button, when they go to another page, and if it doesn't work", async () => {
    await open();
    await press(SCAN);
    await press(STOP);
    expect(isOn()).toBe(false);

    await press(SCAN);
    here.focused = false;
    await goTo("active");
    await type(LINK, "a");
    expect(isOn()).toBe(false);
    here.focused = true;
    await type(LINK, "b");
    expect(isOn()).toBe(false);

    await press(SCAN);
    await act(async () => view()?.props.onMountError({ message: "broken" }));
    expect(isOn()).toBe(false);
    expect(words()).toContain(t("en", "join.cameraFailed"));
  });
});

describe("on Android", () => {
  beforeEach(() => void (Platform.OS = "android"));
  const ready = () => act(async () => view()?.props.onCameraReady());

  it("reads small silent pictures on the phone, and deletes each at once", async () => {
    camera.sees = picture(null);
    await open();
    await press(SCAN);
    expect(camera.pictures).toEqual([]);
    expect(view()?.props).toMatchObject({ pictureSize: "640x480", animateShutter: false });
    // Google's way of reading codes stays off.
    expect(view()?.props).not.toHaveProperty("onBarcodeScanned");
    expect(view()?.props).not.toHaveProperty("barcodeScannerSettings");
    await ready();
    await until(() => expect(camera.pictures.length).toBeGreaterThan(1));
    expect(camera.options[0]).toMatchObject({ shutterSound: false });
    expect(onPhone.size).toBeLessThanOrEqual(1);
    camera.sees = picture(OURS);
    await until(() => expect(onToken).toHaveBeenCalledExactlyOnceWith(TOKEN));
    expect(isOn()).toBe(false);
    expect(onPhone.size).toBe(0);
    const taken = camera.pictures.length;
    await wait(600);
    expect(camera.pictures).toHaveLength(taken);
  });

  it("deletes a picture that comes after the camera was stopped, without looking at it", async () => {
    let come = () => {};
    camera.slow = new Promise((resolve) => (come = resolve));
    camera.sees = picture(OURS);
    await open();
    await press(SCAN);
    await ready();
    await press(STOP);
    come();
    await until(() => expect(camera.pictures).toHaveLength(1));
    await wait(200);
    expect(onPhone.size).toBe(0);
    expect(onToken).not.toHaveBeenCalled();
  });

  it("goes on after one picture that failed, and gives up after three", async () => {
    camera.sees = new Error("no picture");
    await open();
    await press(SCAN);
    await ready();
    await wait(300);
    expect(isOn()).toBe(true);
    await until(() => expect(words()).toContain(t("en", "join.cameraFailed")));
    expect(camera.options).toHaveLength(3);
    expect(isOn()).toBe(false);
  });
});

it("says below the field what is wrong with a link, and never repeats it", async () => {
  await open();
  await press(OPEN);
  expect(words()).toContain(t("en", "join.noLink"));
  await type(LINK, "https://evil.test/secret");
  expect(words()).not.toContain(t("en", "join.noLink"));
  await press(OPEN);
  expect(words()).toContain(t("en", "join.otherSite"));
  expect(words()).not.toMatch(/evil|secret/);
  expect(field(LINK).props).toMatchObject({ autoCapitalize: "none", autoCorrect: false });
  expect(onToken).not.toHaveBeenCalled();
});

it("a picture that was left behind is gone when the app starts again", () => {
  onPhone.set("file:///cache/Camera/1.jpg", new Uint8Array([1]));
  keepNoCopies();
  expect(onPhone.size).toBe(0);
});
