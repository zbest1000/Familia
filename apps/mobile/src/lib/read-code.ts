// Finds a QR code in a picture, on an Android phone. An iPhone does that itself. Android's own way is
// Google's ML Kit, which reports to Google, so it is not in the app: see app.config.js.

import { decode } from "jpeg-js";
import jsQR from "jsqr";

/**
 * More than the camera is asked for. A phone that only has larger pictures would need many seconds for
 * each, and could not be used meanwhile. In millions of points.
 */
const MOST_POINTS = 2;

/** Lets the phone do something else first, such as a press on "Stop the camera". */
const letOthers = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** What a code in the middle of this JPEG says, or null if there is none. Fails if it can't be read. */
export async function readCode(jpeg: Uint8Array): Promise<string | null> {
  await letOthers();
  const { data, width, height } = decode(jpeg, {
    ...{ useTArray: true, formatAsRGBA: true, maxResolutionInMP: MOST_POINTS },
  });
  await letOthers();
  const side = Math.min(width, height);
  const middle = middleOf(data, width, height, side);
  return jsQR(middle, side, side, { inversionAttempts: "dontInvert" })?.data || null;
}

/** The square that the page shows. It is less to look at than the whole picture. */
function middleOf(data: Uint8Array, width: number, height: number, side: number) {
  const square = new Uint8ClampedArray(side * side * 4);
  const [left, top] = [(width - side) >> 1, (height - side) >> 1];
  for (let y = 0; y < side; y++) {
    const from = ((top + y) * width + left) * 4;
    square.set(data.subarray(from, from + side * 4), y * side * 4);
  }
  return square;
}
