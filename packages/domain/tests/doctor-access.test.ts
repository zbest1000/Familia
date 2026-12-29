import { describe, expect, it } from "vitest";

import { AuditEventType } from "../src/audit.js";
import {
  DOCTOR_SHARE_HOURS,
  DOCTOR_SHARE_TIMES,
  DoctorCode,
  doctorCodeInWords,
  DoctorNoteInput,
  DoctorNotes,
  DoctorShareInput,
  DoctorShareSection,
  doctorShareState,
  MOST_WRONG_DOCTOR_CODES,
  plainDoctorCode,
} from "../src/doctor-access.js";

const NOW = new Date("2026-12-28T12:00:00Z");
const after = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

describe("the state of a visit share", () => {
  const open = { expiresAt: after(1), endedAt: null, wrongCodes: 0 };

  it.each([
    [{}, "open"],
    [{ expiresAt: NOW }, "expired"],
    [{ wrongCodes: MOST_WRONG_DOCTOR_CODES - 1 }, "open"],
    [{ wrongCodes: MOST_WRONG_DOCTOR_CODES }, "locked"],
    [{ endedAt: after(-1) }, "ended"],
    [{ endedAt: after(-2), expiresAt: after(-1), wrongCodes: 9 }, "ended"],
  ])("with %j is %s", (more, state) => {
    expect(doctorShareState({ ...open, ...more }, NOW)).toBe(state);
  });
});

describe("what is chosen", () => {
  it("is for a day and has nothing sensitive, unless they say so", () => {
    const input = { sections: ["labResults", "labResults", "notes"] };
    expect(DoctorShareInput.parse(input)).toEqual({
      ...{ sections: ["labResults", "notes"], includeSensitive: [], hours: 24 },
    });
  });

  it("keeps the order of the parts, with the notes as the last", () => {
    expect(DoctorShareSection.options.at(-1)).toBe("notes");
    const { sections } = DoctorShareInput.parse({ sections: ["notes", "pregnancy", "allergies"] });
    expect(sections).toEqual(["allergies", "pregnancy", "notes"]);
  });

  it("offers only times that are allowed", () => {
    for (const hours of DOCTOR_SHARE_TIMES) {
      expect(DoctorShareInput.safeParse({ sections: ["notes"], hours }).success).toBe(true);
    }
    const hours = DOCTOR_SHARE_HOURS.most + 1;
    expect(DoctorShareInput.safeParse({ sections: ["notes"], hours }).success).toBe(false);
  });
});

describe("the code", () => {
  it("can be typed as it is shown", () => {
    expect(doctorCodeInWords("012345")).toBe("012 345");
    expect(plainDoctorCode(" 012 345")).toBe("012345");
    expect(DoctorCode.safeParse("012345").success).toBe(true);
    expect(DoctorCode.safeParse("12345").success).toBe(false);
  });
});

describe("what a doctor writes", () => {
  it("keeps what was left empty as nothing", () => {
    expect(DoctorNoteInput.parse({ kind: "medication", name: " Iron ", doseText: "" })).toEqual({
      ...{ kind: "medication", name: "Iron", doseText: null, frequencyText: null },
      ...{ reason: null, notes: null },
    });
  });

  it.each(["", " ", "\u200b", "Dr.\u202eX", "x".repeat(101)])(
    "refuses the name %j",
    (doctorName) => {
      const items = [{ kind: "note", text: "x" }];
      const draftId = "0f0e0d0c-0b0a-4908-8706-050403020100";
      expect(DoctorNotes.safeParse({ doctorName, items, draftId }).success).toBe(false);
      expect(DoctorNotes.safeParse({ doctorName: "Dr. X", items, draftId }).success).toBe(true);
    },
  );
});

it("has an entry in the activity log for each step", () => {
  const types: readonly string[] = AuditEventType.options;
  for (const type of ["created", "shown", "ended", "opened", "locked"]) {
    expect(types).toContain(`doctor_share.${type}`);
  }
});
