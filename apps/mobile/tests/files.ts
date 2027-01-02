// The pickers and the files of a phone, without one. `onPhone` has the files that are there.

import { JPEG } from "./photos";

export const onPhone = new Map<string, Uint8Array>();

/** The folders that the app made itself. */
export const folders = new Set<string>();

export const Paths = { cache: { uri: "file:///cache/" } };

const uriOf = (parts: (string | { uri: string })[]) =>
  parts.map((part) => (typeof part === "string" ? part : part.uri)).join("");

export class File {
  readonly uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = uriOf(parts);
  }
  get exists() {
    return onPhone.has(this.uri);
  }
  get size() {
    return onPhone.get(this.uri)?.length ?? 0;
  }
  delete() {
    onPhone.delete(this.uri);
  }
  async bytes() {
    const bytes = onPhone.get(this.uri);
    if (!bytes) throw new Error("no such file");
    return bytes;
  }
  write(bytes: Uint8Array) {
    onPhone.set(this.uri, bytes);
  }
}

export class Directory {
  readonly uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = uriOf(parts);
  }
  private get inside() {
    return [...onPhone.keys()].filter((uri) => uri.startsWith(this.uri));
  }
  get exists() {
    return this.inside.length > 0;
  }
  /** A phone refuses to write into a folder that isn't there. */
  create() {
    folders.add(this.uri);
  }
  delete() {
    for (const uri of this.inside) onPhone.delete(uri);
  }
}

/** `holds` is what is in the file. What the picker says about it, such as its type, can differ. */
type Asset = { uri: string; holds?: Uint8Array; [more: string]: unknown };
/** What the person does in the camera, the photos and the files. A test changes it. */
export const person = {
  allowsCamera: true,
  picks: null as Asset | null,
  /** The last options that a picker was opened with. */
  asked: null as object | null,
  /** What happens while the picker is open. */
  meanwhile: null as (() => void) | null,
};
async function answer(options: object) {
  person.asked = options;
  person.meanwhile?.();
  if (!person.picks) return { canceled: true, assets: null };
  const { holds, ...asset } = person.picks;
  const isPhoto = asset.uri.includes("ImagePicker");
  onPhone.set(asset.uri, holds ?? (isPhoto ? JPEG : new Uint8Array([1, 2, 3])));
  return { canceled: false, assets: [asset] };
}
export const launchCameraAsync = answer;
export const launchImageLibraryAsync = answer;
export const getDocumentAsync = answer;
export const requestCameraPermissionsAsync = async () => ({ granted: person.allowsCamera });
export const UIImagePickerPreferredAssetRepresentationMode = { Compatible: "compatible" };
