// The phone app: the PDF for a doctor, showing a doctor something, and other health systems. Every key
// begins with "phone.packet.", "phone.doctor." or "phone.connect.". Most words are those of the website,
// in en.ts, doctor-access.ts and connect.ts: these are only what differs on a phone.

export const phoneDoctor = {
  // The website says "Look in your downloads". Here it is only in the app, until they share it.
  "phone.packet.made": "Your PDF is ready.",
  "phone.packet.madeIncomplete": "Your PDF is ready. It says that it may not be complete.",
  "phone.packet.share": "Share or print it",
  "phone.packet.about":
    "You decide where it goes. This app deletes its own copy when you leave this page.",
  "phone.packet.tooMany": "You've made many PDFs in a short time. Try again in {minutes} minutes.",
  "phone.packet.cantShare": "This phone can't share files. You can make the PDF on the website.",

  /** In place of what a doctor wrote, if it looks sensitive. */
  "phone.doctor.note.hidden": "This looks sensitive, so nothing of it shows until you press Show.",
  "phone.doctor.ready.share": "Share the link",
  /** In place of a red message: the answer was lost, so it may be there. */
  "phone.doctor.new.unsure":
    "We don't know if it was made. Look at what a doctor can see now before you make another one.",
  "phone.doctor.new.look": "See what a doctor can see",

  /** Starting a connection happens on the website: that system sends people back there. */
  "phone.connect.start":
    "This opens our website in your browser. You may need to sign in there first. Connect it there, then come back here.",
} as const;
