// The frame of the phone app: its places, its lists, and what its forms say.

export const mobileShell = {
  // Beside each row that has no screen on the phone yet
  "phone.onWebsite": "On the website",
  "phone.onWebsite.hint": "Opens in your browser",
  "phone.onWebsite.about":
    "Some of these open on our website, in your browser. You may need to sign in there too.",
  "phone.loadFailed": "We couldn't load this. Try again in a moment.",
  "phone.dateSoFar": "This says {date}.",
  "date.monthWrong": "Write the month as a number from 1 to 12.",
  "phone.checkIn.new": "New check-in",

  // Signing in
  "phone.signin.title": "Welcome back",
  "phone.signin.intro": "Enter the email you used to sign up. We'll send a one-time code.",
  "phone.signin.email": "Email",
  "phone.signin.sendCode": "Send code",
  "phone.signin.verify": "Verify and sign in",
  "phone.signin.signUp": "New here? Create an account",
} as const;
