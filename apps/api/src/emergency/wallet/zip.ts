import { crc32 } from "node:zlib";

/** 1 January 1980, the first day that a ZIP file knows. The files need no time. */
const NO_TIME = 0x0021_0000;

/** A ZIP file with these files, not compressed: they are small. Names have plain letters. */
export function zipOf(files: Record<string, Buffer>): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    // What both headers have in common.
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0); // the version needed to read it
    about.writeUInt32LE(NO_TIME, 6);
    about.writeUInt32LE(crc32(content), 10);
    about.writeUInt32LE(content.length, 14);
    about.writeUInt32LE(content.length, 18);
    about.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from("PK\x03\x04"), about, Buffer.from(name), content]);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    const madeBy = Buffer.from([20, 0]);
    index.push(Buffer.concat([Buffer.from("PK\x01\x02"), madeBy, about, place, Buffer.from(name)]));
    parts.push(local);
    offset += local.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(index.length, 4);
  end.writeUInt16LE(index.length, 6);
  end.writeUInt32LE(list.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, list, Buffer.from("PK\x05\x06"), end]);
}
