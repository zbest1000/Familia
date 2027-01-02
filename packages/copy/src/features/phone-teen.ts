// The phone app: teen accounts and their guardians. Every key begins with "phone.teen.". Most words are
// those of the website, in teen-accounts.ts: these are only what differs on a phone.

export const phoneTeen = {
  /** The way to confirming a teen. Only an adult has it. */
  "phone.teen.open": "Scan a code or paste a link",
  "phone.teen.how":
    "Ask the teen for the link or code that they made for you. You can scan the code here, or paste the link.",
  "phone.teen.paste": "Link from the teen",
  "phone.teen.notALink":
    "This isn't a link from a teen. Ask them for the link that they made for you.",
  "phone.teen.otherSite":
    "This belongs to another site, so we didn't open it. Ask the teen for the link that they made for you.",
  "phone.teen.adultsOnly": "Only an adult can confirm a teen account.",
  /** For a teen who waits. In place of `teen.wait.families`, as the page has another name here. */
  "phone.teen.families":
    "People in your families still see your name and age, and the alerts that you sent them. You can leave all your families under What you agreed to.",
  // The card of a teen is gone as soon as they leave the page, and opening it again is written down again.
  "phone.teen.card.closes": "It closes when you leave this page.",
} as const;
