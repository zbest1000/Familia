import { createHash, type KeyObject, sign, type X509Certificate } from "node:crypto";

import { der, issuerAndSerial, oid, setOf, TAG } from "./der";

const { INTEGER, OCTET_STRING, NULL, UTC_TIME, SEQUENCE, SET, CONTEXT_0 } = TAG;

const OID = {
  data: "1.2.840.113549.1.7.1",
  signedData: "1.2.840.113549.1.7.2",
  contentType: "1.2.840.113549.1.9.3",
  messageDigest: "1.2.840.113549.1.9.4",
  signingTime: "1.2.840.113549.1.9.5",
  rsa: "1.2.840.113549.1.1.1",
  sha256: "2.16.840.1.101.3.4.2.1",
};

const algorithm = (id: string) => der(SEQUENCE, oid(id), der(NULL));
const attribute = (id: string, value: Buffer) => der(SEQUENCE, oid(id), der(SET, value));
/** As "261229101500Z". */
const utcTime = (at: Date) =>
  der(UTC_TIME, Buffer.from(`${at.toISOString().replace(/\D/g, "").slice(2, 14)}Z`));

/**
 * A detached signature (PKCS #7, also called CMS) of `content`, as Apple Wallet wants it: with
 * the certificate that signs, the one of Apple that issued it, and the time.
 */
export function detachedSignature(
  content: Buffer,
  {
    certificate,
    key,
    issuer,
  }: { certificate: X509Certificate; key: KeyObject; issuer: X509Certificate },
  at: Date,
): Buffer {
  const attributes = [
    attribute(OID.contentType, oid(OID.data)),
    attribute(OID.signingTime, utcTime(at)),
    attribute(OID.messageDigest, der(OCTET_STRING, createHash("sha256").update(content).digest())),
  ];
  // What is signed is the list as a SET. In the signature it stands as [0].
  const signed = sign("sha256", setOf(SET, attributes), key);
  const one = der(INTEGER, Buffer.from([1]));
  const signer = der(
    SEQUENCE,
    one,
    issuerAndSerial(certificate.raw),
    algorithm(OID.sha256),
    setOf(CONTEXT_0, attributes),
    algorithm(OID.rsa),
    der(OCTET_STRING, signed),
  );
  const signedData = der(
    SEQUENCE,
    one,
    der(SET, algorithm(OID.sha256)),
    der(SEQUENCE, oid(OID.data)),
    setOf(CONTEXT_0, [certificate.raw, issuer.raw]),
    der(SET, signer),
  );
  return der(SEQUENCE, oid(OID.signedData), der(CONTEXT_0, signedData));
}
