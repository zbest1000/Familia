import { vi } from "vitest";

/** What is kept on the pretend phone. Each test file has one of its own, and empties it itself. */
export const kept = new Map<string, string>();
/** While an iPhone is locked, nothing can be read, kept or removed. */
export const lock = { isOn: false };

/** Each of them as its name, so that a test can read it. */
export const WHEN_UNLOCKED = "whenUnlocked";
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = "whenUnlockedThisDeviceOnly";
export const WHEN_PASSCODE_SET_THIS_DEVICE_ONLY = "whenPasscodeSet";

type Options = {
  keychainAccessible?: string;
  requireAuthentication?: boolean;
  keychainService?: string;
  authenticationPrompt?: string;
};
/** With what each key was kept last. */
export const keptWith = new Map<string, Options>();

const freshFaces = () => ({
  /** Whether a face or a finger is saved and this app may ask for it. */
  isThere: true,
  /** What a question ends with: the right face, or what the phone says else. */
  says: "yes" as "yes" | "cancelled" | "notRecognized" | "lockedOut",
  /** What a question waits for, such as until a test lets it go on. */
  waits: null as Promise<void> | null,
  /** How often the phone asked. */
  asked: 0,
});
export const faces = freshFaces();
export const newFaces = (): void => void Object.assign(faces, freshFaces());
/** Someone adds a finger or a face: what is behind the old ones is gone. */
export const changeFaces = (): void => {
  for (const [key, options] of keptWith) if (options.requireAuthentication) kept.delete(key);
};

async function askForFace(): Promise<void> {
  faces.asked++;
  await faces.waits;
  if (!faces.isThere || faces.says !== "yes") throw new Error(faces.says);
}

function ifUnlocked<T>(job: () => T): T {
  if (lock.isOn) throw new Error("locked");
  return job();
}

/** As Android does, and an iPhone not: whether the phone also asks when something is kept. */
export const asksToKeep = { is: false };

export const canUseBiometricAuthentication = (): boolean => faces.isThere;
export const getItemAsync = async (key: string, options?: Options): Promise<string | null> => {
  const found = ifUnlocked(() => kept.get(key) ?? null);
  if (found !== null && options?.requireAuthentication) await askForFace();
  return found;
};
export const setItemAsync = vi.fn(
  async (key: string, value: string, options: Options = {}): Promise<void> => {
    if (options.requireAuthentication && (asksToKeep.is || !faces.isThere)) await askForFace();
    ifUnlocked(() => {
      kept.set(key, value);
      keptWith.set(key, options);
    });
  },
);
export const deleteItemAsync = async (key: string, options?: Options): Promise<void> =>
  ifUnlocked(() => {
    // It has to be named with the service that it was kept under.
    if (keptWith.get(key)?.keychainService !== options?.keychainService) return;
    kept.delete(key);
  });
