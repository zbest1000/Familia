// The card for Google Wallet and Apple Wallet. It has nothing about health, because Google and
// Apple keep a copy of it. Without the settings in docs/wallet-cards.md no page shows any of this.

import { APP_NAME } from "../app-name.js";

export const walletCards = {
  // On the card itself
  "wallet.card.title": "Emergency information",

  // The page that offers it
  "wallet.title": "In your phone's wallet",
  "wallet.about":
    "Put your code on a card in the wallet of your phone, next to your bank cards and tickets.",
  "wallet.contains": `The card has the name ${APP_NAME}, the words “Emergency information”, and your code with its link. Nothing about your health is on it.`,
  "wallet.copy.google":
    "Google will hold a copy of what is on the card, under its own rules, not ours.",
  "wallet.copy.apple":
    "Apple will hold a copy of what is on the card if your wallet is in iCloud, under its own rules, not ours.",
  "wallet.copy.means":
    "Anyone who has the code or its link can open your emergency card. Depending on the settings of your phone, that can be someone who picks it up.",
  "wallet.off":
    "If you switch your code off or replace it, the card in the wallet opens nothing. It stays there until you delete it on your phone. We can't do that for you.",
  "wallet.name": "Also put my first name on it",
  "wallet.add.google": "Add to Google Wallet",
  "wallet.add.apple": "Add to Apple Wallet",
  "wallet.turnOn.sure": "Turn your code on?",
  "wallet.turnOn.means":
    "The wallet needs your code. Once it is on, anyone who scans it can read your emergency card without signing in.",
  "wallet.turnOn.yes": "Turn the code on",
  "wallet.replace.sure": "Make a new code for the wallet?",
  "wallet.replace.means":
    "Your code is on, but we can't show it again. So the wallet needs a new one. The old one then stops working at once, also on paper, on your lock screen and on a card that is already in a wallet.",
  "wallet.replace.print":
    "Do you want to print the new code too? Then make it on the page “Code for your card”. You can also add it to the wallet from there.",
  "wallet.replace.yes": "Make a new code",
  "wallet.no": "Not now",
  "wallet.google.ready": "Your card is ready. Google Wallet opens on Google's own site.",
  "wallet.google.go": "Go on to Google Wallet",
  "wallet.apple.ready":
    "Your card is ready. If your phone doesn't ask to add it, open the file that was downloaded.",
  "wallet.apple.fileName": "emergency-card.pkpass",
  "wallet.codeChanged": "Your code was changed meanwhile, so no card was made. Try again.",
  "wallet.codeChanged.onItsPage":
    "Your code was replaced or switched off meanwhile, so no card was made. The code that was here opens nothing any more. Don't use it, and make a new one below.",
  "wallet.failed": "We couldn't make the card. Try again.",

  // The activity log
  "activity.emergencyInWallet": "A card with your emergency code was made for a wallet.",
} as const;
