// Accounts for people from 13 to 17, and the guardian who confirms them. The rules are in teen.ts
// of @familia/domain. No page here says what a teen keeps private: it only says that it is.

import { APP_NAME } from "../app-name.js";

export const teenAccounts = {
  "activity.guardianInvited": "A link for a parent or guardian was made.",
  "activity.guardianInviteEnded": "The link for a parent or guardian was switched off.",
  "activity.guardianConfirmed": "A parent or guardian was confirmed.",
  "activity.guardianEnded": "A parent or guardian was removed.",
  "activity.guardianSawCard": "An emergency card was opened by a parent or guardian.",
  "activity.guardianGrownUp": "A teen account became a full account.",

  "email.guardianEnded.subject": `Your ${APP_NAME} account is paused`,
  "email.guardianEnded.body": `You have no parent or guardian in ${APP_NAME} any more, so your account is paused. We've kept everything that you saved.\n\nWhile it's paused, your health records don't open for anyone, and the code of your emergency card doesn't open it.{families}\n\nTo use your account again, ask a parent or guardian to confirm it. You can make a link for them here:\n{page}\n\n— ${APP_NAME}`,

  // Goes into the email above while family features are on
  "email.guardianEnded.families":
    "\n\nIf you're in a family here, people in it still see your name and age, and the alerts that you sent them. You can still leave your families.",

  // The same for every age below the first one, and it names none
  "signup.tooYoung.title": "We can't make an account for you",
  "signup.tooYoung": `${APP_NAME} isn't for people of your age yet. A parent can keep your health records in another way.`,
  "profile.tooYoung": `${APP_NAME} isn't for people of this age yet, so we didn't save this and nothing has changed. If the date of birth is right, write to support.`,
  "profile.birthDateLocked":
    "You can't change your date of birth while you have a teen account. If it's wrong, write to support.",

  "teen.notReviewed":
    "The rules for teen accounts are part of the test version. A lawyer hasn't checked them yet.",

  // What someone is to the teen
  "teen.relationship.parent": "Parent",
  "teen.relationship.step_parent": "Step-parent",
  "teen.relationship.adoptive_parent": "Adoptive parent",
  "teen.relationship.foster_parent": "Foster parent",
  "teen.relationship.grandparent": "Grandparent with custody",
  "teen.relationship.guardian": "Legal guardian",

  // The teen waits for a guardian
  "teen.wait.title": "Ask a parent or guardian",
  "teen.wait.why":
    "Because of your age, a parent or legal guardian has to confirm your account before you can use it. They need an account of their own, and they have to be an adult.",
  "teen.wait.kept":
    "Until then you can't see or add anything about your health. If you had saved something before, we've kept it.",
  "teen.wait.sees": "What they'll see",
  "teen.wait.sees.list": "Your name, your age, and your emergency card if you make one.",
  "teen.wait.sees.not":
    "They can't see your records, your check-ins or anything else you save here, unless you choose to show it to them. They can never see your period calendar. How you sign in stays yours alone.",
  "teen.wait.sees.end":
    "They can end this at any time. Your account is then paused until a parent or guardian confirms it again.",
  "teen.wait.families":
    "People in your families still see your name and age, and the alerts that you sent them. You can leave all your families under Privacy choices.",
  "teen.wait.yours": "What you can still do",
  "teen.wait.yours.list":
    "You can withdraw what you agreed to, and look after how you sign in, also while you wait.",
  "teen.wait.loadFailed": "We couldn't load this page. Try again in a moment.",
  "teen.wait.check": "Check again",
  "teen.wait.notYet": "Nobody has confirmed your account yet.",

  "teen.link.title": "A link for them",
  "teen.link.intro":
    "Give this link only to your parent or guardian. They open it, sign in and confirm. It works for 7 days, and only once.",
  "teen.link.make": "Make a link",
  "teen.link.made": "The link is ready.",
  "teen.link.makeFailed": "We couldn't make a link. Try again.",
  "teen.link.code": "Code for your parent or guardian",
  "teen.link.until": "It works until {date}.",
  "teen.link.label": "Link",
  "teen.link.copy": "Copy the link",
  "teen.link.copied": "Copied.",
  "teen.link.copyFailed": "We couldn't copy it. Select the link and copy it.",
  "teen.link.shareFailed": "We couldn't share it. Copy the link instead.",
  "teen.link.replace": "Replace the link",
  "teen.link.replace.title": "Replace this link?",
  "teen.link.replaced": "This is the new link. The old one has stopped working.",
  "teen.link.end": "Switch the link off",
  "teen.link.end.title": "Switch this link off?",
  "teen.link.ended": "The link is off.",
  "teen.link.endFailed": "We couldn't switch it off, so it may still work. Try again.",
  "teen.link.stops": "The link stops working at once, also for someone who already has it.",
  "teen.link.keep": "Keep it",

  // What the link opens
  "teen.confirm.title": "Confirm a teen account",
  "teen.confirm.signedOut":
    "Someone from 13 to 17 has asked you to confirm their account, as their parent or legal guardian.",
  "teen.confirm.accountFirst":
    "You need an account of your own for this, and you have to be an adult. Sign in or create one first. Then we show you who asked.",
  "teen.confirm.noLink":
    "Open the link that the teen gave you. If you did, it may have been cut off. Ask them to send it again.",
  "teen.confirm.over":
    "This link doesn't work. It may be too old, used already or switched off. Ask for a new one.",
  "teen.confirm.loadFailed": "We couldn't open the link. Try again in a moment.",
  "teen.confirm.who": "{name}, {age} years old",
  "teen.confirm.asks": "They ask you to confirm their account.",
  "teen.confirm.youSee": "What you'll see",
  "teen.confirm.youSee.list": "Their name, their age, and their emergency card if they make one.",
  "teen.confirm.youSee.not":
    "Everything else that they save is private, unless they choose to show it to someone. How they sign in is always private. When you open their emergency card, they can see that you did.",
  "teen.confirm.theySee": "What they'll see",
  "teen.confirm.theySee.list": "Your name, and what you are to them.",
  "teen.confirm.until":
    "You can end this at any time. We then tell them, and their account is paused until a parent or guardian confirms it again. On their 18th birthday it ends by itself.",
  "teen.confirm.relationship": "What are you to them?",
  "teen.confirm.relationship.choose": "Choose one",
  "teen.confirm.relationship.missing": "Choose what you are to them.",
  // When this changes, change GUARDIAN_STATEMENT in @familia/domain too.
  "teen.confirm.statement": `I'm an adult, and I'm the parent or legal guardian of {name}. I agree that they use ${APP_NAME} and keep their health data in it.`,
  "teen.confirm.statement.missing": "To go on, check this box.",
  "teen.confirm.yes": "Confirm their account",
  "teen.confirm.failed": "We couldn't confirm the account. Try again.",
  "teen.confirm.unsure":
    "We don't know if that worked. Look under Teen accounts in Me, or try again.",
  "teen.confirm.tooMany":
    "You're the guardian of as many teens as one person can be here. Write to support if you need more.",
  "teen.confirm.textChanged":
    "The text that you agree to has changed. Load this page again to see the new one.",
  "teen.confirm.done": "You've confirmed the account of {name}. They can use it now.",
  "teen.confirm.done.go": "See what you can do",

  // In Me, for both sides
  "teen.mine.title": "Teen accounts",
  "teen.mine.about": "A parent or guardian and the teen they confirmed",
  "teen.mine.loadFailed": "We couldn't load this. Try again in a moment.",
  "teen.mine.none": "You aren't connected with a teen account.",
  "teen.mine.none.how":
    "A teen from 13 to 17 signs up with their own email address. They then get a link for a parent or guardian. Open it to confirm their account.",
  "teen.mine.guardian": "Your parent or guardian",
  "teen.mine.guardian.since": "{relationship}. They confirmed your account on {date}.",
  "teen.mine.guardian.sees":
    "They see your name, your age and your emergency card. Everything else that you save is private, unless you choose to show it to someone.",
  "teen.mine.guardian.cardOpened": "They last opened your emergency card on {date}.",
  "teen.mine.guardian.cardNever": "They haven't opened your emergency card.",
  "teen.mine.guardian.ends":
    "They can end this. Your account is then paused, and we tell you. If you don't feel safe with them, write to support or talk to an adult you trust.",
  "teen.mine.guardian.until": "On your 18th birthday it ends by itself.",
  "teen.mine.teens": "Teens you confirmed",
  "teen.mine.teen": "{name}, {age} years old",
  "teen.mine.teen.since": "You confirmed the account on {date}, as: {relationship}.",
  "teen.mine.teen.sees":
    "You see their name, age and emergency card. Everything else that they save is private, unless they choose to show it to someone.",
  "teen.mine.teen.shares": "They chose to share with you: {kinds}.",
  "teen.mine.card": "Open the emergency card",
  "teen.mine.card.of": "Open the emergency card of {name}",
  "teen.mine.card.logged": "They can see that you opened it, and when.",
  "teen.mine.card.failed": "We couldn't open the card. Try again in a moment.",
  "teen.mine.card.none": "They haven't made an emergency card yet.",
  "teen.mine.card.close": "Close the card",
  "teen.mine.end": "Stop being their guardian",
  "teen.mine.end.of": "Stop being the guardian of {name}",
  "teen.mine.end.title": "Stop being the guardian of {name}?",
  "teen.mine.end.does":
    "Their account is paused at once, and the code of their emergency card stops opening it. We tell them. They can use their account again when a parent or guardian confirms it.",
  "teen.mine.end.again": "To undo this, they have to give you a new link.",
  "teen.mine.end.keep": "Keep it as it is",
  "teen.mine.end.failed": "We couldn't end this, so nothing has changed. Try again.",
  "teen.mine.end.done": "You aren't the guardian of {name} here any more.",

  // What happened, for either side
  "teen.notice.title": "New",
  "teen.notice.confirmed": "{name} confirmed your account.",
  "teen.notice.confirmed.noName": "A parent or guardian confirmed your account.",
  "teen.notice.ended":
    "{name} isn't your guardian here any more, so your account is paused. We've kept what you saved.",
  "teen.notice.ended.noName":
    "Your guardian ended this, so your account is paused. We've kept what you saved.",
  "teen.notice.guardian_gone":
    "{name} can't be your guardian here any more, so your account is paused. We've kept what you saved.",
  "teen.notice.guardian_gone.noName":
    "Your guardian can't be one here any more, so your account is paused. We've kept what you saved.",
  "teen.notice.grown_up":
    "You're 18 now, so your account is a full account. {name} doesn't see your emergency card any more.",
  "teen.notice.grown_up.noName":
    "You're 18 now, so your account is a full account. Your guardian doesn't see your emergency card any more.",
  "teen.notice.teen_grown_up":
    "{name} is 18 now, so their account is a full account. You don't see their emergency card any more.",
  "teen.notice.teen_grown_up.noName":
    "A teen you confirmed is 18 now. You don't see their emergency card any more.",
  "teen.notice.familyProposed":
    "We also ask you both whether you want to be a family here. You can answer under Family.",
  "teen.notice.seen": "Close these messages",
  "teen.notice.seenFailed": "We couldn't close them. Try again in a moment.",
  "teen.notice.open": "Teen accounts has news for you.",

  "teen.connect.off":
    "You can't connect a health system while you have a teen account. You can still add your records yourself.",
  // As home.intro.
  "teen.home.intro":
    "Nobody else in the app can see your health records unless you choose to share them. A doctor sees only what you show them, through a link that you make. Your parent or guardian can open your emergency card.",
  "teen.home.intro.noFamily":
    "Nobody else in the app can see your health records. A doctor sees only what you show them, through a link that you make. Your parent or guardian can open your emergency card.",
  "teen.emergency.guardianSees":
    "Your parent or guardian can open this card too, without its code. You can see when they did in Me, under Teen accounts.",

  // The phone app
  "phone.guardian.title": "Ask a parent or guardian",
  "phone.guardian":
    "A parent or legal guardian has to confirm your account before you can use it. You can make a link for them on our website. Then come back to this app.",
} as const;
