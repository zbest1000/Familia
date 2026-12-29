// The pickers and the files of a phone, without one. `onPhone` has the files that are there.

export const onPhone = new Set<string>();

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
  size = 3;
  delete() {
    onPhone.delete(this.uri);
  }
  async bytes() {
    if (!this.exists) throw new Error("no such file");
    return new Uint8Array([1, 2, 3]);
  }
}

export class Directory {
  readonly uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = uriOf(parts);
  }
  private get inside() {
    return [...onPhone].filter((uri) => uri.startsWith(this.uri));
  }
  get exists() {
    return this.inside.length > 0;
  }
  delete() {
    for (const uri of this.inside) onPhone.delete(uri);
  }
}

type Asset = { uri: string; [more: string]: unknown };
/** What the person does in the camera, the photos and the files. A test changes it. */
export const person = {
  allowsCamera: true,
  picks: null as Asset | null,
  /** The last options that a picker was opened with. */
  asked: null as object | null,
};
async function answer(options: object) {
  person.asked = options;
  if (!person.picks) return { canceled: true, assets: null };
  onPhone.add(person.picks.uri);
  return { canceled: false, assets: [person.picks] };
}
export const launchCameraAsync = answer;
export const launchImageLibraryAsync = answer;
export const getDocumentAsync = answer;
export const requestCameraPermissionsAsync = async () => ({ granted: person.allowsCamera });
