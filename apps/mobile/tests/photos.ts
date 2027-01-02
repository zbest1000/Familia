// Real small photos, 24 by 16, blue and red. Each says that it was taken in London (51° 30' 26" N,
// 0° 7' 39" W), when, with a "PhoneModel9", and, but for WebP, "at home". Made with Pillow.

/* eslint-disable no-secrets/no-secrets -- the bytes of pictures */

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));

/** Lying on its side, and saved in several passes. */
export const JPEG = bytesOf(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4QDMRXhpZgAATU0AKgAAAAgABAEQAAIAAAAMAAAAPgESAAMAAAABAAYAAAEyAA" +
    "IAAAAUAAAASoglAAQAAAABAAAAXgAAAABQaG9uZU1vZGVsOQAyMDI2OjAxOjAyIDEwOjExOjEyAAAEAAEAAgAAAAJO" +
    "AAAAAAIABQAAAAMAAACUAAMAAgAAAAJXAAAAAAQABQAAAAMAAACsAAAAAAAAADMAAAABAAAAHgAAAAEAAAAaAAAAAQ" +
    "AAAAAAAAABAAAABwAAAAEAAAAnAAAAAf/+AAlhdCBob21l/9sAQwANCQoLCggNCwoLDg4NDxMgFRMSEhMnHB4XIC4p" +
    "MTAuKS0sMzpKPjM2RjcsLUBXQUZMTlJTUjI+WmFaUGBKUVJP/9sAQwEODg4TERMmFRUmTzUtNU9PT09PT09PT09PT0" +
    "9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P/8IAEQgAEAAYAwEiAAIRAQMRAf/EABYAAQEBAAAA" +
    "AAAAAAAAAAAAAAMABf/EABYBAQEBAAAAAAAAAAAAAAAAAAUBBP/aAAwDAQACEAMQAAABx1Jd9Sodf//EABYQAQEBAA" +
    "AAAAAAAAAAAAAAAAIQAP/aAAgBAQABBQLCif/EABcRAAMBAAAAAAAAAAAAAAAAAAEEEDP/2gAIAQMBAT8BV1E//8QA" +
    "FxEAAwEAAAAAAAAAAAAAAAAAAQQQM//aAAgBAgEBPwFrIz//xAAUEAEAAAAAAAAAAAAAAAAAAAAg/9oACAEBAAY/Al" +
    "//xAAWEAEBAQAAAAAAAAAAAAAAAAAQQQD/2gAIAQEAAT8h1NH/2gAMAwEAAgADAAAAEKv/AP/EABYRAQEBAAAAAAAA" +
    "AAAAAAAAALEBEP/aAAgBAwEBPxBZc//EABYRAQEBAAAAAAAAAAAAAAAAALEBEP/aAAgBAgEBPxA7M//EABYQAQEBAA" +
    "AAAAAAAAAAAAAAABDBAP/aAAgBAQABPxDRYn//2Q==",
);

export const PNG = bytesOf(
  "iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAADXRFWHRQbGFjZQBhdCBob21ljSr30AAAAMRlWElmTU" +
    "0AKgAAAAgABAEQAAIAAAAMAAAAPgESAAMAAAABAAYAAAEyAAIAAAAUAAAASoglAAQAAAABAAAAXgAAAABQaG9uZU1v" +
    "ZGVsOQAyMDI2OjAxOjAyIDEwOjExOjEyAAAEAAEAAgAAAAJOAAAAAAIABQAAAAMAAACUAAMAAgAAAAJXAAAAAAQABQ" +
    "AAAAMAAACsAAAAAAAAADMAAAABAAAAHgAAAAEAAAAaAAAAAQAAAAAAAAABAAAABwAAAAEAAAAnAAAAAY571NwAAAAj" +
    "SURBVHicYxTROMFACGz5FkZQDRNBFUSCUYNGDRo1aKQaBADCNQMktW2IQgAAAABJRU5ErkJggg==",
);

export const WEBP = bytesOf(
  "UklGRjYBAABXRUJQVlA4WAoAAAAIAAAAFwAADwAAVlA4IEwAAAAwBACdASoYABAAPrVInkmnJCKhMAgA4BaJQBdjkA" +
    "fYBX/+4AATM7f+nAAA/u6C1S5/+Wf49ozS/9lWZJLt9VcZ27c8l/i0pJVIQAAARVhJRsQAAABNTQAqAAAACAAEARAA" +
    "AgAAAAwAAAA+ARIAAwAAAAEABgAAATIAAgAAABQAAABKiCUABAAAAAEAAABeAAAAAFBob25lTW9kZWw5ADIwMjY6MD" +
    "E6MDIgMTA6MTE6MTIAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAJQAAwACAAAAAlcAAAAABAAFAAAAAwAAAKwAAAAA" +
    "AAAAMwAAAAEAAAAeAAAAAQAAABoAAAABAAAAAAAAAAEAAAAHAAAAAQAAACcAAAAB",
);

export const text = (value: string) => [...value].map((letter) => letter.charCodeAt(0));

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

export function heic({ brand = "heic", infeVersion = 2 } = {}) {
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
