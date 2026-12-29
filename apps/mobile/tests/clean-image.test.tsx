// What a photo says besides the picture goes, and the picture stays as it is.

import { describe, expect, it } from "vitest";

import { cleanImage, typeOfImage } from "../src/records/clean-image";

import { JPEG, PNG, WEBP } from "./photos";

const has = (bytes: Uint8Array, what: string | number[]) =>
  Buffer.from(bytes).includes(typeof what === "string" ? what : Uint8Array.from(what));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const text = (value: string) => [...value].map((letter) => letter.charCodeAt(0));
/** 51, 30 and 26 as fractions, as EXIF writes a place: big-endian and little-endian. */
const saysWhere = (bytes: Uint8Array) =>
  /00000033000000010000001e000000010000001a|33000000010000001e000000010000001a/.test(hex(bytes));

describe("a JPEG", () => {
  const clean = cleanImage(JPEG, "image/jpeg");

  it("no longer says where, when and with what it was taken", () => {
    expect(saysWhere(JPEG)).toBe(true);
    for (const what of ["PhoneModel9", "at home", "2026"]) {
      expect(has(JPEG, what)).toBe(true);
      expect(has(clean, what)).toBe(false);
    }
    expect(saysWhere(clean)).toBe(false);
  });

  it("still says which way up it is, and has the whole picture", () => {
    expect(has(clean, [0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6])).toBe(true);
    // From the first table to the end, all as it was, but for the comment.
    const picture = hex(JPEG).slice(hex(JPEG).indexOf("ffdb"));
    expect(hex(clean).endsWith(picture)).toBe(true);
    // Once more changes nothing.
    expect(hex(cleanImage(clean, "image/jpeg"))).toBe(hex(clean));
  });

  it("loses what a phone puts after its end, such as a film", () => {
    const longer = Uint8Array.from([...JPEG, ...text("....ftypmp42 +51.5074-000.1278/")]);
    expect(hex(cleanImage(longer, "image/jpeg"))).toBe(hex(clean));
  });

  it("isn't taken if it has no picture", () => {
    expect(() => cleanImage(JPEG.subarray(0, 60), "image/jpeg")).toThrow();
    expect(() => cleanImage(Uint8Array.of(0xff, 0xd8, 0xff), "image/jpeg")).toThrow();
  });
});

it("cleans a PNG and a WebP", () => {
  for (const [bytes, type] of [
    [PNG, "image/png"],
    [WEBP, "image/webp"],
  ] as const) {
    const clean = cleanImage(bytes, type);
    expect(typeOfImage(clean)).toBe(type);
    expect(saysWhere(bytes)).toBe(true);
    expect(saysWhere(clean)).toBe(false);
    expect(has(bytes, "PhoneModel9")).toBe(true);
    expect(has(clean, "PhoneModel9")).toBe(false);
    expect(has(clean, "at home")).toBe(false);
    expect(() => cleanImage(bytes.subarray(0, 40), type)).toThrow();
  }
  // The length that it says is its own, and it doesn't say any more that there is EXIF.
  const clean = Buffer.from(cleanImage(WEBP, "image/webp"));
  expect(clean.readUInt32LE(4)).toBe(clean.length - 8);
  expect(clean.toString("latin1", 12, 16)).toBe("VP8X");
  expect(clean.readUInt8(20) & 0x0c).toBe(0);
});

// ---- A HEIC file, as iPhones build them, but with words in place of the picture ----

const u16 = (value: number) => [value >> 8, value & 255];
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value & 0xffff)];
const box = (name: string, content: number[]) => [
  ...u32(content.length + 8),
  ...text(name),
  ...content,
];
const infe = (id: number, type: string) =>
  box("infe", [2, 0, 0, 0, ...u16(id), 0, 0, ...text(type), 0]);

function heic({ brand = "heic", infeVersion = 2 } = {}) {
  const parts = [
    { id: 1, type: "hvc1", says: "THE PICTURE" },
    { id: 2, type: "Exif", says: "exif +51.5074" },
    { id: 3, type: "mime", says: "xmp at home" },
  ];
  const ftyp = box("ftyp", [...text(brand), 0, 0, 0, 0, ...text("mif1"), ...text(brand)]);
  const names = parts.flatMap(({ id, type }) => infe(id, type));
  names[8] = infeVersion;
  const metaWith = (from: number) => {
    let at = from;
    const places = parts.flatMap(({ id, says }) => {
      const place = [...u16(id), ...u16(0), ...u16(1), ...u32(at), ...u32(says.length)];
      at += says.length;
      return place;
    });
    return box("meta", [
      ...[0, 0, 0, 0],
      ...box("iinf", [0, 0, 0, 0, ...u16(parts.length), ...names]),
      ...box("iloc", [0, 0, 0, 0, 0x44, 0x00, ...u16(parts.length), ...places]),
    ]);
  };
  const mdat = box("mdat", text(parts.map(({ says }) => says).join("")));
  const meta = metaWith(ftyp.length + metaWith(0).length + 8);
  return Uint8Array.from([...ftyp, ...meta, ...mdat, ...box("mpvd", text("film +51.5074"))]);
}

describe("a HEIC", () => {
  it("keeps the picture where it was, and nothing of what else it says", () => {
    const bytes = heic();
    const clean = cleanImage(bytes, "image/heic");
    expect(typeOfImage(clean)).toBe("image/heic");
    expect(clean.length).toBe(bytes.length);
    expect(Buffer.from(clean).indexOf("THE PICTURE")).toBe(
      Buffer.from(bytes).indexOf("THE PICTURE"),
    );
    for (const what of ["+51.5074", "at home", "film"]) {
      expect(has(bytes, what)).toBe(true);
      expect(has(clean, what)).toBe(false);
    }
  });

  it("isn't taken if nobody can tell where that is", () => {
    expect(() => cleanImage(heic({ infeVersion: 0 }), "image/heic")).toThrow();
    expect(() => cleanImage(heic().subarray(0, 200), "image/heic")).toThrow();
    expect(() => cleanImage(heic().subarray(0, 32), "image/heic")).toThrow();
  });
});

it("knows an image by its first bytes", () => {
  expect(typeOfImage(JPEG)).toBe("image/jpeg");
  expect(typeOfImage(PNG)).toBe("image/png");
  expect(typeOfImage(WEBP)).toBe("image/webp");
  expect(typeOfImage(heic())).toBe("image/heic");
  expect(typeOfImage(heic({ brand: "avif" }))).toBeNull();
  for (const other of ["GIF89a and more", "%PDF-1.7 and more", ""]) {
    expect(typeOfImage(Uint8Array.from(text(other)))).toBeNull();
  }
});
