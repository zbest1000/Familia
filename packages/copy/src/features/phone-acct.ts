// The phone app: signing in and the account. Every key begins with "phone.acct.".

import { APP_NAME } from "../app-name.js";

export const phoneAcct = {
  // Signing in
  "phone.acct.code.title": "Enter the code",
  // The address follows, on a line of its own.
  "phone.acct.code.sentTo": "We sent it to",
  // The title says it already, unless the keyboard has pushed that away.
  "phone.acct.code.label": "Code from the email",
  "phone.acct.code.new": "Send a new code",
  "phone.acct.code.newSent": "New code sent.",
  "phone.acct.code.otherEmail": "Use another email",
  "phone.acct.second.title": "One more step",
  // When no answer came at all. Then it is not about the address.
  "phone.acct.noServer": "We couldn't reach our server. Check your connection and try again.",

  // Confirming that it's you. The address follows, on a line of its own.
  "phone.acct.confirm.emailTo": "We'll email a code to",

  // An account that can't be used, or that we couldn't ask about
  "phone.acct.title": "Your account",
  // While the app starts, after three seconds without an answer.
  "phone.acct.slow": "This is taking longer than usual. Check your connection.",
  // After "Check again", when nothing has changed. One for each state.
  "phone.acct.still.setup": "This account isn't ready yet.",
  "phone.acct.still.guardian": "Your parent or guardian hasn't confirmed yet.",
  "phone.acct.still.withdrawn": "You haven't agreed again yet.",
  "phone.acct.still.restricted": "Nothing has changed.",
  "phone.acct.support": "Write to support",
  "phone.acct.support.to": "Write to {email}",

  // Profile
  "phone.acct.profile.change": "Change",
  "phone.acct.profile.changeAll": "Change your profile",
  "phone.acct.profile.age": "You are {age}.",

  // Sign-in security
  "phone.acct.step.off": "The second step is off",
  "phone.acct.step.on": "The second step is on",
  // What is new, below one of these two titles.
  "phone.acct.step.nowOn":
    "Your other devices are signed out. The recovery codes you saved work now.",
  "phone.acct.step.nowOff": `You can remove ${APP_NAME} from your authenticator app.`,
  "phone.acct.step.setupUnused": "The app entry and the recovery codes from this setup don't work.",
  "phone.acct.step.since": "Since {date}",
  "phone.acct.step.codesLeft": "Recovery codes left",
  "phone.acct.step.codesLeft.value": "{count} of 10",
  "phone.acct.step.turnOff.title": "Turn off the second step?",
  "phone.acct.step.key": "Key",

  // Signed-in devices
  "phone.acct.devices": "These devices are signed in to your account.",
  "phone.acct.thisPhone": "This phone",
  "phone.acct.otherDevices": "Other devices",
  "phone.acct.lastUsed": "Last used {time}",
  "phone.acct.signedIn": "Signed in {time}",
  "phone.devices.ask": "Sign out {device}?",
  "phone.devices.ask.does":
    "It has to sign in again. What it has already on its screen or in a widget can stay until it next has a connection.",

  // What they agreed to
  "phone.acct.privacy": "Each text, with the day you agreed to it.",
  "phone.acct.privacy.textOf": "Text of {date}",
  "phone.agree.read": "Read “{title}”",
  "phone.agree.otherText": "You agreed to the text of {date}. This is a different one.",
  // What a screen reader says for the button. There is one for each text.
  "phone.agree.withdraw": "Withdraw this agreement: {title}",

  // Activity log. Two short names, so that both are seen beside each other. What the second one
  // leaves out stands below it.
  "phone.acct.activity.all": "Everything",
  "phone.acct.activity.byMe": "What I did",
  "phone.acct.again": "{count} times in that hour",
  // Several within the same second.
  "phone.acct.times": "{count} times",
} as const;
