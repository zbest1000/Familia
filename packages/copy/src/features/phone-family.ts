// The phone app: families. Every key begins with "phone.join.", "phone.family." or "phone.agree.". Most
// words are those of the website, in en.ts: these are only what differs on a phone.

import { APP_NAME } from "../app-name.js";

export const phoneFamily = {
  // Scanning a code, or pasting a link
  /** Between the button for the camera and the field for the link. */
  "phone.join.or": "or",
  /** Below a code that fills the phone. */
  "phone.join.scanThis": `Ask them to scan this with the camera of their phone, or in ${APP_NAME}.`,
  /** Below the name of the field for the link. */
  "phone.join.pasteHint":
    "Press and hold the field, then choose Paste. A link begins with https://",
  /** The camera is on for a while and has found no code. */
  "phone.join.nothingYet":
    "Nothing found yet. Hold the phone a little further away, or stop the camera and paste the link.",
  "phone.join.cameraRefused":
    "The app isn't allowed to use the camera. You can allow it in your phone's settings, or paste the link.",

  // What is new
  /** On Home, after the first of three or more. */
  "phone.family.news.more": "And {count} more.",

  // One person, and handing a family over
  /** Above the page until the name is there. */
  "phone.family.person": "Someone in your family",
  "phone.family.person.gone": "This person is not in this family any more.",
  /** In place of a page about someone. It gives no reason, because the reason can be a block. */
  "phone.family.person.nothing": "There is nothing to show for this person.",
  "phone.family.shareWith": "What I share with {name}",
  "phone.family.person.choose": "Choose what {name} sees",
  "phone.family.person.change": "Change what {name} sees",
  "phone.family.family.choose": "Choose what this family sees",
  "phone.family.family.change": "Change what this family sees",
  "phone.family.leave.title": "Leave without saving?",
  "phone.family.leave.does": "Nothing that you changed here is saved.",
  "phone.family.leave.yes": "Leave without saving",
  "phone.family.leave.no": "Stay here",
  /** Above these two pages until the name is there. */
  "phone.family.preview": "What someone sees",
  "phone.family.sharedFrom": "What someone shares with you",
  "phone.family.related": "How you are related",
  /** The title of a page. The button that leads to it says "See what {name} sees". */
  "phone.family.seenBy": "What {name} sees",
  "phone.family.seenBy.about": "Open a part to see it the way they do. Only you can see this page.",
  /** A switch, so it is a name and not what pressing it does. */
  "phone.family.alertsFrom": "Alerts from {name}",
  "phone.family.handOver.intro":
    "They have to accept. Until then you still manage the family. Afterwards you're a member like the others.",
  "phone.family.handOver.yes": "Ask them to take over",
  "phone.family.handOver.choose": "Choose who you want to ask.",
  "phone.family.handOver.nobody": "There is nobody here you can ask right now.",

  // Agreeing. The app has the text in it, so reloading a page brings no newer one.
  "phone.agree.changed":
    "This text has changed. Update the app to read the new one, then try again.",
} as const;
