// The PDF for a doctor, while the person decides where it goes. Other apps can only be given a file, so
// for that time there is one, in a folder of its own among what can go. It is health data in plain
// storage, so it is deleted when they leave its page, before there is a new one, when they sign out,
// and when the app starts. Not when the sheet closes: the app that they chose may still be reading it.

import { Directory, File, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";

import { errand } from "./lock/away";

const folder = () => new Directory(Paths.cache, "Summary");

/** Counts up whenever it is thrown away, so that an answer that comes later leaves nothing. */
let round = 0;

/** Never fails: if it can't be deleted, the phone does it when it needs the room. */
export function throwAwaySummary(): void {
  round++;
  try {
    const all = folder();
    if (all.exists) all.delete();
  } catch {
    // See above.
  }
}

/**
 * Keeps what `make` gives under this name, and returns where. Null if there was none, or if they left
 * or signed out meanwhile. Others can see the name, so it says nothing about the person.
 */
export async function keepSummary(
  name: string,
  make: () => Promise<Blob | null>,
): Promise<string | null> {
  throwAwaySummary();
  const mine = round;
  const pdf = await make();
  const bytes = pdf && (await bytesOf(pdf));
  if (!bytes || mine !== round) return null;
  const into = folder();
  into.create({ intermediates: true, idempotent: true });
  const file = new File(into, name);
  file.write(bytes);
  return file.uri;
}

/** The blob of React Native has no `arrayBuffer`. Only its `FileReader` can read one. */
async function bytesOf(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error("the PDF could not be read"));
    reader.readAsArrayBuffer(blob);
  });
}

export const canShareFiles = (): Promise<boolean> => isAvailableAsync().catch(() => false);

/** Opens the sheet of the phone: to print it, save it or send it. */
export const shareSummary = (uri: string): Promise<void> =>
  errand(() => shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" }));
