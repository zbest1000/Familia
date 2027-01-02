// A document that the person took a picture of or chose, until it is uploaded. The phone gives the
// app a copy of it, in the app's own folder for things that can go. The copy is health data in
// plain storage, so it is deleted as soon as it isn't needed: after the upload, if they choose
// another one, when they sign out, and when the app starts.

import { TEXT_LIMITS } from "@familia/domain";
import { MAX_DOCUMENT_BYTES } from "@familia/sdk";
import { getDocumentAsync } from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode,
} from "expo-image-picker";
import { Platform } from "react-native";

import { onAuthChange } from "../lib/api";
import { errand } from "../lib/lock/away";
import { throwAwaySummary } from "../lib/summary";

import { cleanImage, typeOfImage } from "./clean-image";

import type { FamiliaClient } from "@familia/sdk";

/** `hasName` is false for a photo: its own name, such as "IMG_0001", says nothing. */
export type Picked = { uri: string; name: string; hasName: boolean; type: string; size: number };

/** What the API takes, with the ending that a file of that type has. */
const TYPES = new Map([
  ["application/pdf", "pdf"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/heic", "heic"],
  ["image/webp", "webp"],
]);
const ENDINGS = new Map([
  ...[...TYPES].map(([type, ending]) => [ending, type] as const),
  ["jpeg", "image/jpeg"] as const,
]);

const endingOf = (name: string): string =>
  name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";

/** What kind of file it is, or null if the API doesn't take it. Not every phone says the type. */
export function typeOfFile(file: {
  name: string;
  type?: string | null | undefined;
}): string | null {
  const said = file.type?.toLowerCase();
  if (said && TYPES.has(said)) return said;
  return ENDINGS.get(endingOf(file.name)) ?? null;
}

export type Way = "camera" | "photos" | "files";
export type Answer = Picked | "nothing" | "noCamera" | "wrongType";

/**
 * Whether the camera can be opened from here. Before Android 10 it could only write into the
 * storage that all apps share, and this app doesn't ask for that. There, people take the photo
 * with the camera of the phone and choose it.
 */
export const hasCamera = (): boolean => Platform.OS !== "android" || Number(Platform.Version) >= 29;

/**
 * Lets them take a photo or choose a file. "nothing": they went back without one. `asJpeg` is for a
 * photo that every browser must show: an iPhone keeps its own as HEIC, which few can.
 */
export async function pick(way: Way, { asJpeg = false } = {}): Promise<Answer> {
  const mine = turn;
  // Coming back from there asks for no PIN, if it didn't take long.
  const mayOpen = way !== "camera" || (await errand(requestCameraPermissionsAsync)).granted;
  if (!mayOpen) return "noCamera";
  const file = await errand(() => (way === "files" ? chooseFile() : chooseImage(way, asJpeg)));
  if (!file) return "nothing";
  try {
    const answer = await lookAt(file, () => mine !== turn);
    if (typeof answer === "string") throwAway(file);
    return answer;
  } catch (err) {
    throwAway(file);
    throw err;
  }
}

/** What it is, after an image has been cleaned. Fails if that can't be done. */
async function lookAt(file: Given, isOver: () => boolean): Promise<Answer> {
  const { uri, name, hasName } = file;
  // They signed out while they were in the camera, or the app began again.
  if (isOver()) return "nothing";
  const said = hasName ? typeOfFile(file) : "image/jpeg";
  if (!said) return "wrongType";
  if (said === "application/pdf") {
    return { uri, name, hasName, type: said, size: file.size ?? new File(uri).size };
  }
  // Of an image, what the picker says can be about another file: on Android, about the photo that
  // this one was made from.
  const { size } = new File(uri);
  // The form refuses it, so there is no need to read all of it.
  if (size > MAX_DOCUMENT_BYTES) return { uri, name, hasName, type: said, size };
  const bytes = await new File(uri).bytes();
  if (isOver()) return "nothing";
  const type = typeOfImage(bytes);
  if (!type) return "wrongType";
  const clean = cleanImage(bytes, type);
  new File(uri).write(clean);
  // The API takes the name for the title. A photo has none that says anything.
  return {
    ...{ uri, hasName, type, size: clean.length },
    name: hasName ? name : `photo.${TYPES.get(type)}`,
  };
}

type Given = {
  uri: string;
  name: string;
  hasName: boolean;
  type?: string | undefined;
  size?: number | undefined;
};

async function chooseFile(): Promise<Given | null> {
  const { assets } = await getDocumentAsync({
    type: [...TYPES.keys()],
    copyToCacheDirectory: true,
  });
  const [file] = assets ?? [];
  return file
    ? { uri: file.uri, name: file.name, hasName: true, type: file.mimeType, size: file.size }
    : null;
}

async function chooseImage(way: "camera" | "photos", asJpeg: boolean): Promise<Given | null> {
  // A little smaller, so that a photo of a page uploads in a moment and can still be read.
  // `exif` is only about what the app is told. The file has it all the same: see `cleanImage`.
  const options = {
    ...{ mediaTypes: ["images" as const], quality: 0.8, exif: false },
    ...(asJpeg && {
      preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Compatible,
    }),
  };
  const { assets } = await (way === "camera"
    ? launchCameraAsync(options)
    : launchImageLibraryAsync(options));
  const [image] = assets ?? [];
  if (!image) return null;
  return {
    uri: image.uri,
    name: "",
    hasName: false,
  };
}

/** Never fails: if it can't be deleted, the phone does it when it needs the room. */
function remove(what: File | Directory): void {
  try {
    if (what.exists) what.delete();
  } catch {
    // See above.
  }
}

export const throwAway = ({ uri }: { uri: string }): void => remove(new File(uri));

/** The pictures in which src/ui/ScanOrPaste.tsx looks for a code. */
export const throwAwayPictures = (): void => remove(new Directory(Paths.cache, "Camera"));

/** All that was picked before, and a PDF for a doctor, also what the app left there when it was closed. */
export function throwAwayAll(): void {
  // The names are those of the packages.
  for (const name of ["ImagePicker", "DocumentPicker"]) remove(new Directory(Paths.cache, name));
  throwAwayPictures();
  throwAwaySummary();
}

/** Counts up when the app starts and when someone signs out. */
let turn = 0;

/**
 * Deletes the copies now and whenever someone signs out. For the start of the app: what was
 * chosen is only in memory, so a copy that is there then belongs to nobody any more. Returns how
 * to stop.
 */
export function keepNoCopies(): () => void {
  const clear = () => {
    turn++;
    throwAwayAll();
  };
  clear();
  return onAuthChange((token) => {
    if (!token) clear();
  });
}

type Upload = Parameters<FamiliaClient["uploadDocument"]>[0]["file"];

/**
 * What to call it if they gave it no title. The API would take the name of the file, but the app's
 * `fetch` writes "My letter" as "My%20letter" there. A photo has no name of its own.
 */
export const titleOf = ({ name, hasName }: Picked): string | undefined =>
  hasName ? name.normalize("NFC").slice(0, TEXT_LIMITS.documentTitle).trim() : undefined;

/**
 * The file as `uploadDocument` takes it. The `fetch` of the app reads a part of a form from
 * `bytes()`, and its name and type from beside it. It doesn't know the `{ uri }` of React Native.
 */
export const asUpload = ({ uri, name, type }: Picked): Upload =>
  ({ name, type, bytes: () => new File(uri).bytes() }) as unknown as Upload;
