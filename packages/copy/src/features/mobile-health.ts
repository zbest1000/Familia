// Apple Health and Health Connect in the phone app. {app} is one of these two names. No text here
// says what a number means: not good, not bad, not high, not low for them, and no goal.

import { APP_NAME } from "../app-name.js";

export const mobileHealth = {
  "healthApps.title": "Health apps and devices",
  "healthApps.about": "Bring in steps, sleep and more from your phone or watch",
  "healthApps.apple_health": "Apple Health",
  "healthApps.google_health_connect": "Health Connect",
  "healthApps.intro": `${APP_NAME} can bring in numbers from {app}. Nothing comes in until you turn it on.`,

  "healthApps.how": "How it works",
  "healthApps.how.choose":
    "You choose each kind of number below. Your phone then asks if you allow it.",
  "healthApps.how.readOnly": `${APP_NAME} only reads. It never adds, changes or deletes anything in {app}.`,
  "healthApps.how.when":
    "New numbers come in when you open the app. Nothing is read while it's closed. The first time, the last 30 days come in.",
  "healthApps.how.private": `The numbers are saved in your ${APP_NAME} account. Nobody else can see them unless you share them yourself.`,
  "healthApps.how.deleted":
    "If you delete something in {app}, what came in before can stay here. You can remove a weight or a blood pressure in your measurements. To remove other numbers, delete them all in Numbers from your phone.",
  "healthApps.how.signIn":
    "Signing out turns off every kind on this phone. After you sign in again, turn on each kind that you want.",
  "healthApps.how.devices":
    "A watch, a ring, a scale or another app can be the source too. Open the app that belongs to it, and turn on sharing with {app} there.",
  "healthApps.how.noMeaning":
    "You see the numbers as your phone has them. We don't say what they mean. Your doctor can tell you that.",

  "healthApps.choose": "What do you want to bring in?",
  "healthApps.type.steps": "Steps",
  "healthApps.type.steps.about": "How many steps you took each day.",
  "healthApps.type.sleep": "Sleep",
  "healthApps.type.sleep.about":
    "How long you were asleep each day, from 6 in the evening to 6 in the evening.",
  "healthApps.type.heart_rate": "Heart rate",
  "healthApps.type.heart_rate.about": "The lowest and the highest heart rate of each day.",
  "healthApps.type.oxygen": "Blood oxygen",
  "healthApps.type.oxygen.about": "The lowest and the highest blood oxygen of each day.",
  "healthApps.type.weight": "Weight",
  "healthApps.type.weight.about": "Each weight. It goes to your measurements.",
  "healthApps.type.blood_pressure": "Blood pressure",
  "healthApps.type.blood_pressure.about": "Each blood pressure. It goes to your measurements.",

  "healthApps.on": "On",
  "healthApps.off": "Off",
  "healthApps.turnOn": "Turn on",
  "healthApps.turnOff": "Turn off",
  // What a screen reader says for the two buttons
  "healthApps.turnOn.said": "Turn on {type}",
  "healthApps.turnOff.said": "Turn off {type}",
  "healthApps.notAllowed": `Your phone doesn't let ${APP_NAME} read this. You can allow it in {app}.`,
  "healthApps.allowAgain": "Ask again",
  "healthApps.allowAgain.said": "Ask again for {type}",
  "healthApps.openApp": "Open {app}",
  "healthApps.notOpened": "We couldn't open {app}. Look for it in the settings of your phone.",
  // Apple doesn't tell an app if the person said no.
  "healthApps.appleSilent": `If a kind stays empty, open Apple Health and look at what ${APP_NAME} may read. Apple doesn't tell us if you said no.`,
  "healthApps.phoneStillAllows": `If you turn one off here, ${APP_NAME} stops reading it at once. Your phone still allows it until you change that in {app}.`,
  "healthApps.askFailed": "That didn't work. Try again.",
  "healthApps.notKept":
    "It's off now, but your phone couldn't keep that. Turn it on and off again, or it may be on the next time you open the app.",

  "healthApps.now": "Bring in new numbers now",
  "healthApps.busy": "Bringing in…",
  "healthApps.last": "Brought in last: {time}",
  "healthApps.failed":
    "We couldn't bring everything in. We try again when you open the app, or you can try now.",
  "healthApps.tooMany":
    "You have as many measurements as we can keep. Remove some to bring in more weights and blood pressures.",
  "healthApps.leftOut":
    "Some weights or blood pressures were left out, because we can't keep numbers like that.",
  "healthApps.stateFailed": "We couldn't read on this phone what is turned on.",

  "healthApps.missingAny":
    "This phone has no health app that we can read, so there's nothing to bring in. You can still add a weight or a blood pressure yourself.",
  "healthApps.missing":
    "This phone has no {app}, so there's nothing to bring in. You can still add a weight or a blood pressure yourself.",
  "healthApps.needsUpdate": "Your phone needs the newest {app} first.",
  "healthApps.getApp": "Get {app}",

  "healthApps.broughtIn": "Numbers from your phone",
  "healthApps.broughtIn.about": "The newest 31 days with numbers",
  "healthApps.broughtIn.intro":
    "As your phone has them. We don't say what they mean. Your doctor can tell you that.",
  "healthApps.broughtIn.none": "There are no numbers from your phone here.",
  "healthApps.broughtIn.loadFailed": "We couldn't load the numbers from your phone.",
  "healthApps.broughtIn.measurements": "Weights and blood pressures",
  "healthApps.broughtIn.measurements.about":
    "You can also change or remove them one by one, in your measurements.",
  "healthApps.value.steps": "{value} steps",
  "healthApps.value.asleep": "Asleep: {hours} h {minutes} min",
  "healthApps.value.heart_rate": "Heart rate: {low} to {high} beats a minute",
  "healthApps.value.oxygen": "Blood oxygen: {low} to {high} %",
  "healthApps.value.one.heart_rate": "Heart rate: {value} beats a minute",
  "healthApps.value.one.oxygen": "Blood oxygen: {value} %",

  "healthApps.delete": "Delete the numbers from your phone",
  "healthApps.delete.about":
    "This deletes every number that came from a phone, also from another phone of yours and also those you corrected. It turns everything off here too. What you typed yourself stays. Nothing changes in {app}.",
  "healthApps.delete.otherPhone":
    "If another phone of yours brings in numbers, turn it off there too. Otherwise they come back.",
  "healthApps.delete.sure": "Delete them for good",
  "healthApps.delete.keep": "Keep them",
  "healthApps.delete.busy": "Deleting…",
  "healthApps.delete.done": "All numbers from your phone are deleted, and everything is off.",
  "healthApps.delete.notKeptEither":
    "We couldn't delete the numbers, and your phone couldn't keep that everything is off. Try again.",
  "healthApps.delete.failed": "Everything is off, but we couldn't delete the numbers. Try again.",

  "activity.importedNumbersDeleted": "Everything brought in from a phone's health app was deleted.",
} as const;
