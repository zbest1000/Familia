// What a reading process may answer. It opened a stranger's file, so reader.ts
// checks every answer, and takes nothing that is longer or of another shape.

import { z } from "zod";

import { MAX_TEXT } from "./storable.js";

const short = z.string().max(500);

const analyte = z.object({
  name: short,
  value: short,
  numericValue: z.number().nullable(),
  unit: short.nullable(),
  flag: z.enum(["high", "low", "normal", "unknown"]).nullable(),
  confidence: z.number().min(0).max(1),
  matchedPattern: short,
});

const extractionResult = z.object({
  rawText: z.string().max(MAX_TEXT),
  /** Before the text was cut. */
  rawTextLength: z.number().int().nonnegative(),
  /** Read completely. A page can be left out, or be read only in part. */
  pages: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
  textLayerSource: z.enum(["pdf-text-layer", "tesseract", "none"]),
  durationMs: z.number().nonnegative(),
  analytes: z.array(analyte).max(100),
  modelVersion: short,
});

const answer = z.union([
  z.object({ result: extractionResult }),
  z.object({
    failure: z.object({
      // It goes into the log, so it must not be a sentence.
      errorClass: z.string().regex(/^[\w./-]{1,100}$/),
      retry: z.boolean(),
    }),
  }),
]);

export type ExtractedAnalyte = z.infer<typeof analyte>;
export type ExtractionResult = z.infer<typeof extractionResult>;
export type Answer = z.infer<typeof answer>;

/** Null if this is no answer. */
export function parseAnswer(json: string): Answer | null {
  try {
    return answer.parse(JSON.parse(json));
  } catch {
    return null;
  }
}
