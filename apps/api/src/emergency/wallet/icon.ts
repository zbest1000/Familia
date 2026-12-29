import { crc32, deflateSync } from "node:zlib";

// Apple refuses a card without an icon. This one is drawn here: a white plus on the dark
// color of the site, with nothing else in the file.

const DARK = [0x0f, 0x17, 0x2a];
const WHITE = [0xff, 0xff, 0xff];

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

/** A PNG with `size` points on each side. */
export function iconOf(size: number): Buffer {
  const isIn = (at: number, from: number, to: number) => at >= size * from && at < size * to;
  const rows = Array.from({ length: size }, (_row, y) => [
    0, // no filter
    ...Array.from({ length: size }, (_column, x) => {
      const isPlus =
        (isIn(x, 0.41, 0.59) && isIn(y, 0.2, 0.8)) || (isIn(y, 0.41, 0.59) && isIn(x, 0.2, 0.8));
      return isPlus ? WHITE : DARK;
    }).flat(),
  ]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2], 8); // 8 bits for each of red, green and blue
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from(rows.flat()))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
