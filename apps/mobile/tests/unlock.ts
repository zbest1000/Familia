// For a test that opens the whole app: a PIN that is kept already, and someone who enters it. It only
// presses what they see, so it says nothing about how the lock works.

import { t } from "@familia/copy";
import { scrypt } from "@noble/hashes/scrypt";
import { bytesToHex } from "@noble/hashes/utils";
import { act, type ReactTestInstance } from "react-test-renderer";

/** Made up, and not one that the app refuses. */
export const PIN = "402817";

const SALT = new Uint8Array(16).fill(7);
const N = 1024;
const hash = bytesToHex(scrypt(PIN, SALT, { N, r: 8, p: 1, dkLen: 32 }));

/** As the app keeps it, without the quick way. `quick`: the SHA-256 of its secret. */
export function keepPin(
  kept: Map<string, string>,
  owner = "ada",
  quick: string | null = null,
): void {
  const pin = { v: 1, owner, n: N, salt: bytesToHex(SALT), hash, quick };
  kept.set("familia.lock.pin", JSON.stringify(pin));
  kept.set("familia.lock.has", owner);
}

const wait = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const texts = (root: ReactTestInstance) =>
  root.findAll((node) => String(node.type) === "Text").map(({ props }) => props.children);
const keyOf = (root: ReactTestInstance, label: string) =>
  root
    .findAll((node) => String(node.type) === "Pressable")
    .find(({ props }) => props.accessibilityLabel === label);

/** Each digit of it on the pad that is there. Then it waits until that was checked or kept. */
export async function enter(root: ReactTestInstance, pin = PIN): Promise<void> {
  for (const digit of pin) {
    const key = keyOf(root, digit);
    if (!key || key.props.disabled) throw new Error(`no key ${digit} can be pressed`);
    await act(async () => key.props.onPress());
  }
  const isWorking = () =>
    texts(root).some((one) =>
      [t("en", "phone.lock.checking"), t("en", "phone.lock.saving")].includes(one),
    );
  do await wait(10);
  while (isWorking());
}

/**
 * Whatever the lock asks for, until the pages are there. Does nothing if it is open. A pretend phone that
 * can't keep anything never opens, so it tries no more often than making a PIN needs.
 */
export async function unlock(root: ReactTestInstance): Promise<void> {
  const PADS = ["phone.lock.title", "phone.lock.make", "phone.lock.again"] as const;
  for (let times = 0; times < 2; times++) {
    if (PADS.some((key) => texts(root).includes(t("en", key)))) await enter(root);
  }
  const no = keyOf(root, t("en", "action.notNow"));
  if (no && texts(root).includes(t("en", "phone.lock.offer.about"))) {
    await act(async () => no.props.onPress());
  }
  await wait(20);
}
