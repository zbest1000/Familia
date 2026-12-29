// The phone app: signing in and the account. Every key begins with "phone.acct.".

export const phoneAcct = {
  // Signing in
  "phone.acct.code.title": "Enter the code",
  "phone.acct.code.sentTo": "We sent it to {email}.",
  // Only for a screen reader: the title says it for everyone else.
  "phone.acct.code.label": "Code from the email",
  "phone.acct.code.new": "Send a new code",
  "phone.acct.code.newSent": "New code sent.",
  "phone.acct.code.otherEmail": "Use another email",
  "phone.acct.second.title": "One more step",

  // An account that can't be used, or that we couldn't ask about
  "phone.acct.title": "Your account",

  // Profile
  "phone.acct.profile.change": "Change",
  "phone.acct.profile.changeAll": "Change your profile",
  "phone.acct.profile.age": "You are {age}.",

  // Sign-in security
  "phone.acct.step.off": "The second step is off",
  "phone.acct.step.on": "The second step is on",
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

  // Privacy choices
  "phone.acct.privacy": "The texts you agreed to, and when.",

  // Activity log
  "phone.acct.again": "{count} times in this hour",
} as const;
