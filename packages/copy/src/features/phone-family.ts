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
  /** In place of a page about someone. It gives no reason, because the reason can be a block. */
  "phone.family.person.nothing": "There is nothing to show for this person.",
  "phone.family.shareWith": "What I share with {name}",
  /** Above these two pages until the name is there. */
  "phone.family.preview": "What someone sees",
  "phone.family.sharedFrom": "What someone shares with you",
  "phone.family.related": "How you are related",
  /** The title of a page. The button that leads to it says "See what {name} sees". */
  "phone.family.seenBy": "What {name} sees",
  "phone.family.seenBy.about": "Open a part to see it the way they do. Only you can see this page.",
  /** A switch, so it is a name and not what pressing it does. */
  "phone.family.alertsFrom": "Alerts from {name}",
  "phone.family.handOver.choose": "Choose who you want to ask.",
  "phone.family.handOver.nobody": "There is nobody here you can ask right now.",

  // Agreeing. The app has the text in it, so reloading a page brings no newer one.
  "phone.agree.changed":
    "This text has changed. Update the app to read the new one, then try again.",
} as const;
