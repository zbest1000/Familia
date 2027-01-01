// The texts that people agree to. Each agreement is stored with the version of its text.
//
// These are drafts for the test version. A privacy lawyer writes the real ones. Until then, say
// only what the app does today, and check each sentence against the code.
//
// To change a text, give it a new version and add the old one to EARLIER. Set `asksAgain`
// if people must agree to the new one before they go on. A version is the day of the text,
// with "-2" at the end for a second one on that day. The database takes no other form.

import { APP_NAME } from "./app-name.js";

export type ConsentKind = "terms" | "health_data" | "family_name_age";

type Version = { version: string; asksAgain: boolean };
type LegalText = Version & { draft: boolean; title: string; body: string[] };

/** What a block can't do. Also shown before someone confirms one. */
export const BLOCK_LIMITS = [
  "The person may notice that you're gone from their list at once. Someone who leaves a family is still listed for 30 days, as no longer in it.",
  "If one of you manages a family that the other is in or asks to join, now or later, you still see each other's name there, but no age. The other person can work out from this that there is a block.",
  "Other members may still mention either of you. Someone who compares the number of people in the family's link with the names they see may notice that a person is missing.",
  "We warn you if a person you blocked joins a family you're in, or is in one that you want to join and were never in. If you were in a family before, we can't tell you if someone you blocked is in it, unless they manage it.",
  "If you have both blocked each other, we only warn the one who was the first ever to do it, unless the other one manages the family.",
  "So someone who blocked you first can keep you from being warned about them for as long as their block stands. They are still warned about you. This is also true if they undid that first block and have blocked you again.",
  "A missing warning can show that the other person blocked you first. A warning that comes or goes can show that they undid their block or blocked you again. To know who was first, we keep which of you blocked the other first, even after a block is undone.",
  "Someone who blocked you can learn from a family's link whether you're in that family.",
  "If you undo a block, you both see each other as before in the families you still share, with what you had said about each other. So the other person can notice that there was a block. If you still don't see them, they may have blocked you too.",
  "Before there were families, two people could save a choice about sharing. It never let anyone see records. If you two still have one, a block ends it for good, also if you undo the block, and the other person can see that it ended, and when. If you have none, nothing ends.",
];

/** For the page that a family link opens, if the person was in that family and gets no warning. */
export const WAS_MEMBER_NOTE =
  "You were in this family before. We can't tell you if someone you blocked is in it.";

/** What withdrawing does, in the words of the text that people agree to. Shown before it. */
export const WITHDRAWING =
  "Your health pages then close and we don't save anything new in them. We keep what is already there. You can agree again to open them, or write to support and ask us to delete it.";

/** The same for families, as people who withdraw it also leave them. */
export const WITHDRAWING_ENDS_FAMILIES =
  "Withdrawing it also ends your part in families: you leave all your families, and your requests to join end. A family that you manage passes to the member who has been there longest, or closes if nobody else is in it. Agreeing again doesn't bring any of this back.";

/** What withdrawing the agreement about a name and age does. */
export const WITHDRAWING_NAME_AND_AGE =
  "You then leave all your families, and your requests to join end. The others see your current name for 30 days. In a family that you manage, the member who has been there longest takes over. The same happens if you withdraw your agreement about your health data.";

export const LEGAL: Record<ConsentKind, LegalText> = {
  terms: {
    version: "2026-12-28-2",
    draft: true,
    // Nothing is shared unless they choose it, on a page that says what happens.
    // What is new is about people from 13 to 17, none of whom has agreed to anything, and that a
    // person can show records to a doctor, which likewise is only what they choose.
    asksAgain: false,
    title: `Using ${APP_NAME}`,
    body: [
      `${APP_NAME} is a place to keep your own health records. This is a test version, and you can use it with your own data.`,
      "Some things are still being checked. A lawyer hasn't checked these texts yet, and no health professional has checked the app. Something may go wrong, so also keep important records somewhere else.",
      "It doesn't give medical advice, and it can't tell you what you have or how to treat it. It doesn't check that what you enter is right. For questions about your health, talk to a doctor. In an emergency, call your local emergency number.",
      "Other people who use the app can't see your health records, unless you choose to share some with people in your families. You can also show some to a doctor for a short time, with a link and a code.",
      "There is one exception: the parent or guardian of someone from 13 to 17 can open their emergency card. If you write a family alert, the people you send it to can read it.",
      "We don't sell your data. There are no ads and no trackers.",
      `${APP_NAME} is for adults for now, in the countries where we have opened it. In some of them, someone from 13 to 17 can also have an account, but only after a parent or legal guardian has confirmed it here. If that ends, their account is paused.`,
      "You can't yet delete your account or download all your data in the app. If you want us to delete it, write to support.",
    ],
  },
  health_data: {
    version: "2026-12-30",
    draft: true,
    // What is new is about widgets, the Apple Watch and Siri: what they show is only on the person's
    // own devices, and off until they turn it on.
    asksAgain: false,
    title: "Keeping your health data",
    body: [
      "We keep what you enter and upload: conditions, medications, allergies, vaccines, visits, check-ins and documents. We also keep the text that we read from your documents, and what you tell us in the health questions.",
      "The health questions are all optional. They ask for your sex at birth, which organs you have, your height and weight, and whether you smoke or used to, how much, for how long and when you stopped.",
      "They also ask whether you have had cancer, and which, and whether you have a gene change that raises the risk of cancer. That last answer is genetic data. If you don't want us to keep genetic data, leave that question out.",
      "They ask whether a parent, sibling or child had breast, ovarian or colorectal cancer, and how old they were. These answers are about other people, so please don't write their names. We don't tell them, we don't connect it with anyone's account, and nobody in your families can see it.",
      "If you say that you have none, that you don't know, or that you'd rather not say, we keep that too, with the date. If you skip a question, we keep no answer to it. We only keep which questions we have shown you, so that you can go on later.",
      "You can change an answer or take it back in the app. We then don't keep what it was before. Our log says that your health answers were changed, and when, but not which one or what it said.",
      "The phone app can bring in numbers from Apple Health on an iPhone, or from Health Connect on an Android phone. There are six kinds: steps, sleep, heart rate, blood oxygen, weight and blood pressure. We read a kind only after you turn it on and your phone lets us. We never write anything back.",
      "The first time, the last 30 days come in, and after that what is new when you open the app. We keep the steps and the hours of sleep of each day, and the lowest and highest heart rate and blood oxygen. Each weight and blood pressure goes to your measurements.",
      "We keep these numbers with your account, as we keep your records, and use them only to show them to you. The weights and blood pressures are then part of your measurements, so they are also in what you choose to share of those.",
      "You can turn off a kind in the phone app at any time, under Health apps and devices. We then stop reading it, and keep what came in before. There you can also delete everything that was brought in. This can't be undone. Our log still says that it was deleted, and when, but not what the numbers were.",
      "We use your records and your answers to show them to you, and to make a summary for your doctor when you ask for one. You choose what goes into it. Your check-ins and documents are never in it.",
      "You can also show a doctor what you choose, for a time that you choose, at most 7 days. They open it with a link and a code, without an account. We show your name with it, and your birth date. A summary of your check-ins can be in it too, but no documents.",
      "Whoever has the link and the code can see this and keep a copy, so give them only to your doctor. We can't check who opens it. You can end it at any time, but you can't take back what someone has already seen.",
      "The doctor can write notes for you, with a name that they type. We can't check who they are. Nothing they write goes into your records unless you add it. It then says that a clinician wrote it and that it isn't verified.",
      "We keep what you chose to show, when it was opened and what was written to you, also after it has ended.",
      "You can put the code of your emergency card in Google Wallet or Apple Wallet. Google or Apple then keeps a copy of that card, under its own rules. The card has our app's name, the words “Emergency information”, your code with its link, and your first name if you want that. Nothing about your health is on it.",
      "Anyone who has that code or its link can open your emergency card, which does say something about your health. If you switch the code off, the card in the wallet opens nothing. It stays there until you delete it on your phone.",
      "The phone app can show a little outside the app: in widgets, on an Apple Watch and through Siri, as far as your phone has them. All of it is off until you turn it on there.",
      "For doses it shows the times and how many, and never the name of a medication. For check-ins it shows when you saved one that day. For your emergency card it shows the allergies on it, or only how many. If you ask for it, your watch keeps the whole card.",
      "This is kept on your phone and your watch, not in your account. Anyone who can see them can read it. It goes when you turn it off or sign out. Your watch follows the next time the app opens there.",
      "What you mark on your watch or with Siri, and a check-in from your watch, waits on your phone or watch until it is saved, also if your session ends by itself. After 7 days it is no longer sent, and goes the next time the app opens.",
      "When something comes from your watch or Siri, we keep a random number and the time at which it came, for about 30 days, and when you took it back if you did. So it isn't saved twice. This says nothing about what it was.",
      "If the app hears nothing new, dose times go after a day, and allergies on a widget after 30 days. If you lose a phone or a watch, signing it out from another device doesn't empty it at once.",
      "On Android, a widget keeps its last picture if you stop the app in the phone's settings, or if the phone puts it to sleep, until you open the app again.",
      "Some of what we keep, you can't see in the app yet: the text from your documents.",
      "You can delete a condition, medication, allergy, vaccine, visit or check-in in the app. This can't be undone. Our log still says that a record was deleted, and when, but not what it said. You can't delete a document yet.",
      "If you change a record that came from somewhere else, we also keep what it said before, and show it to you.",
      "We also keep your name, email address, birth date, country, units and time zone, and your sex at birth and gender if you give them. We keep which texts you agreed to, and when.",
      "For signing in, we keep the devices you use, their internet addresses, and your second step if you turn it on. We keep a log of what was done with your data.",
      "We use this, your email address and your time zone to sign you in, to email you about your account and your families, such as when a new device signs in, and to show you what happened. Your name is printed on the summary for your doctor, and so is your birth date.",
      "You can set reminders. We keep each one with its times and what you wrote for it, until you delete it in the app. We also keep your time zone for them, which checkups we remind you of, and on which day.",
      "We email you a reminder only if you turned on email for it. If you do so for doses, checkups or visits, your dose times and the doses you marked, and the dates of your checkups and visits, decide when we send one.",
      "That email says only what it is time for, such as a dose, a checkup or a visit tomorrow. It never names the medication, the checkup or the visit, and it doesn't show what you wrote. But the company that sends our emails, and anyone who can read your email, can tell that you have one.",
      "When someone asks us to email a code, we keep the email address and their internet address for about a day, even if they don't get an account. This lets us count wrong codes.",
      "Your birth date and country tell us whether you can use the app, and your country which units are usual there.",
      "We use your sex at birth only to suggest which organs to tick in the health questions, and in the summary for your doctor if you leave it in. We don't use your gender for anything yet. We only keep it and show it to you.",
      `You can withdraw this agreement in the app at any time. ${WITHDRAWING}`,
      WITHDRAWING_ENDS_FAMILIES,
      "Before there were families, an invite could connect you with a relative. We keep who sent and accepted it, and what you both said about how you're related. The other person sees your name and can agree, as you can, to become a family of two. Until then, either of you can decline, or block the other.",
      "If one of you declines, blocks the other or withdraws, we delete what you said about each other, unless you share another family. We also delete it when you leave the last family that you share. We keep that the invite connected you.",
      "If only you said something about a person before there were families, or the two of you couldn't become a family, it stays as a private note, which you can delete. We keep which account it was about, but don't show that to anyone.",
      "We also keep the alerts you send.",
      "If you create a family or ask to join one, we first ask you separately about showing your name and age. We then keep the family's name, who is or was in it, its link, requests to join, offers to take over, and your notices about them. We keep all this after it ends, too.",
      "We email you when someone asks to join a family that you manage, and when you are let into one. The email doesn't say which family it is, or who it is about.",
      "If you say whether you're related by blood, we keep your answer and don't show it to the other person. But if you both say yes, an alert about something that can run in families says so, and the person who gets it can then tell what you answered.",
      "Other people can then learn your name. People in your families see your first and last name, and so does someone an invite connected you with, until one of you declines. So do people who get an alert that you send, as it always has your name.",
      "You can choose to show some kinds of your records to people in your families. Nobody sees any until you do. We keep what you chose, for whom, and which kind each of them looked at and when. You can take it back at any time, but not what someone has already seen.",
      "If you are from 13 to 17, the parent or guardian who confirmed you sees your name and age and can open your emergency card. They see nothing else that you save. But if you are in a family together, you can choose to share more with them.",
      "If you have a guardian here, you see their name, what they are to you, and when they last opened the card.",
      "We keep who confirmed whom, what they said they are to each other, when, and our messages about it, also after it ends.",
      "If a guardian ends it, or can't be one any more, we tell the teen in the app and by email. While their account is paused, people in their families still see their name and age, and the alerts that they sent.",
      "On the 18th birthday of a teen, their guardian's part ends by itself. If the two don't share a family yet, we ask both whether they want to be one here.",
      "Other companies store the data and send our emails for us. We don't sell your health data, and we don't use it for ads.",
      "HIPAA is the US law that makes hospitals and insurers protect health records. It generally doesn't cover records that you put into an app like this one.",
      "A court can order us to hand over your data.",
    ],
  },
  family_name_age: {
    version: "2026-12-28",
    draft: true,
    // As for the terms.
    asksAgain: false,
    title: "Your name and age in a family",
    body: [
      "If you create or join a family, its members see your name and your age in years. So do people who join later. Blocking is the exception, and it's explained below.",
      "If you ask to join, the person who manages the family sees your name and age before they decide. That is the person who created it, or a member who took over from them. If one of you has blocked the other, they see only your name.",
      "If you manage a family, anyone who has its link can see your first name, the family's name and the number of members, without signing in.",
      "Members don't see your health records unless you choose to share some with them. That's a separate choice, and joining a family shares none.",
      "Members don't see your birth date, email address, country or other families. There's one exception for other families: someone who blocked you, as explained below.",
      "If you change your name or birth date, the family sees your new name or age.",
      "You can say how you're related to each member. Only that person can see it. You can turn off alerts from someone, and we don't tell them.",
      "You can also say whether you're related by blood. We don't show the other person your answer. But if you both say yes, an alert about something that can run in families says so, and the person who gets it can then tell what you answered. That's also possible for someone who says yes only to find out.",
      "When you no longer share a family, we delete all of this: how you're related, your answer about blood, and whether you turned off alerts.",
      "You can block a person you are or were in a family with. We don't tell them. The two of you then don't see each other's name or age in a family, or that the other one has left, and can't send each other alerts.",
      "You can also block a person if we asked the two of you to become a family. A block stays until you undo it, even if you leave the family. We keep it with the name that you saw at the time.",
      "A block also ends what the two of you chose to share of your health records. Undoing it doesn't bring that back.",
      "Blocking can't hide everything:",
      ...BLOCK_LIMITS,
      "You can leave at any time. If you manage the family and others are in it, you first choose someone to take over, who has to accept, or you close it.",
      "For 30 days, the others see that you are no longer in the family, but not why. They see the name you had when you left, and not a later one. They see the same if you are removed.",
      "After that, nobody in the family sees your name there any more, and we delete the name that we had kept for that. We still keep that you were in it.",
      `You can withdraw this agreement in the app at any time. ${WITHDRAWING_NAME_AND_AGE}`,
    ],
  },
};

/** The versions before the ones above, oldest first. */
const EARLIER: Record<ConsentKind, Version[]> = {
  terms: [
    { version: "2026-12-26", asksAgain: true },
    { version: "2026-12-28", asksAgain: true },
  ],
  health_data: [
    { version: "2026-12-26", asksAgain: true },
    { version: "2026-12-27", asksAgain: true },
    { version: "2026-12-27-2", asksAgain: true },
    { version: "2026-12-27-3", asksAgain: true },
    { version: "2026-12-27-4", asksAgain: true },
    { version: "2026-12-28", asksAgain: false },
    // Doses, checkups and visits can now decide when we send an email: a new use of them.
    // This alone is why everyone is asked again. The rest of what was new would not ask:
    // Sharing in a family, as for the terms.
    // What is only about people from 13 to 17 and whoever confirms them.
    // Showing records to a doctor, and a card for a phone's wallet: the person makes each, on a
    // page that says who can then see what. The lawyer should look at both.
    // The numbers from a phone's health app. Each kind comes in only after the person turns
    // it on. Whether that is enough, or everyone has to agree again, is a question for the lawyer.
    { version: "2026-12-29", asksAgain: true },
  ],
  family_name_age: [
    { version: "2026-12-26", asksAgain: true },
    { version: "2026-12-27", asksAgain: true },
    { version: "2026-12-27-2", asksAgain: true },
    { version: "2026-12-27-3", asksAgain: true },
    { version: "2026-12-27-4", asksAgain: true },
  ],
};

/** All versions of each text, oldest first. The last one is in LEGAL. */
export const VERSIONS: Record<ConsentKind, Version[]> = {
  terms: [...EARLIER.terms, LEGAL.terms],
  health_data: [...EARLIER.health_data, LEGAL.health_data],
  family_name_age: [...EARLIER.family_name_age, LEGAL.family_name_age],
};

/** The versions that still count: an older one does, unless a later version asks again. */
export function countingVersions(
  versions: Record<ConsentKind, Version[]> = VERSIONS,
): Record<ConsentKind, string[]> {
  const counting = (history: Version[]) => {
    // Everything from the last version that asks again.
    const from = history.map(({ asksAgain }) => asksAgain).lastIndexOf(true);
    return history.slice(Math.max(from, 0)).map(({ version }) => version);
  };
  return {
    terms: counting(versions.terms),
    health_data: counting(versions.health_data),
    family_name_age: counting(versions.family_name_age),
  };
}

/** Which agreements still count. Leave out the ones that the person has withdrawn. */
export function currentConsents(
  accepted: { kind: ConsentKind; version: string }[],
  versions: Record<ConsentKind, Version[]> = VERSIONS,
): Record<ConsentKind, "current" | "missing"> {
  const counting = countingVersions(versions);
  const state = (kind: ConsentKind, enough: string[]) =>
    accepted.some((a) => a.kind === kind && enough.includes(a.version)) ? "current" : "missing";
  return {
    terms: state("terms", counting.terms),
    health_data: state("health_data", counting.health_data),
    family_name_age: state("family_name_age", counting.family_name_age),
  };
}

const drafts = () => Object.entries(LEGAL).filter(([, { draft }]) => draft);

/** While there are any, a live site has to say that it is a test version: see refuseDrafts. */
export const hasDrafts = (): boolean => drafts().length > 0;

/** Stops a server that would ask people to agree to a draft without saying that it is a test version. */
export function refuseDrafts({ testersOnly }: { testersOnly: boolean }): void {
  if (testersOnly || !hasDrafts()) return;
  const kinds = drafts()
    .map(([kind]) => kind)
    .join(", ");
  throw new Error(
    `Refusing to start: these legal texts are drafts: ${kinds}. ` +
      "For a test version, which says so on every page, set TESTERS_ONLY=1",
  );
}
