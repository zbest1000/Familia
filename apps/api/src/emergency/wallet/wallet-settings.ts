// What the owner gets from Google and Apple when they register: see docs/wallet-cards.md.
// Without it no card is offered, and with a part of it missing or wrong neither.

import { createPrivateKey, type KeyObject, X509Certificate } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export type GoogleWallet = { issuerId: string; email: string; key: KeyObject };
export type AppleWallet = {
  passTypeId: string;
  teamId: string;
  certificate: X509Certificate;
  key: KeyObject;
  /** The certificate of Apple that issued ours. */
  issuer: X509Certificate;
};

type Read = (name: string) => string | undefined;
type Found = { google: GoogleWallet | null; apple: AppleWallet | null; problems: string[] };

const GOOGLE = ["GOOGLE_WALLET_ISSUER_ID", "GOOGLE_WALLET_SERVICE_ACCOUNT_KEY"] as const;
const APPLE = [
  "APPLE_WALLET_PASS_TYPE_ID",
  "APPLE_WALLET_TEAM_ID",
  "APPLE_WALLET_CERTIFICATE",
  "APPLE_WALLET_KEY",
  "APPLE_WALLET_WWDR_CERTIFICATE",
] as const;

/**
 * The cards that can be made, and the names of the settings that keep the others from it.
 * Never the values, or an error of the crypto library: it could quote them.
 */
export function readWallets(read: Read): Found {
  const problems: string[] = [];
  const settings = (names: readonly string[]) => {
    const values = names.map((name) => read(name)?.trim() ?? "");
    if (values.every((value) => !value)) return null;
    const missing = names.filter((_name, i) => !values[i]);
    problems.push(...missing);
    return missing.length > 0 ? null : values;
  };
  /** What `make` gives, or null and a problem with the setting `name`. */
  const tried = <T>(name: string, make: () => T | null): T | null => {
    let made: T | null = null;
    try {
      made = make();
    } catch {
      // Said below, by the name only.
    }
    if (made === null) problems.push(name);
    return made;
  };
  return {
    google: googleOf(settings(GOOGLE), tried),
    apple: appleOf(settings(APPLE), tried),
    problems,
  };
}

type Tried = <T>(name: string, make: () => T | null) => T | null;

function googleOf(values: string[] | null, tried: Tried): GoogleWallet | null {
  if (!values) return null;
  const [issuerId = "", account = ""] = values;
  const id = tried(GOOGLE[0], () => (/^\d{5,30}$/.test(issuerId) ? issuerId : null));
  const service = tried(GOOGLE[1], () => {
    const { client_email: email, private_key: key } = JSON.parse(
      account.startsWith("{") ? account : Buffer.from(account, "base64").toString("utf8"),
    ) as Record<string, unknown>;
    if (typeof email !== "string" || !email || typeof key !== "string") return null;
    return { email, key: rsaKey(key) };
  });
  return id && service ? { issuerId: id, ...service } : null;
}

function appleOf(values: string[] | null, tried: Tried): AppleWallet | null {
  if (!values) return null;
  const [typeId = "", team = "", certificatePem = "", keyPem = "", issuerPem = ""] = values;
  const passTypeId = tried(APPLE[0], () => (typeId.startsWith("pass.") ? typeId : null));
  const teamId = tried(APPLE[1], () => (/^[A-Z0-9]{10}$/.test(team) ? team : null));
  const certificate = tried(APPLE[2], () => {
    const found = new X509Certificate(pem(certificatePem));
    // Apple writes both into the certificate, and a phone refuses a card with other ones.
    const says = found.subject.split("\n");
    return says.includes(`UID=${typeId}`) && says.includes(`OU=${team}`) ? found : null;
  });
  const key = tried(APPLE[3], () => {
    const found = rsaKey(pem(keyPem));
    return certificate && !certificate.checkPrivateKey(found) ? null : found;
  });
  const issuer = tried(APPLE[4], () => {
    const found = new X509Certificate(pem(issuerPem));
    return certificate && !certificate.verify(found.publicKey) ? null : found;
  });
  if (!passTypeId || !teamId || !certificate || !key || !issuer) return null;
  return { passTypeId, teamId, certificate, key, issuer };
}

/** A setting has one line: base64 of the file, or the file with "\n" for the end of a line. */
const pem = (value: string): string =>
  value.startsWith("-----")
    ? value.replaceAll("\\n", "\n")
    : Buffer.from(value, "base64").toString("utf8");

function rsaKey(text: string): KeyObject {
  const key = createPrivateKey(text);
  if (key.asymmetricKeyType !== "rsa") throw new Error("not an RSA key");
  return key;
}

const isValidAt = (certificate: X509Certificate, at: Date) =>
  Date.parse(certificate.validFrom) <= at.getTime() &&
  at.getTime() < Date.parse(certificate.validTo);

@Injectable()
export class Wallets {
  private readonly log = new Logger("Wallets");
  private readonly found: Found;
  readonly google: GoogleWallet | null;

  constructor(config: ConfigService) {
    this.found = readWallets((name) => config.get<string>(name));
    this.google = this.found.google;
    if (this.found.problems.length > 0) {
      this.log.warn(`a wallet card is not offered: check ${this.found.problems.join(", ")}`);
    }
    if (this.found.apple && !this.apple) {
      this.log.warn("a wallet card is not offered: a certificate of Apple is not valid today");
    }
  }

  /** Null too once a certificate has run out: phones refuse what it signs after that. */
  get apple(): AppleWallet | null {
    const { apple } = this.found;
    const now = new Date();
    if (!apple || !isValidAt(apple.certificate, now) || !isValidAt(apple.issuer, now)) return null;
    return apple;
  }
}
