// What somebody filled in is as much a part of the document as what is printed.

import { expect, it } from "vitest";

import { extract } from "../src/extract";

const PRINTED = "Example Clinic, new patient form. Please fill in all of the fields.";

/** A page with printed text and these annotations. `more` holds objects from number 20. */
function form(annotations: string[], { more = [] as string[], acroForm = "" } = {}): Buffer {
  const content = `BT /F 12 Tf 20 700 Td (${PRINTED}) Tj ET`;
  const numbers = annotations.map((_, i) => `${100 + i} 0 R`).join(" ");
  return Buffer.from(
    [
      `%PDF-1.4\n1 0 obj <</Type /Catalog /Pages 2 0 R /AcroForm <</Fields [${numbers}] ${acroForm}>>>> endobj`,
      "2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj",
      `3 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Annots [${numbers}]`,
      "/Resources <</Font <</F 5 0 R>>>>>> endobj",
      `4 0 obj <</Length ${content.length}>> stream\n${content}\nendstream endobj`,
      "5 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica>> endobj",
      // An empty drawing, for boxes.
      "6 0 obj <</Type /XObject /Subtype /Form /BBox [0 0 9 9] /Length 0>> stream\n\nendstream endobj",
      ...more.map((object, i) => `${20 + i} 0 obj ${object} endobj`),
      ...annotations.map(
        (part, i) =>
          `${100 + i} 0 obj <</Type /Annot /Rect [20 ${600 - i * 30} 300 ${620 - i * 30}] ${part}>> endobj`,
      ),
      "trailer <</Root 1 0 R>>\n",
    ].join("\n"),
    "latin1",
  );
}

const read = (buffer: Buffer) => extract({ buffer, contentType: "application/pdf" });
const drawing = (text: string) =>
  `<</Type /XObject /Subtype /Form /BBox [0 0 280 20] /Resources <</Font <</F 5 0 R>>>> /Length ${text.length + 28}>> stream\nBT /F 12 Tf 2 5 Td (${text}) Tj ET \nendstream`;
const FIELD = "/Subtype /Widget /DA (/F 12 Tf 0 g)";
const TEXT = `${FIELD} /FT /Tx`;
const BOX = `${FIELD} /FT /Btn`;
const AP = "/AP <</N <</Yes 6 0 R /Off 6 0 R>>>>";
const READ = { pages: 1, totalPages: 1 };
const NOT_READ = { pages: 0, totalPages: 1 };

it("reads what is typed into a field", async () => {
  const result = await read(
    form([
      `${TEXT} /T (a) /V (Allergic to penicillin)`,
      `${TEXT} /T (b) /TU (Date of birth) /V <FEFF0031003900380031>`,
      `${TEXT} /T (c)`,
    ]),
  );
  expect(result.rawText).toContain(PRINTED);
  expect(result.rawText).toContain("Allergic to penicillin");
  expect(result.rawText).toContain("Date of birth: 1981");
  expect(result).toMatchObject(READ);
});

it("reads it when the viewer has to draw it", async () => {
  const result = await read(
    form([`${TEXT} /T (a) /V (Allergic to penicillin)`], { acroForm: "/NeedAppearances true" }),
  );
  expect(result.rawText).toContain("Allergic to penicillin");
  expect(result).toMatchObject(READ);
});

it("reads a value that is only drawn, or held as a stream", async () => {
  const long = "Takes warfarin";
  const result = await read(
    form([`${TEXT} /T (a) /AP <</N 20 0 R>>`, `${TEXT} /T (b) /V 21 0 R`], {
      more: [drawing("Asthma"), `<</Length ${long.length}>> stream\n${long}\nendstream`],
    }),
  );
  expect(result.rawText).toContain("Asthma");
  expect(result.rawText).toContain(long);
  expect(result).toMatchObject(READ);
});

it("reads choices as the page shows them", async () => {
  const options = "/Opt [[(a) (Blood group A)] [(b) (Blood group B)] [(c) (Latex)]]";
  const { rawText } = await read(
    form([
      `${FIELD} /FT /Ch /Ff 131072 /T (one) ${options} /V (b)`,
      `${FIELD} /FT /Ch /Ff 2097152 /T (two) ${options} /V [(a) (c)] /I [0 2]`,
      `${FIELD} /FT /Ch /Ff 393216 /T (own) ${options} /V (Something else)`,
    ]),
  );
  expect(rawText).toContain("\none: Blood group B\n");
  expect(rawText).toContain("\ntwo: Blood group A, Latex\n");
  expect(rawText).toContain("Something else");
});

it("names the boxes that are ticked, and no others", async () => {
  const { rawText } = await read(
    form(
      [
        `${BOX} /T (Diabetes) /V /Yes /AS /Yes ${AP}`,
        `${BOX} /T (Epilepsy) /V /Off /AS /Off ${AP}`,
        `${BOX} /T (Heart) ${AP}`,
        `${BOX} /T (x1) /TU (Smoker) /V /Yes`,
        `${FIELD} /Parent 20 0 R /AS /0 /AP <</N <</0 6 0 R /Off 6 0 R>>>>`,
        `${FIELD} /Parent 20 0 R /AS /Off /AP <</N <</1 6 0 R /Off 6 0 R>>>>`,
      ],
      { more: ["<</FT /Btn /Ff 32768 /T (Pregnant) /V /0 /Opt [(Not now) (Yes, now)]>>"] },
    ),
  );
  expect(rawText).toContain("Diabetes: Yes");
  expect(rawText).toContain("x1 (Smoker): Yes");
  expect(rawText).toContain("Pregnant: Not now");
  for (const none of ["Epilepsy", "Heart", "Yes, now"]) expect(rawText).not.toContain(none);
});

it("reads notes", async () => {
  const { rawText, ...result } = await read(
    form([
      "/Subtype /Text /Contents (Ask about the rash)",
      "/Subtype /FreeText /DA (/F 12 Tf 0 g) /Contents (Dose was halved)",
      "/Subtype /Highlight /QuadPoints [20 720 90 720 20 700 90 700] /Contents (Not any more)",
      "/Subtype /Text /F 2 /Contents (Hidden note)",
    ]),
  );
  expect(rawText).toContain("Ask about the rash");
  expect(rawText).toContain("Dose was halved");
  expect(rawText).toContain("Not any more");
  expect(rawText).not.toContain("Hidden note");
  expect(result).toMatchObject(READ);
});

it("leaves out passwords, hidden fields and defaults that nobody filled in", async () => {
  const { rawText, ...result } = await read(
    form([
      `${TEXT} /T (a) /Ff 8192 /V (secret1)`,
      `${TEXT} /T (b) /F 2 /V (secret2)`,
      `${TEXT} /T (c) /F 32 /V (secret3)`,
      `${TEXT} /T (d) /DV (default4)`,
    ]),
  );
  expect(rawText).not.toMatch(/secret|default/);
  expect(result).toMatchObject(READ);
});

it("does not call a page read with a value that it cannot get", async () => {
  expect(await read(form([`${TEXT} /T (a) /V <</Odd true>>`]))).toMatchObject(NOT_READ);
  const other = form([], {
    acroForm: "/XFA 20 0 R",
    more: ["<</Length 6>> stream\n<xdp/>\nendstream"],
  });
  expect(await read(other)).toMatchObject(NOT_READ);
});

/** The lines after the printed text. */
const linesOf = async (buffer: Buffer) => {
  const { rawText } = await read(buffer);
  return rawText
    .slice(rawText.indexOf(PRINTED) + PRINTED.length)
    .trim()
    .split("\n");
};

it("keeps equal answers with their own questions", async () => {
  const answers = {
    Allergies: "None",
    Medication: "None",
    Reactions: "Penicillin",
    Operations: "None",
  };
  const fields = Object.entries(answers).map(
    ([name, value]) => `${TEXT} /T (${name}) /V (${value})`,
  );
  expect(await linesOf(form(fields))).toEqual([
    "Allergies: None",
    "Medication: None",
    "Reactions: Penicillin",
    "Operations: None",
  ]);
});

it("keeps boxes apart whose tooltips are only Yes and No", async () => {
  const box = (name: string, tip: string, state: string) =>
    `${BOX} /T (${name}) /TU (${tip}) /V /${state} /AS /${state} /AP <</N <</On 6 0 R /Off 6 0 R>>>>`;
  const boxes = ["Smoker", "Diabetes", "Pregnant"].flatMap((name, i) => [
    box(`${name} 1`, "Yes", i === 1 ? "Off" : "On"),
    box(`${name} 2`, "No", i === 1 ? "On" : "Off"),
  ]);
  expect(await linesOf(form(boxes))).toEqual([
    "Smoker 1 (Yes): On",
    "Diabetes 2 (No): On",
    "Pregnant 1 (Yes): On",
  ]);
});

it("keeps ten equal answers, with and without names", async () => {
  const ten = Array.from({ length: 10 }, (_, i) => i);
  const named = ten.map((i) => `${TEXT} /T (Text${i}) /V (None)`);
  expect(await linesOf(form(named))).toEqual(ten.map((i) => `Text${i}: None`));
  const same = ten.map((i) => `${TEXT} /T (Text${i}) /TU (Details) /V (None)`);
  expect(await linesOf(form(same))).toEqual(ten.map(() => "Details: None"));
  const nameless = ten.map(() => `${TEXT} /V (None)`);
  expect(await linesOf(form(nameless))).toEqual(ten.map(() => "Field without a name: None"));
});

it("says once what one field says in two places", async () => {
  const twice = [`${FIELD} /Parent 20 0 R`, `${FIELD} /Parent 20 0 R`];
  const more = ["<</FT /Tx /T (Name) /V (Alex)>>"];
  expect(await linesOf(form(twice, { more }))).toEqual(["Name: Alex"]);
});

it("does not say which box of a group is ticked when the file does not", async () => {
  const kids = ["Yes", "No"].map((tip) => `${FIELD} /Parent 20 0 R /TU (${tip})`);
  const more = ["<</FT /Btn /Ff 32768 /T (Pregnant) /V /1>>"];
  expect(await linesOf(form(kids, { more }))).toEqual(["Pregnant: 1"]);
});

it("goes from top to bottom, then from left to right", async () => {
  const at = (name: string, x: number, y: number) =>
    `${TEXT} /T (${name}) /V (None) /Rect [${x} ${y} ${x + 90} ${y + 20}]`;
  const fields = [at("d", 20, 300), at("b", 200, 503), at("c", 400, 498), at("a", 20, 500)];
  const lines = await linesOf(form(fields));
  expect(lines).toEqual(["a: None", "b: None", "c: None", "d: None"]);
});

it("shows which lines go on with an answer or a note", async () => {
  const lines = await linesOf(
    form([`${TEXT} /T (a) /V (Aspirin\\nIbuprofen)`, "/Subtype /Text /Contents (Rash)"]),
  );
  expect(lines).toEqual(["a: Aspirin", "  Ibuprofen", "Note: Rash"]);
});
