// The phone app: families. Every key begins with "phone.join.", "phone.family." or "phone.agree.". Most
// words are those of the website, in en.ts: these are only what differs on a phone.

export const phoneFamily = {
  // Scanning a code, or pasting a link
  /** Between the button for the camera and the field for the link. */
  "phone.join.or": "or",
  "phone.join.cameraRefused":
    "The app isn't allowed to use the camera. You can allow it in your phone's settings, or paste the link.",
} as const;
