// The documents on the phone: the list, one of them, and the upload from the camera or the files.

import { MAX_DOCUMENT_BYTES } from "@familia/sdk";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
import { keepNoCopies, typeOfFile } from "../src/records/picked";

import { onPhone, person } from "./files";
import {
  button,
  close,
  comeBack,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  words,
} from "./helpers";
import { JPEG } from "./photos";
import { Linking, Platform } from "./react-native";
import { answers, api, forgetAll, sentTo } from "./server";

const { hearing } = vi.hoisted(() => ({ hearing: [] as ((token: string | null) => void)[] }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  signOut: vi.fn(),
  onAuthChange: (fn: (token: string | null) => void) => hearing.push(fn),
}));

const stored = (some: object = {}) => ({
  ...{ id: "1", kind: "lab_report", title: "Blood test", contentType: "application/pdf" },
  ...{ sizeBytes: 2 * 1024 * 1024, sensitivity: "standard", extractionState: "uploaded" },
  ...{ createdAt: "2026-01-02T10:00:00.000Z", pagesRead: null, pageCount: null, isTextCut: null },
  ...some,
});
function has(document: { id: string }) {
  answers("GET vault/documents", [200, [document]]);
  answers(`GET vault/documents/${document.id}`, [200, document]);
}
const DOCUMENTS = "Documents";
const upload = vi.spyOn(api, "uploadDocument");
const opened = vi.spyOn(Linking, "openURL");

/** What `fetch` is given of a file. */
type Sent = { name: string; type: string; bytes: () => Promise<Uint8Array> };
/** Of the photo in "./photos", whether it says with which phone it was taken, or where. */
const saysMore = (bytes: Uint8Array | undefined) =>
  ["PhoneModel9", "at home"].some((text) => Buffer.from(bytes ?? []).includes(text));

const isThere = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};
async function open() {
  await show(<MainNavigator />);
  await press("Records");
  await press(DOCUMENTS);
}
const openUpload = async () => {
  await open();
  await press("Upload a document");
};

beforeEach(() => {
  forgetAll();
  answers("GET vault/documents", [200, []]);
  Object.assign(person, { allowsCamera: true, picks: null, asked: null, meanwhile: null });
  onPhone.clear();
  upload.mockResolvedValue({} as never);
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
  Object.assign(Platform, { OS: "ios", Version: 26 });
});

describe("the list", () => {
  it("says so if there is none, and never if it couldn't be loaded", async () => {
    await open();
    expect(words()).toContain("No documents yet.");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    answers("GET vault/documents", [403, {}]);
    await open();
    expect(words()).toContain("We couldn't load your documents.\nTry again");
    expect(words()).not.toContain("No documents yet.");
  });

  it("names a document, but of a sensitive one only that it is there", async () => {
    answers("GET vault/documents", [
      200,
      [stored(), stored({ id: "2", title: "HIV test", sensitivity: "sensitive" })],
    ]);
    await open();
    expect(words()).toMatch(/Blood test\nLab report · Added 2 January 2026/);
    expect(words()).toContain("Sensitive document\nAdded 2 January 2026");
    expect(words()).not.toContain("HIV");
  });
});

describe("a row of the list", () => {
  const rowOf = async (some: object) => {
    answers("GET vault/documents", [200, [stored(some)]]);
    await open();
    return words().split("Blood test\n")[1]?.split("\n").slice(1).filter(Boolean) ?? [];
  };

  it("says what of its text is missing, and only then", async () => {
    expect(await rowOf({ extractionState: "extraction_unavailable" })).toContain(
      "We couldn't read its text",
    );
    const partly = { extractionState: "review_pending", pagesRead: 2, pageCount: 5 };
    const [state, whole] = await rowOf(partly);
    expect(state).toMatch(/^Text partly read · .*2.*5/);
    expect(whole).toBe("The file itself is saved whole.");
    for (const extractionState of ["uploaded", "review_pending"]) {
      expect((await rowOf({ extractionState })).join()).not.toMatch(/text/i);
    }
  });

  it("says nothing of that about a sensitive one", async () => {
    const some = { sensitivity: "sensitive", extractionState: "extraction_unavailable" };
    answers("GET vault/documents", [200, [stored(some)]]);
    await open();
    expect(words()).toContain("Sensitive document\nAdded 2 January 2026");
    expect(words()).not.toMatch(/read its text/);
  });
});

describe("on a small phone with text twice as large", () => {
  it("the list, a document and the upload can all be used", async () => {
    // Each time that the app is opened, the phone is one with text as usual again.
    const large = () => setPhone({ width: 360, height: 740, fontScale: 2 });
    has(stored());
    await open();
    await large();
    expect(words()).toContain("Blood test\nLab report\nAdded 2 January 2026\n");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Blood test");
    expect(words()).toMatch(/Lab report · Added 2 January 2026/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await open();
    await large();
    await press("Add a document");
    expect(isThere("Choose a file")).toBe(true);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("one document", () => {
  it("says if it can't be loaded, and doesn't say that it is gone", async () => {
    answers("GET vault/documents", [200, [stored()]]);
    answers("GET vault/documents/1", [403, {}]);
    await open();
    await press("Blood test");
    expect(words()).not.toContain("We can't find this document.");
    has(stored());
    await press("Try again");
    expect(words()).toMatch(/Blood test\nLab report · Added 2 January 2026/);
  });

  it("shows a sensitive one only after Show, until they leave the app", async () => {
    has(stored({ title: "HIV test", kind: "mental_health", sensitivity: "highly_sensitive" }));
    await open();
    await press("Sensitive document, Added 2 January 2026");
    expect(words()).not.toMatch(/HIV|Mental health/);
    expect(isThere("Open the file")).toBe(false);
    await press("Show");
    expect(words()).toContain("HIV test");
    expect(words()).toContain("Documents about mental health are always sensitive.");
    await comeBack();
    expect(words()).not.toMatch(/HIV|Mental health/);
  });

  it("opens the file, and says so if that can't be done here", async () => {
    has(stored());
    await open();
    await press("Blood test");
    answers("GET vault/documents/1/download", [200, { url: "https://files.test/a" }]);
    await press("Open the file");
    expect(opened).toHaveBeenCalledExactlyOnceWith("https://files.test/a");
    answers("GET vault/documents/1/download", [200, { url: null }]);
    await press("Open the file");
    expect(words()).toContain("The file is saved, but it can't be opened here.");
    answers("GET vault/documents/1/download", [403, {}]);
    await press("Open the file");
    expect(words()).toContain("We couldn't open the file. Try again.");
    expect(opened).toHaveBeenCalledOnce();
  });

  it("says that the phone may keep a copy of a file that was opened", async () => {
    has(stored());
    await open();
    await press("Blood test");
    expect(words()).toContain("that copy stays there after you sign out");
  });

  it("can be marked as sensitive, and stays open", async () => {
    has(stored());
    answers("PATCH vault/documents/1", (body) => {
      has(stored(body));
      return [200, stored(body)];
    });
    await open();
    await press("Blood test");
    await press("Mark as sensitive");
    expect(sentTo("PATCH vault/documents/1")).toEqual([{ sensitivity: "sensitive" }]);
    expect(words()).toContain("Blood test");
    expect(words()).toContain("It's marked as sensitive.\n");
    // What lists show is said once, and it is the title that they hide.
    expect(words().split("Lists don't show its title.")).toHaveLength(2);
    expect(words()).not.toContain("its name");
    expect(isThere("Not sensitive any more")).toBe(true);
  });

  it("has its title in the header once that has moved away, but not while it is sensitive", async () => {
    has(stored());
    answers("PATCH vault/documents/1", (body) => {
      has(stored(body));
      return [200, stored(body)];
    });
    await open();
    await press("Blood test");
    const last = (is: string) =>
      root()
        .findAll((node) => String(node.type) === is)
        .at(-1)?.props;
    await act(async () => {
      moved.y = 60;
      last("ScrollView")?.onContentSizeChange();
    });
    await act(async () =>
      last("ScrollView")?.onScroll({ nativeEvent: { contentOffset: { y: 200 } } }),
    );
    expect(last("HeaderBar")?.title).toBe("Blood test");
    await press("Mark as sensitive");
    expect(last("HeaderBar")?.title).toBe("Document");
    moved.y = 0;
  });

  it("says when it was added once, at its end, and nothing of a text that we don't have", async () => {
    has(stored());
    await open();
    await press("Blood test");
    expect(words()).toMatch(/File\n2 MB PDF\n/);
    expect(words()).toMatch(/You added this on 2 January 2026 at \d\d:00\.\n$/);
    expect(words()).not.toMatch(/Uploaded|Its text/);
    has(stored({ extractionState: "extraction_unavailable" }));
    await comeBack();
    expect(words()).toContain("Its text\nWe couldn't read its text");
  });

  it("says that nobody knows if it is marked as sensitive after a lost answer", async () => {
    has(stored());
    answers("PATCH vault/documents/1", "lost");
    await open();
    await press("Blood test");
    await press("Mark as sensitive");
    expect(words()).toContain("We don't know if this was changed.");
    expect(words()).not.toContain("It's marked as sensitive.");
  });

  it("that was deleted says so", async () => {
    answers("GET vault/documents", [200, [stored()]]);
    await open();
    await press("Blood test");
    expect(words()).toContain("We can't find this document.");
  });
});

describe("uploading", () => {
  const PDF = { uri: "file:///cache/DocumentPicker/a.pdf", name: "Letter.pdf", size: 3 };
  const PHOTO = { uri: "file:///cache/ImagePicker/x.jpeg", fileName: "IMG_1.jpeg" };

  it("sends a file from the phone, and leaves no copy of it", async () => {
    person.picks = { ...PDF, mimeType: "application/pdf" };
    await openUpload();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Choose a file");
    expect(words()).toContain("Chosen: Letter.pdf");
    await press("Kind of document (optional): Prescription");
    await type("Title (optional)", " From Dr. Grey ");
    await press("Upload");
    const [sent] = upload.mock.calls[0] ?? [];

    expect(sent).toMatchObject({
      ...{ kind: "prescription", title: "From Dr. Grey", sensitivity: "standard" },
      file: { name: "Letter.pdf", type: "application/pdf" },
    });
    expect(words()).toContain("Your document is uploaded.");
    expect(onPhone.size).toBe(0);
    has(stored());
    await press("Go to your documents");
    expect(words()).toContain("Blood test");
  });

  it("gives fetch the bytes of the file, and its name for the title", async () => {
    person.picks = { ...PDF, name: "My letter.pdf", mimeType: "application/pdf" };
    let bytes: unknown;
    let title: unknown;
    upload.mockImplementation((async (sent: { file: { bytes: () => unknown }; title: unknown }) => {
      title = sent.title;
      bytes = await sent.file.bytes();
    }) as never);
    await openUpload();
    await press("Choose a file");
    await press("Upload");
    expect(bytes).toEqual(new Uint8Array([1, 2, 3]));
    // Said on its own, because this `fetch` writes a space in a file name as "%20".
    expect(title).toBe("My letter.pdf");
  });

  it("takes a photo of a page, and sends neither its name nor where it was taken", async () => {
    person.picks = { ...PHOTO, mimeType: "image/jpeg" };
    await openUpload();
    await press("Take a photo");
    expect(person.asked).toMatchObject({ exif: false, mediaTypes: ["images"] });
    expect(words()).toContain("Chosen: a photo");
    let sent: Uint8Array | undefined;
    upload.mockImplementation((async ({ file }: { file: Sent }) => {
      sent = await file.bytes();
    }) as never);
    await press("Upload");
    const { file } = upload.mock.calls[0]?.[0] as unknown as { file: Sent };
    expect(file).toMatchObject({ name: "photo.jpg", type: "image/jpeg" });
    expect(saysMore(JPEG)).toBe(true);
    expect(saysMore(sent)).toBe(false);
  });

  it("goes by the file that is sent, not by what the picker says about the photo", async () => {
    // As on Android: the type and size of a photo from which it made a smaller JPEG.
    const said = { mimeType: "image/heic", fileSize: MAX_DOCUMENT_BYTES * 2 };
    person.picks = { ...PHOTO, ...said, uri: "file:///cache/ImagePicker/x.heic" };
    await openUpload();
    await press("Choose a photo");
    await press("Upload");
    expect(upload.mock.calls[0]?.[0].file).toMatchObject({ name: "photo.jpg", type: "image/jpeg" });
    expect(words()).toContain("Your document is uploaded.");
  });

  it("refuses a photo that is too large itself, or that can't be cleaned", async () => {
    const large = new Uint8Array(MAX_DOCUMENT_BYTES + 1);
    person.picks = { ...PHOTO, holds: large, fileSize: 3 };
    await openUpload();
    await press("Choose a photo");
    await press("Upload");
    expect(words()).toContain("That file is too large.");
    await press("Don't use this file");
    person.picks = { ...PHOTO, holds: JPEG.subarray(0, 60) };
    await press("Choose a photo");
    expect(words()).toContain("That didn't work. Try again, or choose it in another way.");
    person.picks = { ...PHOTO, holds: new TextEncoder().encode("GIF89a and more"), fileSize: 3 };
    await press("Choose a photo");
    expect(words()).toContain("Only a PDF or a photo can be uploaded.");
    expect(onPhone.size).toBe(0);
    expect(upload).not.toHaveBeenCalled();
  });

  it("cleans a photo that was chosen as a file too", async () => {
    const uri = "file:///cache/DocumentPicker/scan.jpg";
    person.picks = { uri, name: "scan.jpg", mimeType: "image/jpeg", size: 3, holds: JPEG };
    await openUpload();
    await press("Choose a file");
    expect(words()).toContain("Chosen: scan.jpg");
    expect(saysMore(onPhone.get(uri))).toBe(false);
  });

  it("says how to allow the camera, and the other ways still work", async () => {
    person.allowsCamera = false;
    await openUpload();
    const settings = vi.spyOn(Linking, "openSettings");
    await press("Take a photo");
    expect(words()).toContain("The app may not use the camera.");
    await press("Open the settings");
    expect(settings).toHaveBeenCalledOnce();
    person.picks = PHOTO;
    await press("Choose a photo");
    expect(words()).toContain("Chosen: a photo");
    expect(words()).not.toContain("The app may not use the camera.");
  });

  it("offers no camera on Android before version 10, where it would need the shared storage", async () => {
    Object.assign(Platform, { OS: "android", Version: 28 });
    await openUpload();
    expect(isThere("Take a photo")).toBe(false);
    expect(isThere("Choose a photo")).toBe(true);
    Object.assign(Platform, { Version: 29 });
    await openUpload();
    expect(isThere("Take a photo")).toBe(true);
  });

  it("needs a file, one that isn't too large and that the server takes", async () => {
    await openUpload();
    // They went back without choosing.
    await press("Choose a file");
    await press("Upload");
    expect(words()).toContain("Choose a file.");
    // Next to the button too, with the name of what is missing, and the page goes there.
    expect(words().split("\nChoose a file.")).toHaveLength(3);
    expect(moved.scrolledTo).toHaveLength(1);
    person.picks = { ...PDF, size: MAX_DOCUMENT_BYTES + 1 };
    await press("Choose a file");
    await press("Upload");
    expect(words()).toContain("That file is too large. Files can be up to 25 MB.");
    person.picks = { ...PDF, uri: "file:///cache/DocumentPicker/b.docx", name: "b.docx" };
    await press("Choose a file");
    expect(words()).toContain("Only a PDF or a photo can be uploaded.");
    // The one before is still chosen, and nothing is left of the other.
    expect([...onPhone.keys()]).toEqual([PDF.uri]);
    expect(upload).not.toHaveBeenCalled();
  });

  it("hides one by its file name, until they give it another title", async () => {
    person.picks = { ...PDF, name: "HIV result.pdf" };
    await openUpload();
    await press("Choose a file");
    expect(button("Sensitive").props.accessibilityState.checked).toBe(true);
    await type("Title (optional)", "Blood");
    expect(button("Sensitive").props.accessibilityState.checked).toBe(false);
    await press("Kind of document (optional): Mental health");
    expect(button("Sensitive").props).toMatchObject({
      accessibilityState: { checked: true, disabled: true },
    });
  });

  it("keeps the file if it couldn't be uploaded, and sends them to look if nobody knows", async () => {
    person.picks = PDF;
    await openUpload();
    await press("Choose a file");
    upload.mockRejectedValueOnce(new TypeError("Network request failed"));
    await press("Upload");
    expect(words()).toContain("We don't know if your document was uploaded.");
    expect(words()).toContain("Chosen: Letter.pdf");
    expect(onPhone.size).toBe(1);
    await press("Go to your documents");
    expect(words()).toContain("No documents yet.");
  });

  it("leaves nothing on the phone if they take it back, choose another one or sign out", async () => {
    keepNoCopies();
    // From an upload that the end of the app cut off.
    onPhone.set("file:///cache/ImagePicker/old.jpg", JPEG);
    await openUpload();
    expect(onPhone.size).toBe(0);
    person.picks = PDF;
    await press("Choose a file");
    person.picks = PHOTO;
    await press("Choose a photo");
    expect([...onPhone.keys()]).toEqual([PHOTO.uri]);
    await press("Don't use this file");
    expect(onPhone.size).toBe(0);
    await press("Choose a photo");
    expect(onPhone.size).toBe(1);
    for (const heard of hearing) heard(null);
    expect(onPhone.size).toBe(0);
  });

  it("leaves nothing if the session ends while they are in the camera", async () => {
    keepNoCopies();
    await openUpload();
    for (const picks of [PHOTO, PDF]) {
      const way = picks === PDF ? "Choose a file" : "Take a photo";
      const meanwhile = () => hearing.forEach((heard) => heard(null));
      Object.assign(person, { picks, meanwhile });
      await press(way);
      expect(onPhone.size).toBe(0);
      expect(words()).not.toContain("Chosen:");
    }
  });
});

it("knows a file by its type, or by its name if the phone doesn't say the type", () => {
  expect(typeOfFile({ name: "a.PDF" })).toBe("application/pdf");
  expect(typeOfFile({ name: "a", type: "image/HEIC" })).toBe("image/heic");
  expect(typeOfFile({ name: "a.jpeg", type: "application/octet-stream" })).toBe("image/jpeg");
  expect(typeOfFile({ name: "a.gif", type: "image/gif" })).toBeNull();
  expect(typeOfFile({ name: "pdf" })).toBeNull();
});
