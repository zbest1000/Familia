// The phone app: families. Every key begins with "phone.join.", "phone.family." or "phone.agree.". Most
// words are those of the website, in en.ts: these are only what differs on a phone.

export const phoneFamily = {
  // Scanning a code, or pasting a link
  /** Between the button for the camera and the field for the link. */
  "phone.join.or": "or",
  "phone.join.cameraRefused":
    "The app isn't allowed to use the camera. You can allow it in your phone's settings, or paste the link.",

  // What is new
  /** On Home, after the first of three or more. */
  "phone.family.news.more": "And {count} more.",

  // One person, and handing a family over
  /** Above the page until the name is there. */
  "phone.family.person": "Someone in your family",
  "phone.family.person.gone": "This person is not in this family any more.",
  "phone.family.handOver.choose": "Choose who you want to ask.",
  "phone.family.handOver.nobody": "There is nobody here you can ask right now.",

  // Agreeing. The app has the text in it, so reloading a page brings no newer one.
  "phone.agree.changed":
    "This text has changed. Update the app to read the new one, then try again.",
} as const;
