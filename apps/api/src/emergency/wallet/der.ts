// The little of ASN.1 that the signature of a wallet card needs: writing values in DER, and
// finding the issuer and the serial number in a certificate.

export const TAG = {
  INTEGER: 0x02,
  OCTET_STRING: 0x04,
  NULL: 0x05,
  OID: 0x06,
  UTC_TIME: 0x17,
  SEQUENCE: 0x30,
  SET: 0x31,
  /** [0], with other values inside. */
  CONTEXT_0: 0xa0,
} as const;

export function der(tag: number, ...parts: Buffer[]): Buffer {
  const content = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), lengthOf(content.length), content]);
}

function lengthOf(length: number): Buffer {
  if (length < 0x80) return Buffer.from([length]);
  const bytes: number[] = [];
  for (let rest = length; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256);
  return Buffer.from([0x80 + bytes.length, ...bytes]);
}

/** Such as "1.2.840.113549.1.7.2". */
export function oid(dotted: string): Buffer {
  const [first = 0, second = 0, ...others] = dotted.split(".").map(Number);
  const bytes = [first * 40 + second, ...others].flatMap((part) => {
    const groups = [part % 128];
    for (let rest = Math.floor(part / 128); rest > 0; rest = Math.floor(rest / 128)) {
      groups.unshift(0x80 + (rest % 128));
    }
    return groups;
  });
  return der(TAG.OID, Buffer.from(bytes));
}

/** In DER, the values of a SET stand in the order of their bytes. */
export const setOf = (tag: number, values: Buffer[]): Buffer =>
  der(tag, ...[...values].sort((a, b) => Buffer.compare(a, b)));

/** The value that begins at `start`: all of it, and where its content begins. */
function valueAt(bytes: Buffer, start: number): { tag: number; content: number; end: number } {
  const tag = bytes.readUInt8(start);
  const short = bytes.readUInt8(start + 1);
  if (short < 0x80) return { tag, content: start + 2, end: start + 2 + short };
  const size = short - 0x80;
  const content = start + 2 + size;
  return { tag, content, end: content + bytes.readUIntBE(start + 2, size) };
}

/** Who issued a certificate and its number there, as they stand in it. */
export function issuerAndSerial(certificate: Buffer): Buffer {
  const signedPart = valueAt(certificate, valueAt(certificate, 0).content);
  let next = valueAt(certificate, signedPart.content);
  let start = signedPart.content;
  const skip = () => {
    start = next.end;
    next = valueAt(certificate, start);
  };
  if (next.tag === TAG.CONTEXT_0) skip(); // the version
  const serial = certificate.subarray(start, next.end);
  skip();
  skip(); // the algorithm
  return der(TAG.SEQUENCE, certificate.subarray(start, next.end), serial);
}
