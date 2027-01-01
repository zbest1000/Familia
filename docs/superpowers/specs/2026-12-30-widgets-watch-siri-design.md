# Widgets, Apple Watch and Siri: design

Date: 2026-12-30. For `apps/mobile` (Expo SDK 57, React Native 0.86.3). It follows `2026-12-29-phone-design.md` ("the phone design"); where this text is silent, that one counts. All data in the examples is made up. `{app}` is `APP_NAME`.

Marks used here:

- **[tried]**: run on Linux for this spec, in a throwaway project.
- **[read]**: read in the source of a package, in our own code, or in the documentation of Apple or Google.
- **[open]**: not verified. It says who or what can answer it.
- **[check]**: depends on the phone or watch system, and must be seen on a real device before the words or the look are final.

Section 16 lists what changed after two reviews.

## 1. Intent

These surfaces do one small thing each, then get out of the way: say when the next dose is, mark it, start a check-in, open the emergency card. They are the parts of the app that other people see most, so they start silent and say more only when asked.

The phone design's one sign goes along: **the sun is where you are.** On a widget or watch it marks a dose time that is now, and nothing else. The sun in the sky of the check-in widget is the sky's own, as on Home.

### 1.1 What was decided with the owner

These are fixed:

- Widgets and the watch read a small summary that the phone app saves for them. They have no sign-in and no network of their own.
- The Swift files live in their own folder. An Expo config plugin adds them when the iPhone app is built. Nobody keeps an Xcode project by hand. The Android widgets are written in the app's own language, and a config plugin adds what Android needs.
- Nothing about health is on a widget or watch face until the person turns it on, with one switch for each widget. At first there is no medicine name, no condition and no doctor.
- Widgets: next dose, check-in, emergency card. Watch: the emergency card, mark a dose taken, a quick check-in. The card is on the watch only after the person asks for it, and goes when they sign out.
- Siri: log a dose, start a check-in, open my emergency card. Siri says "Dose logged", never the medicine.
- The look is that of the phone design: Mona Sans, ink, the sun only for now, no streaks, no praise, no red for a missed dose.

### 1.2 What this design adds

| Decision                                                                                                                                                                                                     | Why                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| With its switch off, a widget looks the same **whatever is in the records**. The next dose widget then doesn't even use the word "dose".                                                                     | "Next dose" without a time would already say that someone takes medicine.                                 |
| A medicine name never leaves the phone app, except on an emergency card that the person keeps on the watch. The only other exception is an allergy to a medicine, on the emergency widget, after its switch. | What is not in the summary can't be shown by mistake.                                                     |
| **No dose is marked from a widget.**                                                                                                                                                                         | Without a name one could mark the wrong one, or mark it in a pocket.                                      |
| The watch and Siri mark **a whole time**, never "one of two".                                                                                                                                                | This is the only way to mark without a name and not be wrong.                                             |
| **"Taken" and "Dose logged" only appear once it is saved.** Until then it is "waiting" or "kept", also on the widget.                                                                                        | Someone who believes a wrong record may take a dose twice, or not at all.                                 |
| **Siri always asks first, and says the time.** Logging doses with Siri has a switch of its own, off at first.                                                                                                | A timed automation or someone else's voice could log a dose that nobody took. A wrong time must be heard. |
| **The API remembers the ID of each late action**, also one that was undone.                                                                                                                                  | Only then can a second copy, a lost answer or an undo that overtakes its mark never mark a dose again.    |
| The watch shows no doses until their switch is on.                                                                                                                                                           | The watch app can come with the phone app by itself, so having it is no permission.                       |
| "Signed out" and "never opened" look the same.                                                                                                                                                               | The widget can't always tell them apart, and a bystander needn't know.                                    |
| After 24 hours without news, or in another time zone, dose times go away. An allergy stays for 30 days, with its date.                                                                                       | An old time can mislead. An old allergy can still help, but not on a phone that was lost.                 |
| Until 4:00 AM, open times of yesterday still count on the watch and with Siri.                                                                                                                               | Someone who marks the 11:00 PM dose at 12:10 AM means that one, and not this morning's.                   |
| Android widgets stay off the lock screen.                                                                                                                                                                    | Anyone can see a lock screen. Android's own way out is the category `not_keyguard`.                       |
| The app opens for everything that needs reading or choosing.                                                                                                                                                 | One widget, one press, one name.                                                                          |

## 2. Goals, non-goals, never

### 2.1 Goals

- The time of the next dose, a check-in and the emergency card are one press away.
- Someone who has set up nothing shows nothing.
- A mark made on the watch or with Siri is saved once, for the doses that were on the screen, and never undoes a later choice.
- The Android part can be finished without a Mac.

### 2.2 Non-goals

- An app for Android watches. The phone app says nothing about one.
- Large widgets, settings inside a widget, buttons inside a widget.
- "As needed" doses, symptoms and notes on the watch. They stay on the phone.
- Siri phrases on the watch. Its three rows are as quick.
- Refreshing in the background, HealthKit for the new parts, push messages.
- An AI chat on the device. It is a later item of the roadmap.

### 2.3 Never on these surfaces

1. The name of a medicine, a condition or a doctor on a widget or watch face. The only exception is an allergy to a medicine, as above.
2. A sensitive record, or that there is one, on a widget or watch face.
3. "Missed", "late", "overdue", or red for a dose.
4. Streaks, rings to close, scores, percentages, "Well done".
5. A reminder to do a check-in, or a word that none was done.
6. A sun without the word "Now", or for anything but now. The sky has its own.
7. A number of new things on the app's icon.
8. A countdown, "in 20 minutes", or a time that may no longer be true without saying so.
9. "Taken" or "Dose logged" before it is saved.
10. Marking a dose from a widget, or marking one of several without a name.
11. A list of allergies that is cut off.
12. A button to call on a widget. On the watch only inside the emergency card.
13. Any promise that helpers can open the card on a locked phone.
14. The words "sign in" next to someone's name or email.
15. Advertising the app: no tips, no news, no "Open {app} more often".

## 3. How the parts fit

1. The phone app's JavaScript is the only part that talks to the API. A refresh token works once (`lib/api.ts`), so a second process that renewed the session would sign the person out. **No token ever leaves the phone app.**
2. The phone app writes the **glance**, one small file that the widgets read.
3. For Siri it writes **the doses of the next days** without names, in its own folder, where the widgets can't read them, and only with the switch "Log doses with Siri". The watch gets its own state, only with what is turned on.
4. The watch and Siri write **actions** into an **outbox** on the iPhone. The phone app sends them and then deletes them. The API remembers their IDs, so that sending one again changes nothing.
5. Android widgets only show and open. They have no outbox.

```
API <-> phone app (JS, the only one with a session)
          |  |  |                          ^ sends, then deletes
          |  |  +-- doses.json -> Siri --+ |
          |  |                           v |
          |  |                          outbox/<id>.json      (the app's own folder)
          |  |                              ^ actions
          |  +-- the whole state ------> Apple Watch app -> watch face
          |                                                 (App Group on the watch)
          +-- glance.json -> widgets                        (App Group on the iPhone)
```

### 3.1 Libraries

| Need                                                     | Choice                                                   | Why                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Add Apple targets when the app is built                  | `@bacons/apple-targets` **5.0.0**, pinned exactly        | Asks for `expo >=52`. Its README asks for SDK 53+, Xcode 16 and CocoaPods 1.16.2. It makes widget, watch app and watch face targets from a folder. With `expo` 57.0.34 it made a project with all four targets, also with pnpm **[tried]**. It uses `chalk` and `@expo/plist` without naming them, so pnpm must keep hoisting inside `.pnpm`, as it does now |
| Android widgets                                          | `react-native-android-widget` **0.26.1**, pinned exactly | Written in TSX. Asks for `expo >=54`. Its config plugin ran, and its Java code compiled against React Native 0.86.3 **[tried]**. It takes a light and a dark version, and can keep a widget off the lock screen **[read]**. A whole app with it has not been built. It brings `androidx.work` 2.12.0, whose permissions we must look at (8.4)                |
| Bridge from JS to the App Group, WidgetKit and the watch | Our own local Expo module, `apps/mobile/modules/glance`  | See below, and 8.6 for all that it can do                                                                                                                                                                                                                                                                                                                    |

Rejected **[read]**:

| Library                                 | Why not                                                                                                                                                                                                                |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expo-widgets` 57.0.28                  | On SDK 57 its Android widget shows only its own name (`ExpoWidgetsGlanceWidget.kt` is a stub), and Android is off by default. On iPhone it runs the layout in JavaScriptCore. It makes no watch app. Swift was decided |
| `react-native-watch-connectivity` 3.0.1 | It hands messages to JS. We must write an action to disk natively, before JS runs, also while the phone is locked                                                                                                      |
| `ExtensionStorage` of apple-targets     | Uses `UserDefaults`. We want whole files with a protection class. Its native module is left out with `expo.autolinking.ios.exclude` in `package.json`                                                                  |
| `expo-background-task`                  | Not in the first version. While the phone is locked it couldn't read the tokens either (7.3)                                                                                                                           |

### 3.2 Oldest systems

- iPhone app: stays at iOS 16.4, as SDK 57 sets it.
- iPhone widgets: iOS **17.0**. Watch app and watch face: watchOS **10.0**. This avoids a second way to draw backgrounds. An iPhone on iOS 16 has the app and Siri, but no widgets.
- Android: 8 (API 26), as now.
- The app also runs on iPads (`supportsTablet`). They get the same widgets and Siri, and no watch part **[check]**.

## 4. What is saved for them

### 4.1 Shape

In `packages/domain/src/glance.ts`, as zod schemas (`strictObject`, so that an unknown field is a fault). Swift has the same types by hand. Both are tested with the same example files.

```ts
/** "2027-01-04T08:00": what the clock on the wall shows. No zone, as with DayDose.at. */
type Wall = string;

/** In every file with doses. */
type Head = {
  v: 1;
  /** Random, one for each sign-in. Not the user's ID. */
  turn: string;
  writtenAt: string; // UTC, from the last answer of the API
  /** 24 hours later, UTC. After it, no dose time or count is shown. */
  freshUntil: string;
  /** The zone of the phone then. In another one, no dose time or count is shown. */
  timeZone: string;
};

/**
 * What is still open from yesterday, and all of today, tomorrow and the day after. `open`: how
 * many are not marked. Skipped counts as marked.
 */
type Times = {
  /** Whether any medicine has dose times. */
  hasTimes: boolean;
  times: { at: Wall; all: number; open: number }[]; // at most 60
};

/** iPhone: glance.json in the App Group. Android: in expo-secure-store. */
type Glance = Head & {
  /** Only with the switch "Next dose". */
  nextDose?: Times;
  /** Only with the switch "Check-in". The last one, if it was today. */
  checkIn?: { savedAt: Wall | null };
  /** Only with the switch "Emergency card", and only if there is a card. */
  allergies?: {
    /** Null if one is sensitive or not simply "active": then only the count is shown. */
    names: string[] | null;
    count: number;
    /** "28 December 2026" and "28 Dec 2026": the phone app has made the words already. */
    updatedInWords: string;
    updatedShort: string;
    /** UTC, 30 days after the last answer of the API. After it, the private look. */
    until: string;
  };
};

/**
 * iPhone, App Group: waiting.json. The times with an action that isn't saved yet. Native code
 * writes it beside the action, and only if the glance has `nextDose`. A time and a random ID.
 */
type Waiting = { v: 1; turn: string; times: { at: Wall; actionId: string }[] };

/** Doses that can be marked. iPhone: doses.json, only with Siri's switch. Watch: with its own. */
type Doses = Head & {
  hasTimes: boolean;
  times: {
    at: Wall;
    all: number;
    /** The medicines with an open dose at this time. Random IDs. */
    open: string[];
    /** What the marked ones say. "mixed" if they differ, null if none is marked. */
    said: "taken" | "skipped" | "mixed" | null;
  }[]; // at most 60
};

/**
 * iPhone, the app's own folder: whose.json. `owner` is the same whenever the same person signs in
 * on this phone: a hash of their user ID with a random salt that never leaves the phone.
 */
type Whose = { v: 1; turn: string; owner: string };

/** What became of an action. "partly": some doses of it are saved and others are not. */
type Went = "saved" | "already" | "partly" | "refused" | "unknown";

/** All that the watch gets, except the card itself. A newer one replaces it as a whole. */
type ForWatch = {
  v: 1;
  /** Goes up with each one, also after a sign-out. The watch ignores one that is not newer. */
  n: number;
  /** Null: nobody is signed in. Delete doses, face and card. */
  turn: string | null;
  owner: string | null;
  /** After "Sign out": the actions on the watch go too. */
  dropActions: boolean;
  doses: Doses | null; // the switch "Doses in the watch app"
  face: (Head & Times) | null; // the switch "Next dose on the watch face"
  /** "none": there is no card at all. "remove": it is not wanted here. Both delete it. */
  card: { is: "keep"; updatedAt: string } | { is: "none" } | { is: "remove" };
  /** Each result stays until the watch no longer lists it as open, at most 8 days. */
  settled: { id: string; went: Went; canUndo: boolean }[];
};

/** Sent apart from the state, as a file. The watch keeps it only if its state says "keep". */
type CardFile = { v: 1; turn: string; card: WatchCard };

/** Words that the phone app has made already, so that Swift decides nothing about health. */
type WatchCard = {
  updatedAt: string;
  updatedInWords: string;
  name: string; // or "No name on this card"
  bornInWords: string | null;
  emergency: {
    number: string;
    countryInWords: string;
    isReviewed: boolean;
  } | null;
  parts: {
    title: string;
    /** What to say without any, as in CardView. */
    none: string | null;
    rows: { text: string; severe: string | null; note: string | null }[];
  }[];
  bloodType: string | null;
  contacts: { name: string; note: string | null; phone: string }[];
};

/** What the watch tells the phone, so that the app only says "gone" once it is. */
type FromWatch = {
  v: 1;
  /** The `n` of the state that it has. */
  n: number;
  hasDoses: boolean;
  hasFace: boolean;
  cardUpdatedAt: string | null;
  /** Whether the watch has a passcode. Null if the system doesn't say. */
  hasCode: boolean | null;
  /** The actions that it has no result for. */
  open: string[];
};
```

A glance with only "Next dose" turned on:

```json
{
  "v": 1,
  "turn": "5f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11",
  "writtenAt": "2027-01-04T06:30:00.000Z",
  "freshUntil": "2027-01-05T06:30:00.000Z",
  "timeZone": "Europe/Madrid",
  "nextDose": {
    "hasTimes": true,
    "times": [
      { "at": "2027-01-04T08:00", "all": 2, "open": 2 },
      { "at": "2027-01-04T20:00", "all": 1, "open": 1 },
      { "at": "2027-01-05T08:00", "all": 2, "open": 2 }
    ]
  }
}
```

If there are more than 60 times, whole days are left out from the end, and `freshUntil` ends where the last whole day ends.

### 4.2 What is never in it

These have no field, so a mistake can't show them:

- in any file: names of medicines and amounts (except inside a card kept on the watch, and an allergy), doctors, visits, results, and the answers of a check-in that is saved
- in the glance and on the watch face: conditions, the person's name, and the IDs of medicines
- anywhere: email address, user ID (only the hash of `Whose`), a token, the address of the API

The IDs in `Doses` mean nothing without the account. They are there because a press must mean the doses that were on the screen. If the phone looked them up later, a medicine added meanwhile for the same time would be marked too.

A test writes every file for every set of switches and looks for a token, an email address, a user ID and the address of the API in it (9.1).

### 4.3 Rules for reading

- A missing file, another `v`, broken JSON or an unknown field: the private look, which only opens the app. An old widget never guesses. A new shape gets a new `v`.
- `timeZone` is the name that iOS has (`TimeZone.current.identifier`), not that of JavaScript: some places have two names, such as Asia/Kolkata and Asia/Calcutta, and Swift compares them letter by letter.
- After `freshUntil`, or if the device is in another zone than `timeZone`, or if its clock is more than 5 minutes before `writtenAt`: dose times, counts and buttons to mark are gone. See "old" in each table.
- `writtenAt`, `freshUntil` and `until` count from the last **answer of the API**, not from the last time a file was written.
- The allergies on a widget stay for 30 days without an answer, always with their date, then the private look comes back. The card on the watch stays, with its date.
- Medicines taken as needed are in none of the files. The API saves those with its own clock, so a late one would be wrong.
- If someone marks a dose on the website, the phone's files learn of it when the app opens next. Until then a widget may say "2 to mark" for something that is marked. The page that opens says what is true.
- A time in `waiting.json` is neither open nor marked: it says "Waiting to be saved".

### 4.4 Which dose time is shown

One rule for widgets and watch face. Only doses with a time count.

1. **Now**: a time has come, something in it is unmarked, and it came less than 60 minutes ago. Just after midnight that can be one of yesterday. If there are two, the earlier one.
2. **Next**: otherwise the next time today that isn't fully marked.
3. **Tomorrow**: otherwise tomorrow's first time.
4. **Nothing**: no time today or tomorrow.

After 60 minutes the sun goes and the widget moves on. What is still unmarked **today** stays as a plain count, "1 still to mark". It is never called late, missed or overdue.

**Where one can mark** (watch app and Siri), times of yesterday that are still open stay in the list until 4:00 AM, as "Yesterday, 11:00 PM". After that they are only in the past doses on the phone.

### 4.5 Switches

All are off at first. They are kept on this phone, belong to one `turn`, and go at sign-out. So they are off again for whoever signs in next.

| Switch                                    | What it adds               |
| ----------------------------------------- | -------------------------- |
| Next dose                                 | `nextDose` in the glance   |
| Check-in                                  | `checkIn` in the glance    |
| Emergency card                            | `allergies` in the glance  |
| Next dose on the watch face               | `face` for the watch       |
| Doses in the watch app                    | `doses` for the watch      |
| Log doses with Siri                       | `doses.json` on the iPhone |
| (a button, no switch) Keep it on my watch | the card for the watch     |

The check-in on the watch, and Siri's "Start a check-in" and "Open my emergency card", show nothing that is saved, so they have no switch. Nothing with doses is written on an iPhone where all switches are off.

`card-copy.ts` says today that the copy of the card is the only thing about a person's health that the app keeps. With phase 4 that is no longer true, so its comment changes then. The privacy text (`packages/copy/src/legal.ts`) gets one paragraph on widgets, watch and Siri in the same phase: what each keeps, that it is off at first, and when it goes.

### 4.6 Where it is stored

| Place                                  | What                                             | Protection                                                                                                                   |
| -------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| iPhone, App Group folder               | `glance.json`, `waiting.json`                    | `completeUntilFirstUserAuthentication`: a widget must be drawn while the phone is locked                                     |
| iPhone, the app's own folder           | `doses.json`                                     | `complete`: only while unlocked                                                                                              |
| iPhone, the app's own folder           | `outbox/<id>.json`, `settled.json`, `whose.json` | `completeUntilFirstUserAuthentication`: the watch may send while the phone is locked                                         |
| iPhone, Keychain (`expo-secure-store`) | Switches, `turn`, the salt, the kept card        | `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, passed each time: the default would let them move to another phone. The tokens keep theirs |
| Watch app, its own folder              | The card, `doses`, answers not saved yet         | `complete`: not readable while the watch is locked. Without a passcode this protects nothing (5.5)                           |
| Watch app, its own folder              | Actions not yet settled                          | `completeUntilFirstUserAuthentication`                                                                                       |
| Watch, Keychain                        | `turn`                                           | only on this device                                                                                                          |
| Watch, App Group folder                | `face`                                           | `completeUntilFirstUserAuthentication`                                                                                       |
| Android, `expo-secure-store`           | The glance and the switches                      | Encrypted, not in backups (`allowBackup` is false). The app draws its widgets itself, so nothing else has to read them       |

- Files, not `UserDefaults`: each is written whole or not at all, and has a protection class.
- **Backups**: every one of these **folders** is kept out of them, on the iPhone and on the watch. The mark is on the folder, because a file that is written anew loses its own. The watch app also compares the `turn` of its files with the one in its Keychain, which no backup brings to another watch, and deletes what doesn't match, before it draws anything **[check]**.
- An App Group is not shared between iPhone and watch. The same ID gives each device its own folder, and `WatchConnectivity` carries the data between them.
- One value in `expo-secure-store` should stay below about 2 KB on Android, so the glance is split into parts as `card-copy.ts` does.
- On Android the library draws each widget as a picture in the app's private folder. Its content provider is open to other apps, but only with a random 256-bit file name **[read]**. The new picture replaces the old one, so a wipe must also draw the first look.

**Copies that the systems keep, and that we can't list or protect ourselves:**

| Copy                                                                                                          | What is in it                                                                  | What we do                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| The last watch state, on the **iPhone** and on the watch (`applicationContext`, `receivedApplicationContext`) | Times, counts and random IDs, only with a switch for the watch. Never the card | Wiping means **sending an empty state**, not only deleting our file                                                          |
| What is on its way to the watch (`transferUserInfo`, `transferFile`)                                          | Actions' results, or the card until it is delivered                            | Cancel what is outstanding at every wipe. Our own file for the card is deleted once it is delivered, or has failed           |
| Entries that WidgetKit has drawn ahead                                                                        | Up to a day of times, and the allergies                                        | Reload at every wipe. Both widget extensions name `NSFileProtectionCompleteUntilFirstUserAuthentication` as their protection |

How the systems protect these copies is **[open]**. That is why the card never goes into the state, and why sign-out is also tested with the watch app removed and the watch unpaired: sending can fail there, and then only what the table names can be left on the iPhone.

### 4.7 When it is written and wiped

`src/lib/glance/keep.ts` does both, one after the other, as `reminders/keep.ts` does. Just before each write it checks that the same `turn` is still signed in (`isOver` there), so an answer that comes late never brings something back.

**It is written** when the app opens or comes to the front, something was saved (`onSaved`), the outbox was sent, a switch changed, the phone's time zone changed, or the emergency card changed. After writing, it tells WidgetKit to reload, draws the Android widgets, and sends the watch its state with `updateApplicationContext`.

It asks the API only for what is needed: each kind only with one of its switches or its button. If the API can't be reached, what is there stays until `freshUntil`.

If the card can't be loaded while the doses are written, the state still says "keep" with the card's old date. So the watch loses nothing.

**It is wiped:**

| When                                                                      | What goes                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| They sign out                                                             | Glance, doses, outbox, switches, `turn`, `whose.json`, and everything on the watch, the card and its actions too. Registered with `atSignOut`, so a failed wipe is tried again at the next start |
| The session ends by itself (it ran out, or was ended from another device) | The same, but **actions that wait stay for up to 7 days**, on the phone and on the watch. Only the same person can send them, after signing in again. Nobody else sees that there are any        |
| The account can't be used                                                 | Glance, doses, and the watch's doses and watch face. The outbox waits. The watch keeps the card, as the phone does today                                                                         |
| The account is not known, for example without a connection                | Nothing changes                                                                                                                                                                                  |
| A switch is turned off                                                    | That part only, with `waiting.json` for "Next dose". The page shows the switch as off once the phone's file is written, and tries again if that fails                                            |
| "Remove it from my watch"                                                 | The card on the watch. The copy on the phone has its own button, and each stays until its own is pressed                                                                                         |
| The emergency card itself is deleted                                      | The card on the watch and `allergies`, as soon as the app learns of it                                                                                                                           |
| Someone else signs in                                                     | Everything with another `owner`, actions too                                                                                                                                                     |

`forgetAll` gets the reason, "signed out" or "ended", because today both go the same way.

**Limits that the page must tell:**

- **The watch gets a wipe only when its app runs.** A closed watch app is not reliably woken by the phone. We send each wipe twice, with `updateApplicationContext` and with `transferUserInfo`, and handle `WKWatchConnectivityRefreshBackgroundTask`. Even so, the words are "the next time {app} opens on the watch", never "at once". The watch app takes a waiting state in **before** it draws anything, so an old card never flashes up. The watch face is empty at `freshUntil` at the latest.
- **A phone or watch that is lost learns nothing** when it is signed out from another device, until the app runs there with a connection. Dose times are gone after 24 hours, allergies after 30 days. The card on the watch stays until it is erased with Apple's Find My. The page says so, and so does the list of devices on the website.
- **What goes, goes first**, and each part is tried also if another one fails: the card, the doses, answers not saved and the watch face, then the actions (their file is deleted, not emptied), then the `turn`. Only then is anything new written. A Keychain that can't be read counts as another sign-in. The state is written last, so a wipe that wasn't complete is done again.
- **Nothing that waits is kept longer than 7 days.** After that, the watch keeps of an action only what kind it was and what became of it, until that was read or 14 days are over: no answers, no medicine IDs, no dose time. If nobody is signed in there, it keeps nothing of it. What the system still has to bring to the phone (`outstandingUserInfoTransfers`) is cancelled as soon as its action is gone.
- **The watch is told in any case**, also if a file of the phone can't be deleted or iOS can't say if there is a watch (it has 5 seconds for that). The phone's own widgets are drawn anew before, and don't wait for it.
- **Someone can have several watches**, and iOS speaks only with the one that they use. Each has a random name in its folder on the iPhone (`watchDirectoryURL`). The page calls the card "gone" only once every watch that was sent the card has said so. If they change the watch while nobody is signed in, the empty state is sent again.
- So that the app can say it at the next sign-in, one mark stays on the phone after sign-out: "a watch may still have something", with the `owner`. It has no name, and goes once every watch that may have the card has answered.

## 5. The surfaces

### 5.1 Look

|               | Light                      | Dark                                 |
| ------------- | -------------------------- | ------------------------------------ |
| Widget ground | #FFFFFF                    | ink 900 #0F2A33                      |
| Main words    | ink 900, 15.0              | #FFFFFF, 15.0                        |
| Notes         | ink 600, 6.3               | ink 200 #DAE2E4, 11.4                |
| Sun           | #FFD98A with ink ring 2 pt | #FFD98A, 11.1 on ink, no ring needed |

The numbers are contrast ratios.

- **Dark**: the app has no dark mode yet. Widgets follow the phone's setting anyway, on both systems, because a white square on a dark home screen at night is harsh. It needs no new colour.
- **Tinted, clear and lock-screen looks of iPhone** take our colours away. Everything must still be clear from words and shapes: the sun becomes a ring with a filled centre, always beside the word "Now". The sky of the check-in widget becomes a plain ground.
- **Letters**: Mona Sans, sizes from the phone design. Figures are as wide as the font makes them, as in the app: those of equal width look like code in this font, with a stroke through the zero. In a widget the time is `display` (30 / 37, Medium). "AM" and "PM" stand behind it in `value` (16), so "10:30 PM" fits the narrowest small widget. On the lock screen and the watch face, Mona Sans if the system allows it there, otherwise the system's letters **[check]**.
- **Edges**: 16 inside. The corners are the system's. No hairline, no shadow, no logo in the corner.
- **Icons**: lines of 1.75 with round ends, from `Icon.tsx`.
- **Motion**: none of our own.
- **Press**: the whole widget is one target and opens one page. With a locked phone the system asks to unlock first. If they are signed out, the app shows signing in, then goes to that page.

### 5.2 iPhone widgets

Points are for a phone 390 wide: small 158 × 158, medium 338 × 158, lock screen rectangle about 160 × 72, circle about 72 × 72. Every layout must also hold on the smallest iPhone we support.

| Widget         | Small | Medium | Lock screen                             |
| -------------- | ----- | ------ | --------------------------------------- |
| Next dose      | yes   | yes    | circle, rectangle, line above the clock |
| Check-in       | yes   | no     | circle                                  |
| Emergency card | yes   | yes    | circle, rectangle                       |

There is no large size: nothing here deserves that much room.

#### Next dose

**In the list of widgets**: "Next dose", "Opens your day. You choose in the app if it shows the time." The picture there is the private look, because that is what they will get.

**Press**: opens Today's medications, in every state.

```
 private (switch off)     next                     now
+-------------------+    +-------------------+    +-------------------+
| Today             |    | Next dose         |    | (o) Now           |
|                   |    |                   |    |                   |
| Open to see       |    | 1:00 PM           |    | 1:00 PM           |
| your day.         |    | 2 doses           |    | 2 to mark         |
+-------------------+    +-------------------+    +-------------------+

 done for today           nothing due              old
+-------------------+    +-------------------+    +-------------------+
| Tomorrow          |    | Today             |    | Today             |
|                   |    |                   |    |                   |
| 8:00 AM           |    | No dose times     |    | Open {app} to     |
| Nothing left      |    | today.            |    | bring this up     |
| today             |    |                   |    | to date.          |
+-------------------+    +-------------------+    +-------------------+
```

`(o)` is the sun disc, 14 pt.

| State, small                            | First line, `label` | Lead                                          | Last line, `bodySmall`       |
| --------------------------------------- | ------------------- | --------------------------------------------- | ---------------------------- |
| Signed out, or never opened             | Today               | Open {app} to use this widget. (`body`)       |                              |
| Private                                 | Today               | Open to see your day. (`body`)                |                              |
| Switch on, no dose times in the records | Today               | No dose times yet. (`body`)                   |                              |
| Next                                    | Next dose           | 1:00 PM                                       | 2 doses, or: 1 still to mark |
| Now                                     | sun, Now            | 1:00 PM                                       | 2 to mark                    |
| Done for today                          | Tomorrow            | 8:00 AM                                       | Nothing left today           |
| Only tomorrow left, something unmarked  | Tomorrow            | 8:00 AM                                       | 1 still to mark              |
| Nothing today or tomorrow               | Today               | No dose times today. (`body`)                 |                              |
| Shown time is waiting                   | Today               | 1:00 PM                                       | Waiting to be saved          |
| Old                                     | Today               | Open {app} to bring this up to date. (`body`) |                              |

If another time waits than the one that is shown, the last line is "1 waiting to be saved".

"Done" has no tick, no green and no praise. It simply shows the next thing.

**Medium**, with the switch on, is Home's day line laid flat, with at most four times. A filled point means all marked, an empty one means something isn't. The sun stands **on** a time that is now, otherwise **between** the last and the next.

```
 between two times
+--------------------------------------------------+
| Today                              2 of 4 marked |
|                                                  |
|  *---------(o)---------o---------------o         |
| 8:00 AM    Now      1:00 PM         9:00 PM      |
| 2 marked            1 dose          1 dose       |
+--------------------------------------------------+
```

- A time that is now has "Now" above its point and its time below, so the sun never stands without its word.
- More than four times: the earliest past ones become "{count} earlier times" in the first place.
- A time that waits has an empty point and "Waiting" below it.
- Done for today: the line with all points filled, "4 of 4 marked". It ends at the first time of tomorrow, an empty point with "8:00 AM" and "Tomorrow" below it. Then there is no sun. The same if something is unmarked and only tomorrow is ahead.
- The other states use the words of the small one, over the full width.
- The line goes on to the right edge, and stands at the same height in every state.
- From the first accessibility text size on, medium uses the small layout.

**Lock screen:**

| State                       | Rectangle                                   | Circle               | Line above the clock |
| --------------------------- | ------------------------------------------- | -------------------- | -------------------- |
| Signed out, private, or old | {app} / Open to see your day.               | the app's sign       | {app}                |
| Next                        | Next dose / **1:00 PM** / 2 doses           | clock icon, 1:00     | Next dose 1:00 PM    |
| Now                         | sun, Now / **1:00 PM** / 2 to mark          | sun ring around 1:00 | Now: 1:00 PM         |
| Waiting                     | Today / **1:00 PM** / Waiting to be saved   | clock icon, 1:00     | {app}                |
| Done                        | Tomorrow / **8:00 AM** / Nothing left today | clock icon, 8:00     | Tomorrow 8:00 AM     |
| Nothing                     | Today / No dose times today.                | the app's sign       | {app}                |

The circle leaves out AM and PM for want of room. Its spoken name has them. "Old" looks exactly like private here: there is no room to explain.

#### Check-in

**In the list of widgets**: "Check-in", "Starts a check-in with one press."

**Press**: opens an empty check-in, in every state. A second one on the same day is fine, as in the app.

It carries the sky of Home, still, in its four hours. The words stand on the nearest hill in white, as the phone design measured it: 10.2 or more. In dark mode the sky stays.

```
 private, and not done yet     done, switch on
+-------------------+         +-------------------+
|    . sky .        |         |    . sky .        |
|  ~~~ hills ~~~    |         |  ~~~ hills ~~~    |
| How are you       |         | Saved today       |
| today?            |         | 8:10 AM           |
| ( Start )         |         | ( Start )         |
+-------------------+         +-------------------+
```

| State                                                  | Words                         |
| ------------------------------------------------------ | ----------------------------- |
| Signed out, never opened, private, not done today, old | How are you today? / Start    |
| Switch on and saved today                              | Saved today / 8:10 AM / Start |

- "How are you today?" is `h3`. "Start" is a white pill with ink words. It is drawn, not a second target.
- It never says that no check-in was done. Without one, it only asks. At midnight it asks again.
- **Lock screen circle**: the check-in icon in every state, also with the switch on.

#### Emergency card

**In the list of widgets**: "Emergency card", "Opens your emergency card."

**Press**: opens the emergency card. Without a card, that page says "You don't have a card yet." and offers to make one.

It has the look of the card itself: white with a 2 pt ink edge, so it is known at once. In dark mode it stays white. It has no sky and no red.

```
 small, always             medium, switch on
+===================+     +================================================+
| [card icon]       |     | Allergies                                      |
|                   |     | Penicillin, latex                              |
| Emergency         |     |                                                |
| card              |     | Entered by the patient, not verified.          |
| Open              |     | Updated 28 December 2026                       |
+===================+     +================================================+

 medium, private           lock screen rectangle, switch on
+===============================+    +--------------------------+
| [card icon]  Emergency card   |    | Allergies, not verified  |
|              Open             |    | Penicillin, latex        |
+===============================+    | 28 Dec 2026              |
                                     +--------------------------+
```

| State                                                                     | Small and circle                             | Medium and rectangle                                                                                                         |
| ------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Signed out, no card, or private                                           | Emergency card / Open. Circle: the card icon | Emergency card / Open                                                                                                        |
| Switch on, all allergies fit                                              | the same as private                          | as drawn                                                                                                                     |
| Switch on, they don't all fit, or one is sensitive or not simply "active" | the same                                     | {count} allergies. Open the card to read them. / 1 allergy. Open the card to read it. With the date                          |
| Switch on, none on the card                                               | the same                                     | Medium: None on this card. That does not mean there are none. Rectangle: as private, because the second sentence doesn't fit |
| Switch on, no answer of the API for 30 days                               | the same                                     | as private                                                                                                                   |

- **The switch shows only the allergies that are already on the card.** The name, medicines, conditions, blood type and people to call stay on the card itself. The name is left out because an allergy beside a name tells a bystander more, and the phone is already the person's own.
- **Allergies are never cut.** Either all of them fit, or only their number is shown. Half a list is more dangerous than none. Android can't measure text before it draws it, so there a careful limit of letters decides, smaller when the phone's text is larger.
- **A sensitive allergy is never named here.** Saying yes to it for the card was not a yes for the lock screen. Then no name is shown at all, only the number of all of them. It doesn't say why. `EmergencyView` doesn't know which record is sensitive, and must not: a stranger gets it. So the API tells only the owner (7.4).
- The date is always there, at any age, on every size that shows a name or a number.
- With very large letters, medium has the number and the short date alone, in smaller letters if it must be. The names are never smaller than the person wants them: then the number stands there. "None on this card" has no short form, so there it becomes the way to the card.
- The small one never shows details: it has no room for "not verified".
- **What it can't do, said plainly:** a stranger can't open the card from a locked phone, because the phone asks to be unlocked first. The app says so (5.5) and points to the phone's own medical card.

### 5.3 Android widgets

The same three widgets, with the same rules, in light and dark. Only on the home screen, so behind the phone's lock: the category is `home_screen|not_keyguard` **[check]** on each Android version, see 8.4.

| Widget         | Smallest, in dp        | Widest layout                                 |
| -------------- | ---------------------- | --------------------------------------------- |
| Next dose      | 2 × 2 cells, 110 × 110 | 4 × 2 cells, from 250 wide: the day line      |
| Check-in       | 2 × 1 cells, 110 × 40  | from 110 high: with the sky                   |
| Emergency card | 2 × 1 cells, 110 × 40  | 4 × 2 cells, from 250 wide: the medium layout |

```
 check-in, 2 x 1            emergency card, 2 x 1      next dose, on a Monday
+---------------------+    +=====================+    +-------------------+
| [icon] Check-in     |    | [icon] Emergency    |    | Next dose         |
+---------------------+    |        card         |    | 1:00 PM           |
                           +=====================+    | Monday, 2 doses   |
                                                      +-------------------+
```

- They can be resized. The layout changes at the widths above, never in between. A larger widget gets more air, not more facts.
- The corners are those of the phone. The ripple is the phone's, if it gives one. No colours from the wallpaper: ink and white stay.
- **A drawing can stay for longer than we want.** Android draws anew when we ask, and by itself about every half hour, but later if the phone saves power, and not at all after someone has stopped the app in the settings. So on Android **the day has its name wherever a time is shown**, never "Today" or "Tomorrow": "Monday, 2 doses", "Now" with "Monday, 2 to mark", "Tuesday" above 8:00 AM, "No dose times on Monday.", "Saved Monday, 8:10 AM". "Nothing left today" is left out. A drawing that stays too long then still says which day it is about.
- Below a later time of the same day, "Monday, 1 still to mark" would read as one at that time. So there it says "Monday, 1 earlier to mark" (question 15). If that has no room, the name of the day goes above the time in place of "Next dose", and "1 earlier to mark" stays below it for as long as it fits.
- **When "Start" goes**: the sky of the check-in is never lower than 24 dp or a fifth of the widget. If the words, "Start" and that sky don't fit with letters of at least 85% of the size, "Start" goes first. That happens with large letters, and with normal ones on a low widget, such as 179 x 110. All of the widget still opens a check-in, and its spoken name stays the same (question 16).
- The app also sets an inexact alarm for the next moment at which something changes: a dose time, an hour later, midnight, `freshUntil`, `until`. It needs no permission. "Now" usually goes within minutes, later if the phone saves power.
- When they sign out, all three go back to their first look at once, also when nobody opens the home screen **[check]**.

### 5.4 Apple Watch

#### Look

- Ground black, as the watch wants. Blocks ink 900, corners 16. White on ink 15.0. Notes in ink 200 are 16.0 on black.
- Ink on black is only 1.4, so an ink block that can be pressed gets an edge in #6F858D (5.4 on black).
- Main button: white pill, ink words, 44 high, over the full width. Second button: edge only.
- Mona Sans: title `h3` 17, words `body` 16, notes `bodySmall` 14, a time in `display` 30. They grow with the watch's setting.
- Words on black begin 12 from the edge, where the words of a row begin. The title stands beside the clock.
- Everything scrolls with the crown. Nothing is reached only by a sideways swipe.
- A light tap on the wrist only for what the person just did: once when it is saved, twice when it isn't. No tap ever asks for anything.

#### First page

```
+----------------------+
| {app}          10:09 |
| +------------------+ |
| | Doses            | |
| | 1:00 PM, 2 doses | |
| +------------------+ |
| | Check-in         | |
| +------------------+ |
| | Emergency card   | |
| +------------------+ |
+----------------------+
```

Three rows, always in this order and all in sight at normal text size.

| State                       | What it shows                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------- |
| Signed out, or never set up | No rows: "Open {app} on your iPhone and sign in there. This watch follows by itself." |
| Doses not turned on         | Second line of Doses: "Not on this watch"                                             |
| Next, now                   | Second line of Doses: "1:00 PM, 2 doses", or the sun and "Now, 2 to mark"             |
| Waiting                     | "1 waiting to be saved"                                                               |
| Done                        | "Nothing left to mark today."                                                         |
| Nothing due                 | "No dose times today."                                                                |
| Old                         | "Not up to date"                                                                      |
| Card not kept here          | Second line of Emergency card: "Not on this watch"                                    |

#### Doses

The time that is now stands on top with its buttons. The other times of today are rows below, earlier ones too, and until 4:00 AM those of yesterday that are still open, as "Yesterday, 11:00 PM". Pressing one opens the same block for that time. Under the list stands "As of 9:10 AM": the watch can be behind what was marked on the phone or the website.

```
 two doses                 after a press             not turned on
+----------------------+  +----------------------+  +----------------------+
| Doses                |  | Doses                |  | Doses                |
| (o) Now              |  | 1:00 PM              |  | Your doses are not   |
| 1:00 PM              |  | v Taken              |  | on this watch.       |
| 2 doses              |  | [ Undo ]             |  | To see them here,    |
| [ I took all 2 ]     |  | -------------------- |  | open {app} on your   |
| [ I skipped all 2 ]  |  | 9:00 PM       1 dose |  | iPhone: Me, then     |
| Only some? Use your  |  |                      |  | Widgets, watch and   |
| iPhone.              |  |                      |  | Siri.                |
| -------------------- |  |                      |  |                      |
| 9:00 PM       1 dose |  |                      |  |                      |
+----------------------+  +----------------------+  +----------------------+
```

- One press marks every open dose of that time, and only those that were on the screen. One dose: "I took it" and "I skipped it".
- If some of that time are marked already, the buttons count only the open ones.
- The button and the state never use the same word.
- "Undo" is there until 4:00 AM for what **this watch** marked itself. It is not there if the phone had marked it before: then the watch says "This was already marked." Anything else is changed on the phone. A second press within 0.7 seconds does nothing.

| What became of a press                                | Words                                                                      |
| ----------------------------------------------------- | -------------------------------------------------------------------------- |
| On its way                                            | Saving…                                                                    |
| Saved in the records                                  | Taken, or Skipped                                                          |
| The phone isn't near, is locked, or has no connection | Waiting for your iPhone. / It's kept on this watch until then.             |
| Refused, or the watch couldn't keep it                | We couldn't save this. Please try again.                                   |
| Only some of the doses could be saved                 | Some of these were saved. Look at 1:00 PM on your iPhone.                  |
| Not sent within 7 days, a check-in too                | This was not saved. Look on your iPhone.                                   |
| Sent, but no clear answer within 7 days               | We don't know if this was saved. Look on your iPhone before you try again. |
| It was marked elsewhere meanwhile                     | This was already marked. (and what is saved)                               |

| What became of an undo             | Words                                                                            |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| Waiting                            | Undo is waiting for your iPhone. / Until then, your records may still say Taken. |
| Done                               | the buttons to mark are back                                                     |
| Someone changed the mark meanwhile | This was changed meanwhile. Look on your iPhone.                                 |
| No clear answer within 7 days      | We don't know if this was undone. Look on your iPhone.                           |

The block of the last hour stays on top after a press, but the sun and "Now" go: there is nothing to do any more. Once an undo is done, the time and what can be marked are read aloud: "Now, 1:00 PM, 2 to mark".

A time that is waiting has no buttons to mark it again, only "Undo". A time whose undo is waiting has no buttons at all.

| State             | Words                                                                           |
| ----------------- | ------------------------------------------------------------------------------- |
| Done              | Nothing left to mark today. (marked times below)                                |
| Nothing due       | No dose times today.                                                            |
| No dose times yet | No dose times yet. You set them on your iPhone.                                 |
| Old               | We don't have today's doses yet. Open {app} on your iPhone. No list, no buttons |

#### Check-in

Three questions, one on each page, with the words of the phone: Pain (0 to 10), Mood and Energy (1 to 10).

```
+----------------------+      +----------------------+
| Pain           1 of 3|      | Check-in             |
| 0: No pain           |      | Pain 3 of 10         |
| 10: Worst pain       |      | Mood 7 of 10         |
|     imaginable       |      | Energy not answered  |
| [ 0 ] [ 1 ] [ 2 ]    |      | [ Save check-in ]    |
| [ 3 ] [ 4 ] [ 5 ]    |      | [ Change ]           |
| [ 6 ] [ 7 ] [ 8 ]    |      | Symptoms and a note  |
| [ 9 ] [10 ]          |      | are on your iPhone.  |
| [ Skip ]             |      |                      |
+----------------------+      +----------------------+
```

- Cells three in a line, at least 44 high, white edge, no colours. Nothing is chosen beforehand. The crown scrolls and never changes an answer.
- A press marks the cell and goes on. "Skip" leaves the question unanswered. The arrow back returns to the question with its answer still there.
- Nothing answered: "Save check-in" is off, and above it stands "Answer at least one question."
- Saved: "Your check-in is saved." and "Done". No sky, no praise. Correcting is on the phone.
- Waiting: "Waiting for your iPhone. It's kept on this watch until then."
- Failed: "We couldn't save it. Try again in a moment." The answers stay.
- It was saved before, and corrected or deleted since: "This check-in was saved before. Look on your iPhone." Nothing changes.
- Nobody knows: "We don't know if your check-in was saved. Look on your iPhone before you save it again."
- Leaving halfway keeps the answers on the watch until the end of the day, then drops them.
- Old data doesn't matter here: a check-in can always be started.

#### Emergency card

```
 not on this watch                kept
+----------------------+         +======================+
| Emergency card       |         | [phone] Call 000     |  the only red
| Your card is not on  |         | Ana Example          |
| this watch.          |         | Born 1 January 1980  |
| To keep it here, open|         | Allergies            |
| {app} on your iPhone:|         | Penicillin  [Severe] |
| Me, then Widgets,    |         | Medications ...      |
| watch and Siri.      |         | Conditions ...       |
| For an emergency     |         | Blood type      0+   |
| call, press and hold |         | People to call ...   |
| the side button.     |         | Entered by the       |
+----------------------+         | patient, not verified|
                                 | Last updated ...     |
                                 +======================+
```

- The order and words are those of the phone's `CardView`, with "Only what the person chose is here. Something may be missing." Nothing is shortened. White ground, ink words and ink edge: it is the one white page on the watch, so it is known at once.
- **The call button is first**: #B91C1C with white (6.5), at least 52 high. The number is that of the country on the card. The example's 000 is invented. "Not yet reviewed by a doctor." stands where the phone has it. If we don't know the number: "We don't know the emergency number there. Ask someone near you." and "For an emergency call, press and hold the side button." That the button really calls is **[check]**.
- Below the number: "This page tells nobody that you need help. Only a call does that."
- Each person has "Call {name}".
- Old: nothing goes away. Above the card stands "This is the copy on this watch. The card may have changed since it was updated."
- Signed in, but no card made: "You don't have a card yet. Make it on your iPhone."
- **It is kept only after they ask for it on the phone.** The watch has no button for that, because the phone is where they can read the card and what keeping it means.

#### With the wrist down, and locked

The watch keeps an open app dimly in sight, and a picture of it in the list of open apps. Then **Doses**, **Check-in** and the first page show only their title: times, counts and answers go. **Emergency card** shows only "Emergency card. Raise the wrist or tap to read it."

A watch that is off the wrist and locked may still show its face. Our complication then has the private look. The app's files can't be read, so an app that is still in sight shows only its title **[check]**. Whenever the app is not in front, the doses, the card and the answers also leave its memory. If something of the phone is still on its way when the app opens, Doses and Emergency card say "Not up to date" until it was taken. All of this needs a passcode on the watch. Without one it never locks (5.5).

#### On the watch face

One complication, "Next dose", with **its own switch**, apart from the phone's widgets: a wrist is seen by other people than a phone.

| State                                 | Circle and corner      | Rectangle                                   | One line          |
| ------------------------------------- | ---------------------- | ------------------------------------------- | ----------------- |
| Signed out, private, old, nothing due | the app's sign         | {app} / Open to see your day.               | {app}             |
| Next                                  | 1:00, clock icon\*     | Next dose / **1:00 PM** / 2 doses           | Next dose 1:00 PM |
| Now                                   | 1:00 in the sun ring\* | sun, Now / **1:00 PM** / 2 to mark          | Now: 1:00 PM      |
| Done                                  | 8:00, clock icon\*     | Tomorrow / **8:00 AM** / Nothing left today | Tomorrow 8:00 AM  |

- \* In the corner there is no icon and no ring: only text can follow the bend there. The time stands alone, in the colour of the sun if it is now, and "Next dose", "Now" or "Tomorrow" bends around it.
- Press: opens Doses. With the private look it opens the first page.
- Where the face has one colour, the ring and "Now" say it.
- It reads `redactionReasons` and draws the private look itself, so the watch's own setting for hiding sensitive complications works without a grey blur **[check]**.
- The face is as new as the last time the watch app ran. If a real watch shows that it is often empty or behind, the watch face is left out (phase 11). **Open:** nobody has seen it on a real watch yet. The face is built, and its switch is there, off at first. Before the first release, a real watch must show that a closed watch app gets new states often enough. Otherwise the switch and the target go.

### 5.5 The page in the phone app

**Where**: Me, group "Your health", after Reminders. On an iPhone the row and page are called "Widgets, watch and Siri", on Android "Widgets". It is built from `Screen`, `Row`, `Switch` and `Fold`.

```
 Widgets, watch and Siri
 Small parts of {app} outside the app. They show nothing
 about your health until you turn it on.

 On your home and lock screen
 +--------------------------------------------------+
 | Next dose                                  ( o ) |
 | Shows the time and how many. Never the name.     |
 |--------------------------------------------------|
 | Check-in                                   ( o ) |
 | Shows if you saved one today.                    |
 |--------------------------------------------------|
 | Emergency card                             ( o ) |
 | Shows the allergies on your card.                |
 +--------------------------------------------------+
 Anyone who sees your phone can read what you turn on,
 also while it is locked.
 > How to add a widget

 On your Apple Watch
 +--------------------------------------------------+
 | Next dose on the watch face                ( o ) |
 | Shows the time and how many. Never the name.     |
 |--------------------------------------------------|
 | Doses in the watch app                     ( o ) |
 | Shows the times and how many, and lets you mark  |
 | them. Never the name.                            |
 +--------------------------------------------------+
 What you turn off goes the next time {app} opens on
 your watch.

 Emergency card
 Your card is not on your watch.
 Without a passcode on your watch, anyone who holds it
 can read your card. With one, anyone who can unlock it.
 When you sign out, the card goes the next time {app}
 opens on the watch.
 ( Keep it on my watch )

 Siri
 +--------------------------------------------------+
 | Log doses with Siri                        ( o ) |
 | Siri says the time of a dose aloud, and asks     |
 | before it logs anything. Never the name.         |
 +--------------------------------------------------+
 "Log a dose in {app}"
 "Start a check-in in {app}"
 "Open my emergency card in {app}"

 If you lose your phone or watch
 Signing it out from another device doesn't empty its
 widgets or your watch at once. Use Find My to erase it.

 In an emergency
 Nobody can open the card on a locked phone. Fill in the
 medical card of your phone too: it opens without a code.
```

- Each switch changes the widget at once, in all its sizes, also on the lock screen. The sentence about who can read it is always in sight, never only after turning it on. No sheet: turning a switch back is easy.
- Under the switch Check-in, on an iPhone: "Shows if you saved one today. It can also be seen beside your home screen while the phone is locked." See section 6.
- **The two watch switches** say what is still true of the watch, in the same way as the card. Turned on: "Goes to your watch when it is near." Turned off: "Still on your watch. It goes the next time {app} opens there." Nothing more once the watch has answered.
- On Android the title above the switches is "On your home screen", the sentence is "Anyone who sees your home screen can read what you turn on.", "If you lose your phone" has no watch in it, and the last part says "Fill in the emergency information of your phone too." **[check]** what each phone calls it.
- Emergency switch without a card: off and not pressable. Above it: "Make your emergency card first." with a way there.
- iPhone on iOS 16: in place of the widget switches, "Widgets need iOS 17 or newer."
- No watch paired: the watch part isn't there. Watch without the app: "Install {app} from the Watch app on your iPhone."
- **A watch without a passcode**, if the system tells us so: the button is off, and "Your watch has no passcode, so we don't put your card on it. Set one on your watch first." If the passcode goes away later, the card stays, because the person counts on it, and the page says: "Your watch has no passcode now. Anyone who holds it can read your card." If the system doesn't tell us, only the sentence above the button **[check]**.
- Card kept: "Your card is on your watch. Updated 28 December 2026." and "Remove it from my watch" as `quiet`. On its way: "Your card goes to your watch when it is near." Failed: "We couldn't put the card on your watch. Try again."
- Removing: "The card is gone from your watch.", only once the watch has said so. Until then: "The card goes the next time {app} opens on your watch."
- **How to add a widget**, iPhone: "Press and hold an empty place on your home screen. Press Edit, then Add Widget. Look for {app}." Android: "Press and hold an empty place on your home screen. Press Widgets. Look for {app}." **[check]** with the system versions we support.

**Finding the switch.** The first time someone presses a next dose widget with the private look, Today's medications has one card on top: "Your widget can show the time of your next dose. Others may see it." with "Choose what it shows" and "Not now". It never comes back.

**After signing out.** All widgets on the phone go back to their first look at once, and the watch the next time its app runs. If the watch hasn't answered since, signing in says one of these:

- the same person: "Your emergency card may still be on your watch. To remove it, open {app} on the watch while it is near this iPhone."
- anyone else, or if we can't tell: "Something from an earlier sign-in may still be on the watch. Open {app} on the watch while it is near this iPhone." It doesn't say that it is a card, or whose.

**On Today's medications**, above the times, only when there is something to say:

| Situation                                  | Words                                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Actions are waiting                        | {count} from your watch or Siri waiting to be saved.                                           |
| One was refused, or not sent within 7 days | A dose from your watch or Siri wasn't saved. Look at the times below.                          |
| Only a part was saved                      | Some doses of 1:00 PM from your watch or Siri were saved, others not. Look at them below.      |
| One was marked elsewhere                   | A dose from your watch or Siri was already marked. Nothing was changed.                        |
| Sent, but no clear answer within 7 days    | We don't know if a dose from your watch or Siri was saved. Look at its day in your past doses. |

A dose that is waiting also says "Waiting to be saved" at its own time, so that nobody takes it for an open one. On an iPhone that is asleep in a pocket this is the usual case.

A check-in that was refused or not sent says the same on the check-in page: "A check-in from your watch wasn't saved." Each stays until it is closed.

### 5.6 Siri

Three shortcuts, also in the Shortcuts app and in search. The two that open the app need no setting up. "Log a dose" needs its switch. How Siri says and hears the app's name must be tried aloud, because the name is still open.

**Rule for all**: Siri says as little as possible aloud, and never a name of a medicine. "Shown" means the small card below Siri, in ink on white.

We don't donate anything to the system, so it has no reason to suggest "Log a dose" by itself. What the search and the lock screen of an iPhone show anyway is **[check]**. The name of the shortcut is the same for everyone who has the app, and says nothing about them.

#### Log a dose

Phrases: "Log a dose in {app}", "Log my dose in {app}", "I took my dose in {app}".

It needs an iPhone that is unlocked itself (`authenticationPolicy = .requiresLocalDeviceAuthentication`). The default would let anyone change the record by voice, and with `.requiresAuthentication` an unlocked watch would be enough for a locked iPhone. The system asks for that in its own words. If a file is there and can't be read all the same, Siri never says that the switch is off.

**It always asks, and says the time.** The shortcut can also run from a timed automation, the Action button, a tap on the back of the phone or a widget of the Shortcuts app, and anyone can speak to an unlocked phone. Without an answer, nothing is logged. How each of these, and AirPods, HomePod and CarPlay, behave with a question is **[check]**. Where a question can't be asked, the shortcut must end without logging.

Which times it offers:

- times of today that have come and aren't fully marked
- until 4:00 AM, the same of yesterday
- the next time of today, if it is not more than 2 hours away

So at 8:55 PM, with 8:00 AM unmarked and a dose at 9:00 PM, it asks "Which time?" and never picks 8:00 AM by itself.

| Situation                                                 | Siri says                                                                    | Shown                                                                           |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| The switch is off                                         | Turn this on in {app} first.                                                 | Me, then Widgets, watch and Siri                                                |
| One time, one dose                                        | Did you take your 1:00 PM dose?                                              | 1:00 PM / 1 dose / Yes, No                                                      |
| One time, several doses                                   | Did you take all 2 doses of 1:00 PM?                                         | 1:00 PM / 2 doses / Yes, No                                                     |
| One time, of yesterday                                    | Did you take yesterday's 11:00 PM dose?                                      | Yesterday, 11:00 PM / 1 dose / Yes, No                                          |
| then Yes                                                  | Dose logged. / Doses logged.                                                 | tick, Dose logged / 1:00 PM / Open today's medications                          |
| then No                                                   | Nothing is logged.                                                           | You can mark them one by one in {app}.                                          |
| Several times                                             | Which time? 8:00 AM, or 9:00 PM?                                             | 8:00 AM, 9:00 PM, as a choice. For several doses the question for "all" follows |
| Nothing open that is near                                 | There's nothing to log now.                                                  | You can mark a later dose in {app}.                                             |
| All marked                                                | Nothing left to log today.                                                   | Nothing left to mark today.                                                     |
| No dose times today                                       | There's nothing to log today.                                                | No dose times today.                                                            |
| That time already waits                                   | That one is waiting to be saved.                                             | 1:00 PM / Waiting to be saved                                                   |
| It was marked elsewhere meanwhile                         | This was already marked.                                                     | Open today's medications                                                        |
| Only a part could be saved                                | Some of these were logged. Look in {app}.                                    | 1:00 PM / Open today's medications                                              |
| Old, another time zone, or a file that can't be read      | I don't have today's doses yet. Open {app} first.                            | Open {app}                                                                      |
| Signed out                                                | Open {app} and sign in first.                                                | Open {app}                                                                      |
| Kept, but not saved yet, for example without a connection | It's not logged yet. It's kept on this iPhone and saved as soon as possible. | 1:00 PM / Waiting to be saved / Open today's medications                        |
| Sent, but no answer                                       | I don't know if that was logged. Look in {app} before you try again.         | Open today's medications                                                        |
| Refused, or it couldn't be kept                           | That wasn't logged. Please try again.                                        | We couldn't save this. Please try again.                                        |

- **"Dose logged" is only said once the API has saved it.** Siri waits up to 8 seconds for that **[check]**, then says that it is kept or unknown. In both cases the action stays in the outbox and is sent again.
- The time is said in the question, not in the answer. Undo is on the page that opens.
- While Siri asks, the system shows the question and its choices in its own look. Our small card comes with the answer **[open: what the system shows with the question was not seen yet, neither on a Simulator nor on an iPhone]**.
- It can't log a skipped dose or an "as needed" one. The app does that.
- **Yes and No are a choice of two values** (`requestDisambiguation`), not the system's confirmation: a "no" to that ends the shortcut with an error, and "Nothing is logged." might not be said **[check]**.
- "Open today's medications" is a button from iOS 17 on (`Button(intent:)`). On iOS 16.4 the card has only the words.

#### Start a check-in

Phrases: "Start a check-in in {app}", "Check in with {app}".

Siri says "Opening your check-in." The app shows an empty check-in. If they are signed out, it shows signing in first, then the check-in. Siri never asks the questions aloud and never repeats an answer.

#### Open my emergency card

Phrases: "Open my emergency card in {app}", "Show my emergency card in {app}".

Siri says "Opening your emergency card.", in every case, because it can't know what is there, and no file tells it. The app shows which it is:

| Situation                | Shown in the app                                  |
| ------------------------ | ------------------------------------------------- |
| There is a card          | the card                                          |
| No card yet              | You don't have a card yet. / Make your card       |
| No connection, copy kept | the kept copy, with its time                      |
| No connection, no copy   | We couldn't load your emergency card. / Try again |
| Signed out               | signing in, then the card                         |

Siri never reads the card aloud, and never calls anyone from here. Both of these shortcuts always open the app (`openAppWhenRun`), on every iOS version.

Phrases and titles contain no health data: Apple may use them for training **[read]**.

### 5.7 Opening the app

Widgets and shortcuts open `familia://check-in`, `familia://card` and `familia://doses`. The app takes only these three, without any values, because any app can open such an address. They open a page and never save anything. `familia://card` also works without a connection if a copy is kept. The app has the scheme but doesn't handle addresses yet, so `src/navigation/open-from.ts` is new. Its rules, each with a test, for a start and for an app that runs already:

- **Each press opens once.** Android can give the same address again when it makes the app's window anew **[check]**. So an address that opened a page is used up.
- **Signed out**: it waits for the sign-in, at most 10 minutes, then it is forgotten.
  It waits only in memory: if Android ends the app meanwhile, it is lost, and they press again.
- **Another person**: a press belongs to who was signed in then, or to the first who signs in after it. It never opens a page for anybody else, also if it had to wait because the account could not be used.
- **Over the kept card** (`KeptCardOver`), which covers everything else: `familia://card` leaves it open. The other two close it first.
- **A page with something that isn't saved** stays below the new one, with its draft, as with a notification today.

### 5.8 Accessibility

**Spoken names.** Each widget is one element, with one name. Decoration, the sky and points are hidden.

| Where                          | Spoken                                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Next dose, private             | {app}. Open to see your day.                                                                                                                     |
| Next                           | Next dose at 1:00 PM, 2 doses.                                                                                                                   |
| Now                            | Now: 1:00 PM, 2 to mark.                                                                                                                         |
| Next, with an earlier one open | Next dose at 9:00 PM, 1 dose. 1 still to mark today.                                                                                             |
| Done                           | Nothing left to mark today. Next dose tomorrow at 8:00 AM.                                                                                       |
| Medium, the day line           | Today, 2 of 4 marked. 8:00 AM, 2 marked. Now. 1:00 PM, 1 dose. 9:00 PM, 1 dose.                                                                  |
| Waiting                        | 1:00 PM, waiting to be saved.                                                                                                                    |
| Old                            | {app}. Open the app to bring this up to date.                                                                                                    |
| Check-in                       | Start a check-in. With "saved": Check-in saved today at 8:10 AM. Start another one.                                                              |
| Emergency card                 | Open emergency card. With details: Emergency card. Allergies: penicillin, latex. Entered by the patient, not verified. Updated 28 December 2026. |
| Watch, buttons                 | I took all 2, 1:00 PM                                                                                                                            |
| Watch, a cell                  | Pain, 3 of 10. The first and last also say what they mean                                                                                        |

**Large text**

- The steps are in `DoseWords.layouts`, and a view takes the first that fits. What goes first when there is no room: the last line, then all gets smaller (0.8, 0.6, 0.45 of the wanted size), and the label goes only after that. **The time never goes, is never cut and never gets dots.** If "10:30 PM" doesn't fit, "PM" goes below it. The spoken name always has everything.
- **Two words never go**, also on the watch face: that a time is waiting, or a person could take it again, and the day of a time that isn't one of today. "Waiting to be saved" gets smaller first. Then "Waiting" takes the place of "Today".
- The small emergency card keeps its icon and gets smaller with it, down to 0.42. Only then does the icon go.
- "Now" and the sun go or stay together.
- Watch: at the largest size the cells are two in a line, buttons wrap to two lines, and values stand below their names.
- Android draws text in `sp`, so it grows with the phone's setting **[read]**. The danger is that it no longer fits the picture. So the layout is chosen by `fontScale`, which the drawing is told: from 1.3 on the next smaller layout, and fewer letters for allergies.

**Contrast and shape**

- Text at least 4.5, signs and edges at least 3. The lowest pair used for text is 6.3.
- Check every state in grey, in the tinted and clear looks of iPhone, and with "bold text" and "increase contrast".
- Targets: the whole widget, and 44 on the watch, at least 4 apart.
- What becomes of a press on the watch is read aloud once, and felt.

## 6. Privacy: what a bystander can learn

"Look" means only seeing it, without the code. Seeing the name {app} is possible in every row. **Locked iPhone** counts also the places where an iPhone may show home-screen widgets while it is locked: beside the home screen's search page, and on a charging phone on its side. The first is a setting of the phone.

| State                        | Locked iPhone, look                                                                              | Unlocked phone or home screen, look             | Wrist, look                                                                        | Watch off the wrist, with a passcode       |
| ---------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------ |
| Not set up, signed out       | the app is there                                                                                 | the same                                        | the app is there                                                                   | the same                                   |
| All switches off             | that there is a check-in or an emergency card button, if they put it there. Nothing about doses  | the same                                        | the app is there                                                                   | the same                                   |
| Next dose on                 | that they take something, when, and how many. On the medium one all of today's times. Never what | the same                                        | the time and how many, only with the watch's own switch                            | the app is there                           |
| Next dose on, now            | that something isn't marked yet                                                                  | the same                                        | the same                                                                           | the app is there                           |
| Next dose on, waiting        | that they marked something, and when it was due                                                  | the same                                        | the same                                                                           | the app is there                           |
| Next dose on, done           | that nothing is left today, and tomorrow's time                                                  | the same                                        | the same                                                                           | the app is there                           |
| Next dose on, old            | that the app wasn't opened for a day, on the home sizes                                          | the same                                        | nothing                                                                            | nothing                                    |
| Check-in on                  | on the home size, that a check-in was saved, and when. Never an answer. The circle never changes | the same                                        | not there                                                                          | not there                                  |
| Emergency card on            | the allergies on the card, or only how many                                                      | the same                                        | not there                                                                          | not there                                  |
| Watch app open, doses off    |                                                                                                  |                                                 | that they are off                                                                  | only the title                             |
| Watch app open, doses on     |                                                                                                  |                                                 | times and counts, and what was marked                                              | only the title                             |
| Watch app open, wrist down   |                                                                                                  |                                                 | only the title                                                                     | only the title                             |
| Card not kept on the watch   |                                                                                                  |                                                 | that it isn't there                                                                | nothing                                    |
| Card kept on the watch       |                                                                                                  |                                                 | nothing until it is opened. On an unlocked watch, whoever opens it reads all of it | nothing. **Without a passcode, all of it** |
| Siri, log a dose, switch off | nothing: it asks to unlock                                                                       | that the shortcut is off                        |                                                                                    |                                            |
| Siri, log a dose, switch on  | nothing: it asks to unlock                                                                       | hears the times of open doses and "Dose logged" |                                                                                    |                                            |

| Lost or stolen           | What someone can find                                                                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Phone, locked            | What the table says for a locked phone. Dose times for 24 hours, allergies for 30 days, also after it was signed out from another device                                                                                                                                 |
| Phone, unlocked          | The app itself only with its PIN, or a face or finger that opens it ([the lock](2027-01-01-app-lock-design.md)), and the kept emergency card without. Also files with times, counts, random IDs, check-in answers that weren't sent, and allergies if they are turned on |
| Watch with a passcode    | The face, as in the table, for 24 hours                                                                                                                                                                                                                                  |
| Watch without a passcode | The doses if turned on, for 24 hours, and the whole card if it was kept there, until the watch is erased                                                                                                                                                                 |

- Android widgets are not on a locked phone, so the first column doesn't apply there.
- We ask the system to keep our widgets out of the car and off the Mac where it lets us (`disfavoredLocations`; the car needs a newer iOS than 17) **[check]**. Where it doesn't, the switch covers it: off means nothing there either.
- iPhone has its own setting for lock-screen widgets under "Allow Access When Locked". When people turn that off, ours must show the private look, not a grey blur. `privacySensitive()` alone gives that blur, so each widget reads `redactionReasons` and draws the private look itself. Developers report that this doesn't always work as they expect, so it is tested on a real phone **[check]**. If it works, the home sizes also use it to go private while the phone is locked.
- After a restart, until the first unlock, our file can't be read and every widget should show the private look. The system may still show what it drew before **[check]**.
- Outside the emergency card kept on the watch, and allergies that are turned on, no file has the name of a medicine or a condition. None has a way into the account.

## 7. How an action reaches the server

### 7.1 An action

```ts
type Action = {
  v: 1;
  id: string; // random UUID, made at the press
  /** Of the person for whom it was made: see Whose. */
  owner: string;
  from: "watch" | "siri";
  /** Counts up on the device that made it. The order goes by this, not by a clock. */
  n: number;
  tappedAt: string; // UTC
  /** Where the device was then. It is sent with the action, not the phone's zone of later. */
  timeZone: string;
} & (
  | {
      is: "mark";
      at: Wall;
      medicationIds: string[];
      state: "taken" | "skipped";
    }
  | { is: "undo"; of: string } // the ID of a mark from the same watch
  | { is: "checkIn"; pain?: number; mental?: number; energy?: number }
);
```

One file for each action, with the ID as its name, so two writers never touch the same file.

### 7.2 The way

1. **Watch**: saves the action first, then shows it as waiting. It sends it with `transferUserInfo`, which is queued and delivered later. If the phone is in reach, it also sends **all** actions that the phone hasn't confirmed, in the order of `n`, with `sendMessage`, which wakes the iPhone app in the background **[read]**. So a later action never arrives without the earlier ones. **Siri**: the intent runs in the main app and hands the action to the same Swift code.
2. **iPhone, native**: the module takes what the watch sends from the moment the app launches (`ExpoAppDelegateSubscriber`). It looks at `whose.json`: another `owner`, or nobody, and it writes nothing and doesn't confirm. It looks at `settled.json`: an ID that is there gets its result again and no new file. Otherwise it writes the file, marks the time in `waiting.json`, reloads the widgets, asks iOS for time to send it (the watch starts a closed app only for a moment), and only then confirms. That time ends when JavaScript has said what became of the action, or when iOS says so.
3. **Phone app**: `outbox.ts` sends the actions of each device in the order of `n`, one at a time, through the normal `api` object. Before the first try it notes `triedAt` beside the action. It needs no screen, so that it can run after a launch in the background. Whether JavaScript starts fast enough there is **[open]**, for phase 0. If it doesn't, everything still works, only later.
4. **Afterwards**: the result goes into `settled.json`, the action's file is deleted, the files of section 4 are written anew, and the watch learns the result from `settled`. Only then does the watch delete its own copy. A result stays until the watch no longer lists the ID as open, at most 8 days. That is longer than the 7 days in which an action can be sent.

**The API remembers every action** (7.4). So a second copy, a try after a lost answer, or an undo that comes before its mark can't mark a dose again, whatever the phone has forgotten.

| Answer of the API                                                | What happens                                                                        |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Each dose was saved by this action, or had the same mark already | Delete the action, `saved`. `canUndo` only if this action saved at least one        |
| All had another mark already, or were removed since              | Delete, `already`. What is there now wins                                           |
| None could be saved: the medicine or dose time is gone           | Delete, `refused`                                                                   |
| Some of these together                                           | Delete, `partly`                                                                    |
| Check-in: 409 `already_saved` (corrected since) or `was_removed` | Delete, `already`                                                                   |
| 400, 404, 409, 422, and every other 4xx that isn't named here    | Delete, `refused`                                                                   |
| 403: the account can't be used now                               | It stays, and is tried again once the account can be used                           |
| No connection, no answer, 5xx, 429                               | It stays. Try again at the next opening, and with growing pauses while the app runs |
| The phone is locked                                              | It stays (7.3)                                                                      |
| 401 that can't be renewed: the session has ended                 | The wipe of 4.7. The action stays for the same person                               |

- **Several doses** go in one request, which saves them together. The answer says for each dose what became of it.
- **Undo** is always sent to the API, also if the mark still waits: a mark whose answer was lost may be saved. The mark itself is then not sent any more. The API deletes only what that action saved and nobody has changed since. If it hasn't seen the mark, it remembers the ID as undone, and the mark saves nothing when it comes.
- **Older than 7 days**: not sent. Without `triedAt` it was surely not saved, so it is `refused`, otherwise `unknown`. The page says which (5.5). The watch does the same for an action that the phone never confirmed.
- **Someone else signs in**: the actions of the person before are deleted, on the phone and on the watch, and nobody is told. The same person gets theirs back, also after a new sign-in with a new `turn`.
- Otherwise nothing disappears without a word. At sign-out the app first tries to send what is left, for a few seconds. If something remains, or if doses can be marked on a watch that hasn't answered since the last state, it asks: "{count} from your watch or Siri not saved yet. If you sign out now, they are lost." and "Doses still on your watch are lost too.", each only if it applies, with "Sign out" and "Not now".

### 7.3 The locked iPhone: faults to fix first

The tokens can be read and written only while the iPhone is unlocked (`expo-secure-store` uses `WHEN_UNLOCKED` unless told otherwise). A watch often wakes the app while the phone is locked in a pocket. Two things would go wrong today **[read]**:

1. **At a start**: `getItemAsync` throws, `bootstrapSession` treats that as nobody being signed in, and `RootNavigator` runs `useForgetReminders(hydrated && !signedIn)`. **All planned reminders are deleted.** The same happens if the phone locks halfway through.
2. **While the app is in memory**: it still has the session and sends. If the access token is too old, `askToRenew` uses up the refresh token, and `store` then fails because the Keychain is locked. The code takes that for harmless ("only a restart is affected"). But at the next start the kept refresh token is refused, and **the person is signed out**.

So before anything can launch the app in the background (phase 1, in JavaScript alone):

- `bootstrapSession` tells three things apart: signed in, nobody, and **"can't read now"**. `getItemAsync` throws when it can't read, and gives null when there is nothing. With "can't read now", `RootNavigator` stays as before it knew, deletes nothing, and tries again when the app comes to the front. If it still fails in front of the person, they are treated as signed out, as today.
- `askToRenew` first writes a test value to the Keychain. If that fails, it doesn't use the refresh token: the request fails like one without a connection.
- If `store` fails all the same, it is tried again when the app comes to the front, and with phase 5 as soon as the phone is unlocked.
- `outbox.ts` sends only while `isUnlocked()` says so, inside `withTime()` (8.6), so that iOS doesn't stop the app halfway through a renewal.

One gap stays: the phone locks after the test and iOS ends the app before the next unlock. Then the person has to sign in again. Nothing is lost, because their actions wait for them (4.7).

It also means that a mark from the watch waits until the phone is unlocked and the app runs or is opened. The watch says "Waiting for your iPhone." until then. The tokens could be made readable after the first unlock, which is faster and less strict. This spec keeps the stricter setting (question 6).

### 7.4 Changes to the API

The API is not ready for late actions. These additions change nothing that is there for other callers, except that changing a mark also clears its `actionId`. They need one migration.

| Change                                                                                                                                                                                                                                                                                                                                                                                                                                         | Why                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Table `LateAction`: `userId`, `id`, `receivedAt`, `undoneAt`, unique by `userId` and `id`. No dose, no time, no medicine. Only the person can read and write their own (row level security, as for `DoseMark`). Rows older than 30 days are deleted by the sweep of the API, and when a new one comes                                                                                                                                          | A mark or check-in that was deleted leaves nothing behind by which a late copy could be known                                                                           |
| Column `DoseMark.actionId`, a UUID or null                                                                                                                                                                                                                                                                                                                                                                                                     | Undo must delete only what this action saved. The existing `draftId` can't be used: `DoseMark_state_check` wants it empty for a dose with a time                        |
| `POST medication-day/actions`: `{ id, at, medicationIds, state, timeZone }`. In one transaction it first keeps the ID, then marks each open dose. It never changes a mark. Answer: `{ doses: [{ medicationId, went: "created" \| "same" \| "other" \| "gone" \| "removed", state }] }`. With an ID that it knows, it changes nothing and says what is there now. "removed": this action saved it, or was undone, and there is no mark any more | Today the last mark wins: a late "taken" from the watch would replace a "skipped" that was chosen later on the phone. One request for each dose could save half of them |
| `POST medication-day/actions/undo`: `{ id }`. Deletes the marks with this `actionId`. Answer: `{ removed, changed }`. An ID that it doesn't know is kept as undone                                                                                                                                                                                                                                                                             | An undo may come first, twice, or after a lost answer                                                                                                                   |
| `POST health/check-ins`: optional `answeredAt`, only with a `draftId`, at most 8 days old. Up to 5 minutes ahead counts as now, more is refused. It keeps the `draftId` in `LateAction` too. If the check-in was deleted since: 409 `was_removed`                                                                                                                                                                                              | Today the API uses its own clock, so an evening check-in that arrives the next morning would be on the wrong day. And `draftId` protects only while the check-in exists |
| `GET medication-day/coming?timeZone&days=3`: `{ now, hasTimes, doses: [{ medicationId, at, state }] }`, **from yesterday on**, without names                                                                                                                                                                                                                                                                                                   | `getMedicationDay` has only today, and the reminder plan has only doses with a reminder. Without this, the widget knows nothing after midnight                          |
| `GET emergency/shown`: `hasSensitiveAllergy` beside `card`, for the owner only                                                                                                                                                                                                                                                                                                                                                                 | The widget must not name a sensitive allergy (5.2). It never goes into `EmergencyView`, which strangers get                                                             |

What works already **[read]**: a dose of a past day can still be marked, so an action of the evening before is fine. A dose of tomorrow is refused, by the zone that comes with the request. That is why the action's own `timeZone` is sent: with the zone of a phone that has flown west since, a dose of today could count as tomorrow's.

## 8. Build and plugins

### 8.1 Targets

| Folder              | Target               | Bundle ID                          | App Group |
| ------------------- | -------------------- | ---------------------------------- | --------- |
| (main app)          | the app, with Siri   | `com.familia.app`                  | yes       |
| `targets/widgets`   | widget extension     | `com.familia.app.widgets`          | yes       |
| `targets/watch`     | watch app            | `com.familia.app.watchkitapp`      | yes       |
| `targets/watchface` | watch face extension | `com.familia.app.watchkitapp.face` | yes       |

App Group: `group.com.familia.app`, from one constant in `plugins/with-glance.js`. The settings of the targets are read while Expo reads the config, before any later step for entitlements. So with-glance writes the group into `config.ios.entitlements` itself, **before** it calls apple-targets, and each target takes it from there. In the trial the watch targets had no App Group, because their config named none **[tried]**.

No push, no HealthKit and no Keychain sharing for the new targets. The watch app is not independent: it needs the iPhone app.

The three files in full. Without `deploymentTarget` they would ask for iOS 18 and watchOS 11, without `bundleIdentifier` the widgets would get another ID, and without `icon` the watch app has none **[tried]**, which the App Store refuses.

```js
// targets/widgets/expo-target.config.js
const { APP_NAME } = require("@familia/copy");
const GROUPS = "com.apple.security.application-groups";
module.exports = (config) => ({
  type: "widget",
  name: "FamiliaWidgets",
  displayName: APP_NAME,
  bundleIdentifier: ".widgets",
  deploymentTarget: "17.0",
  entitlements: {
    [GROUPS]: config.ios.entitlements[GROUPS],
    "com.apple.developer.default-data-protection":
      "NSFileProtectionCompleteUntilFirstUserAuthentication",
  },
});
```

```js
// targets/watch/expo-target.config.js
const { APP_NAME } = require("@familia/copy");
const GROUPS = "com.apple.security.application-groups";
module.exports = (config) => ({
  type: "watch",
  name: "FamiliaWatch",
  displayName: APP_NAME,
  bundleIdentifier: ".watchkitapp",
  deploymentTarget: "10.0",
  icon: "./icon.png",
  entitlements: { [GROUPS]: config.ios.entitlements[GROUPS] },
});
```

```js
// targets/watchface/expo-target.config.js
const { APP_NAME } = require("@familia/copy");
const GROUPS = "com.apple.security.application-groups";
module.exports = (config) => ({
  type: "watch-widget",
  name: "FamiliaFace",
  displayName: APP_NAME,
  bundleIdentifier: ".watchkitapp.face",
  deploymentTarget: "10.0",
  entitlements: {
    [GROUPS]: config.ios.entitlements[GROUPS],
    "com.apple.developer.default-data-protection":
      "NSFileProtectionCompleteUntilFirstUserAuthentication",
  },
});
```

`targets/watch/icon.png` is 1024 × 1024 without transparency. It is the only picture. The icons for doses, check-in and card are drawn in `Look.swift` as shapes, from the paths of `Icon.tsx`, and so is the sign of the app, from the middle hill of `Sky.tsx`. A picture of 1024 × 1024 in a widget can make iOS refuse to draw it, and Apple the upload. The project test looks that widgets and watch face have none.

### 8.2 The config plugin

`apps/mobile/plugins/with-glance.js`, called from `app.config.js`:

1. sets the App Group on the main app, in the config itself
2. copies the Swift files that several targets need from `native/ios/shared/` into `Shared.generated/` of each target. Those folders are in `.gitignore`
3. runs `@bacons/apple-targets`, which makes the targets, embeds the watch app and the extensions, and writes the list of targets that EAS signs (`extra.eas.build.experimental.ios.appExtensions`) **[tried]**
4. adds `native/ios/FamiliaShortcuts.swift` and the shared files that it needs to the main app, with `IOSConfig.XcodeUtils.addBuildSourceFileToGroup`. It ran twice without adding the file twice **[tried]**
5. runs `react-native-android-widget` with the three widgets, their fonts and their category

The Xcode project is made anew each time and never committed.

We don't use the library's own folder for shared files, `targets/_shared`. In the project it makes, those files are also listed as exceptions of every target **[tried]**, and nobody has seen whether Xcode then compiles them.

The shared files also compile into the main app, which starts at iOS 16.4. What is newer needs `#available`. `Look.swift` goes only to the three targets.

The module `modules/glance` compiles as a pod of its own, so **it can't see the Swift types** of the app and the targets. It handles only whole files as `Data`, and reads four fields of an action itself: `id`, `owner`, `is` and `at`. What the shortcuts need of it is in 8.6.

### 8.3 iPhone and watch

- Each target needs its own copy of Mona Sans Regular, Medium and SemiBold (about 100 KB each) and `UIAppFonts` in its `Info.plist`.
- `tools/glance-words.mjs` writes the words from `packages/copy` to `native/ios/shared/Words.generated.swift`, which is committed. A test fails if the two differ. The Swift parts have no words of their own.
- The timeline has an entry at each dose time, one hour later, at midnight, at the hours when the sky changes, at `freshUntil` and at `until`. These entries are made ahead, so they don't notice **another time zone**. The app asks for a reload on `NSSystemTimeZoneDidChange`, which it hears only while it runs. Whether iOS makes the timeline anew by itself is **[check]**, with the app closed. If it doesn't, a timeline reaches only 6 hours ahead, so that the zone is looked at again sooner.
- Times, counts and allergies are left out when `redactionReasons` says so (section 6).
- The shortcuts use App Intents and one `AppShortcutsProvider`, in the main app and not in the widget extension. So only one process ever uses the session.
- **Scenes**: `ExpoAppSceneDelegate.swift` in SDK 57 says that iOS 27 stops an app at launch that doesn't use scenes, and the project that SDK 57 makes doesn't use them **[read]**. As long as we build with Xcode 26 this should not apply **[check]** on the newest iOS in phase 0. With scenes, React Native starts only when there is a window, so not after a start in the background. Before we move to them, React Native needs a start of its own without a window. Otherwise Siri could never say "Dose logged" after a cold start.

### 8.4 Android

- Three widgets in TSX: `NextDose`, `CheckIn`, `EmergencyCard`. Each is one press area with the action `OPEN_URI`. It must be tried on Android 14, 15 and 16 with the app stopped **[check]**.
- `index.js` registers the task handler. The handler reads the glance and draws. Android starts it with the same `index.js` as the app, so `lib/api.ts` is loaded too. That starts nothing: only `bootstrapSession` does, and it runs in `RootNavigator`. **The handler never calls `bootstrapSession` or `api`.** A test sees that no request is made.
- **Who draws anew**: the app after each new glance, the alarm of 5.3, `ZoneChangedReceiver.kt` when the time zone changes, and Android itself every 30 minutes (`updatePeriodMillis`). The last three only for `NextDose` and `CheckIn`: each drawing may start all of React Native. `EmergencyCard` is drawn by the app, and by the alarm at `until`.
- `modules/glance` has a small Kotlin part for this: `Drawing.kt` sends the widgets the normal request to draw, and sets one inexact alarm for the next change.
- **The category.** The plugin writes the string that we give it into `res/xml` as it is **[tried]**. With `not_keyguard` alone the part for the home screen is missing, and Android then probably lists the widget nowhere, not even for the library itself **[read]**. So it is `home_screen|not_keyguard`. The library's types don't know that value, so it is cast. If older versions of Android refuse the second word **[check]** on 8 to 15, with-glance writes `res/xml` with `home_screen` and `res/xml-36` with both.
- Each widget also names `resizeMode: "horizontal|vertical"` (the default is none **[tried]**), its size in cells, and a `previewImage` with the private look.
- The library draws text as a picture. So every widget needs an `accessibilityLabel` that says all of it.
- **Permissions**: the library brings `androidx.work` 2.12.0, which adds permissions of its own to the finished app. This app names each one that it has. Phase 4 lists what is in the finished manifest, blocks what isn't needed, gives a reason for the rest, and `tests/settings.test.mjs` checks the list.

### 8.5 Building with EAS

**Decided now:**

- **Build numbers.** All four bundles must have the same one, or Apple refuses the upload. With `appVersionSource: "remote"` they would probably differ: EAS writes its number only into each `Info.plist`, apple-targets sets its own build setting to 1, and newer versions of Xcode take that one **[read]**. So `eas.json` changes to `"local"`, with one `ios.buildNumber` in `app.json`, which apple-targets copies to every target. `versionCode` for Android is then local too. `autoIncrement` stays: it writes the new number into `app.json`, and whoever builds commits it. Nothing is lost, because there is no EAS project yet: `app.json` still has the placeholder.
- **Xcode.** Every iPhone profile in `eas.json` names one image with Xcode 26, by its full name from Expo's list on that day, and never `latest`. The name is written into `BUILD.md`.
- **TestFlight.** `preview` is `distribution: "internal"`, which can't go to TestFlight, although `BUILD.md` says so. A new profile `testflight` extends `preview` with `distribution: "store"`, and has its own entry under `submit`. `BUILD.md` is corrected.
- The profile `development` needs `expo-dev-client`, which is not installed. This work doesn't use that profile, and `BUILD.md` says so.

**Steps:**

1. Write the Apple Team ID into `ios.appleTeamId`, and finish the placeholders in `app.json` and `eas.json`.
2. Raise `version`: this needs a new build, and an update over the air can't bring it.
3. In `apps/mobile`: `EXPO_PUBLIC_ENV=preview eas build --profile testflight --platform ios`, with the real addresses set as `BUILD.md` says.
4. Sign in with Apple when asked. EAS should then make four bundle IDs with their profiles, and register the App Group. Its code can do both **[read]**, but it was never run **[open]**. If it doesn't, make them by hand at developer.apple.com.
5. Look into the finished `.ipa`: four bundles with the same version, build number and App Group.
6. `eas submit --profile testflight --platform ios`, then install on phone and watch through TestFlight.

For the App Store, Apple also asks for pictures of the watch app.

### 8.6 What the module can do

This is fixed before phase 3, because phases 3 and 7 are built against a stand-in with the same functions.

```ts
// apps/mobile/modules/glance/index.ts
export type Kept = "glance" | "waiting" | "doses" | "whose" | "settled";

/** False on Android and in a build without the module (`requireOptionalNativeModule`). */
export const canKeep: boolean;

// iPhone only. Without the module, each of these fails with "notHere".
export function read(what: Kept): Promise<string | null>;
/** Whole or not at all. */
export function write(what: Kept, json: string): Promise<void>;
export function remove(what: Kept): Promise<void>;
/** `id` is the name of its file, so that one whose content nobody can read can be removed too. */
export function actions(): Promise<
  { id: string; json: string; triedAt: string | null }[]
>;
export function noteTry(id: string): Promise<void>;
export function removeAction(id: string): Promise<void>;
/** Tells a shortcut that is waiting for this action. */
export function tell(id: string, went: string): Promise<void>;
export function reloadWidgets(): Promise<void>;
export function isUnlocked(): Promise<boolean>;
/** Asks iOS for time to finish `job` if the app goes to the back. */
export function withTime<T>(job: () => Promise<T>): Promise<T>;
export function watch(): Promise<{ isPaired: boolean; hasApp: boolean }>;
/** Both ways of 4.7. It fails if there is no watch app. */
export function sendToWatch(state: string): Promise<void>;
/** The card as a file. Null cancels one that is on its way. */
export function sendCard(card: string | null): Promise<void>;
export function on(
  event: "action" | "fromWatch" | "unlocked" | "zoneChanged",
  hear: (json: string | null) => void,
): () => void;

// Android only. Elsewhere it does nothing.
export function drawAgainAt(when: Date | null): Promise<void>;

/** What each of them fails with, as `code`. */
export type Why = "locked" | "noRoom" | "noWatch" | "notHere" | "failed";
```

```swift
// modules/glance/ios/GlanceStore.swift, for FamiliaShortcuts.swift: `import FamiliaGlance`
public enum GlanceStore {
  public enum Taken { case kept, known(String), notTheirs }
  /// Steps 2 of 7.2, the same for the watch and for Siri. It throws if it can't be kept.
  public static func take(_ action: Data) throws -> Taken
  /// "doses" or "whose". Nil if it isn't there or can't be read.
  public static func read(_ what: String) -> Data?
  /// Times that wait, so that Siri doesn't offer them.
  public static func waiting() -> [String]
  /// What `tell` said, or nil after `seconds`.
  public static func result(of id: UUID, within seconds: Double) async -> String?
}
```

On an iPhone without the module (before phase 5) `canKeep` is false and the row in Me isn't there. On Android `keep.ts` uses `expo-secure-store` and `drawAgainAt`, and the row is there from phase 4 on.

### 8.7 Building on a Mac

```bash
pnpm install
pnpm --filter "@familia/mobile^..." build
cd apps/mobile
export EXPO_PUBLIC_ENV=development EXPO_NO_TELEMETRY=1
pnpm expo prebuild --platform ios --clean
xed ios
```

Choose the team once for each of the four targets, then run the app or the watch app. Swift files can be changed in Xcode under `expo:targets`: they are the real files in `targets/`. Not so the shared ones: they are copies, so change them in `native/ios/shared` and run `prebuild` again. Everything else in `ios` is overwritten by the next `prebuild`.

Android needs nothing new on the computer: the steps in `BUILD.md` stay the same.

## 9. Testing

### 9.1 On Linux, in the normal test run

- The schemas, with example files in `packages/domain/fixtures/glance/`, broken and newer ones too.
- What is left out: for every set of switches, no output has any of the made-up names in the test data, except what 4.2 allows, and none has a token, an email address, a user ID or the address of the API.
- With a switch off, the glance and the Android widget for a full and an empty account are the same.
- With one sensitive allergy on the card, no allergy is named.
- Which time is shown (4.4): across midnight with an open late dose, in another time zone, after 25 hours, with a clock that was set back, while one waits.
- When it is written and wiped, for every row of 4.7. An answer for the session before, which comes late, writes nothing.
- The outbox: twice the same, also after its file is deleted; wrong order; offline; refused; already marked; one of two doses gone; undo before its mark, after a lost answer and after midnight; the phone's own mark can't be undone; another `owner`; the same person signed in again with actions waiting; older than 7 days, tried and not tried. Never `saved` before the API said so.
- Every status of the table in 7.2.
- A start while the phone is locked deletes no reminders and signs nobody out. Nor does a lock during `bootstrapSession`, before a renewal, or between a renewal and `store`.
- The three addresses of 5.7, for a start and for a running app, twice the same, signed out, and over the kept card.
- The Android widgets as a tree of elements, in every state and at the largest text, each with a label and, where there is a time, the name of its day. Drawing makes no request.
- The words in Swift equal those in `packages/copy`, and the font copies equal the originals.
- The API changes, against the real test database: the same action twice at once, an undo first, a mark deleted on the website and then sent again, a check-in deleted and then sent again. The new table is in the tests that check who can see what, and in the one for deleting an account.
- **The made project**: `expo prebuild --platform ios --no-install` works on Linux **[tried]**. It writes into the folder it runs in, so the test runs in a temporary copy of `apps/mobile`. It looks for: four targets, the watch face inside the watch app, the bundle IDs, the App Group in each, the same version and build number in each, the oldest systems, the icon and the pictures, the shared files in each target, and the shortcuts in the main app only. On Android: the category, the sizes, and the permissions of the finished manifest.

**In CI, apart from the tests**: a job that builds the Android app (`./gradlew assembleRelease`). Today CI compiles no app at all. It runs when something in `apps/mobile`, the packages that it uses, or the lock file changes, because it is slow.

Optional on Linux: `Glance.swift`, `Action.swift` and the choice of a time use only Foundation, so a Swift image could test them with the same example files. Swift is not installed here **[open]**.

### 9.2 Needs a Mac

Compiling any Swift. Pictures of every state in every size: light, dark, tinted, clear, and at the largest text. With a switch off, the pictures for a full and an empty account are the same, point for point. Widgets and Siri phrases in the Simulator. A CI job on a Mac could build for the Simulator without signing.

### 9.3 Needs real devices

- iPhone and watch together: Apple says that `transferUserInfo` doesn't work in the Simulator **[read]**.
- A press on the watch with the phone locked, out of reach, and switched off: never "Taken" before it is saved.
- Signing out while the watch is away, then near: when is the card gone, and when the watch face? Also with the watch app never opened, removed, and the watch unpaired.
- A new watch that was set up from a backup of the old one: no card.
- Turning off a switch while the watch app is closed: how long the face stays.
- Another time zone with the app closed, on both systems.
- A locked phone: widgets beside the home screen, on a charging phone on its side, and with "Allow Access When Locked" off. A locked watch, off the wrist.
- Siri by voice, on a locked phone, and through headphones. The shortcut from an automation at a set time, the Action button and a tap on the back: nothing is logged without an answer.
- Android widgets on at least a Pixel and a Samsung, on Android 8 to 16: in the list of widgets, after a restart, with power saving, and after the app was stopped in the settings.
- VoiceOver on phone and watch, and TalkBack, by ear.
- All that is marked **[check]**.

## 10. Words

All in `packages/copy/src/features/glance.ts`, with the prefixes `phone.out.` (the page), `widget.`, `watch.` and `siri.`.

**Existing keys to use, not to write again**

| Key                                                                                                                                        | Text                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `phone.ui.now`, `phone.ui.today`, `phone.ui.tomorrow`                                                                                      | Now, Today, Tomorrow                                                            |
| `phone.home.marked`, `phone.home.time.marked`, `phone.home.time.toMark`, `phone.home.earlier`                                              | {count} of {all} marked, {count} marked, {count} to mark, {count} earlier times |
| `phone.home.noTimes`, `doses.noTimes`, `doses.home.none`                                                                                   | No dose times today. / No dose times yet. / Nothing left to mark today.         |
| `phone.day.took`, `phone.day.skip`                                                                                                         | I took it, I skipped it                                                         |
| `doses.taken`, `doses.skipped`, `doses.failed`, `doses.home.left`, `doses.home.open`                                                       | as they are                                                                     |
| `action.undo`, `action.notNow`, `form.saving`, `phone.day.done`                                                                            | Undo, Not now, Saving…, Done                                                    |
| `journal.pain*`, `journal.mental*`, `journal.energy*`, `journal.save`, `phone.ui.end`, `phone.ui.ofTen`, `checkin.saved`, `checkin.failed` | as they are                                                                     |
| `emergency.none`, `emergency.make`, `emergency.loadFailed`, `emergency.card.*`, `emergency.call*`, `phone.help.*`, `phone.home.emergency`  | as they are                                                                     |

**New ones**

| Key                                             | Text                                                                                    |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| `widget.dose`                                   | Next dose                                                                               |
| `widget.dose.about`                             | Opens your day. You choose in the app if it shows the time.                             |
| `widget.dose.private`                           | Open to see your day.                                                                   |
| `widget.start`                                  | Open {app} to use this widget.                                                          |
| `widget.old`                                    | Open {app} to bring this up to date.                                                    |
| `widget.dose.one`, `widget.dose.many`           | 1 dose, {count} doses                                                                   |
| `widget.dose.still`                             | {count} still to mark                                                                   |
| `widget.dose.done`                              | Nothing left today                                                                      |
| `widget.day.earlier`                            | {count} earlier to mark (Android, question 15)                                          |
| `widget.checkIn`                                | Check-in                                                                                |
| `widget.checkIn.about`                          | Starts a check-in with one press.                                                       |
| `widget.checkIn.ask`                            | How are you today?                                                                      |
| `widget.checkIn.start`                          | Start                                                                                   |
| `widget.checkIn.saved`                          | Saved today                                                                             |
| `widget.card.about`                             | Opens your emergency card.                                                              |
| `widget.card.open`                              | Open                                                                                    |
| `widget.card.count.one`, `widget.card.count`    | 1 allergy. Open the card to read it. / {count} allergies. Open the card to read them.   |
| `widget.card.short`                             | Allergies, not verified                                                                 |
| `widget.card.updated`                           | Updated {date}                                                                          |
| `widget.waiting`, `widget.waiting.one`          | Waiting to be saved, 1 waiting to be saved                                              |
| `widget.day`                                    | {day}, {words} (Android: Monday, 2 doses)                                               |
| `widget.day.noTimes`, `widget.day.saved`        | No dose times on {day}. / Saved {day}, {time}                                           |
| `watch.signedOut`                               | Open {app} on your iPhone and sign in there. This watch follows by itself.              |
| `watch.notHere`                                 | Not on this watch                                                                       |
| `watch.notUpToDate`                             | Not up to date                                                                          |
| `watch.doses`                                   | Doses                                                                                   |
| `watch.doses.off`                               | Your doses are not on this watch.                                                       |
| `watch.doses.how`                               | To see them here, open {app} on your iPhone: Me, then Widgets, watch and Siri.          |
| `watch.doses.tookAll`, `watch.doses.skippedAll` | I took all {count}, I skipped all {count}                                               |
| `watch.doses.some`                              | Only some? Use your iPhone.                                                             |
| `watch.doses.old`                               | We don't have today's doses yet. Open {app} on your iPhone.                             |
| `watch.doses.already`                           | This was already marked.                                                                |
| `watch.doses.partly`                            | Some of these were saved. Look at {time} on your iPhone.                                |
| `watch.doses.notSent`                           | This was not saved. Look on your iPhone.                                                |
| `watch.doses.asOf`                              | As of {time}                                                                            |
| `watch.doses.yesterday`                         | Yesterday, {time}                                                                       |
| `watch.undo.waiting`                            | Undo is waiting for your iPhone.                                                        |
| `watch.undo.until`                              | Until then, your records may still say {state}.                                         |
| `watch.undo.changed`                            | This was changed meanwhile. Look on your iPhone.                                        |
| `watch.undo.unsure`                             | We don't know if this was undone. Look on your iPhone.                                  |
| `watch.checkIn.already`                         | This check-in was saved before. Look on your iPhone.                                    |
| `watch.doses.setTimes`                          | No dose times yet. You set them on your iPhone.                                         |
| `watch.doses.unsure`                            | We don't know if this was saved. Look on your iPhone before you try again.              |
| `watch.waiting`                                 | Waiting for your iPhone.                                                                |
| `watch.waiting.kept`                            | It's kept on this watch until then.                                                     |
| `watch.checkIn.unsure`                          | We don't know if your check-in was saved. Look on your iPhone before you save it again. |
| `watch.checkIn.skip`                            | Skip                                                                                    |
| `watch.checkIn.change`                          | Change                                                                                  |
| `watch.checkIn.nothing`                         | Answer at least one question.                                                           |
| `watch.checkIn.more`                            | Symptoms and a note are on your iPhone.                                                 |
| `watch.card.none`                               | Your card is not on this watch.                                                         |
| `watch.card.how`                                | To keep it here, open {app} on your iPhone: Me, then Widgets, watch and Siri.           |
| `watch.card.noCard`                             | You don't have a card yet. Make it on your iPhone.                                      |
| `watch.card.sideButton`                         | For an emergency call, press and hold the side button.                                  |
| `watch.card.isCopy`                             | This is the copy on this watch. The card may have changed since it was updated.         |
| `watch.card.dimmed`                             | Raise the wrist or tap to read it.                                                      |

The words of the page are in 5.5, those of Siri in 5.6, the spoken names in 5.8, and the question at sign-out in 7.2. They get keys of the same kind, letter for letter. The list of devices on the website gets `sessions.widgets`: "If you lost a phone, its widgets and a watch may still show what was turned on there. Use Find My, or Find Hub on Android, to erase it."

## 11. Files

**New**

Names without a folder are in `apps/mobile`.

| File                                                                                 | What it is                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `packages/domain/src/glance.ts`                                                      | The types and schemas of section 4 and 7.1, and which time is shown (4.4)      |
| `packages/domain/fixtures/glance/*.json`                                             | Made-up examples for TypeScript and Swift                                      |
| `packages/copy/src/features/glance.ts`                                               | All words of widgets, watch, Siri and the page                                 |
| `tools/glance-words.mjs`                                                             | Writes the words for Swift                                                     |
| `apps/api/prisma/migrations/…_late_actions/migration.sql`                            | `LateAction`, `DoseMark.actionId`, and who may use them                        |
| `apps/api/src/medication-day/late-actions.ts`                                        | Marks and undoes a late action                                                 |
| `apps/api/tests/late-actions.test.ts`                                                | Its tests                                                                      |
| `plugins/with-glance.js`                                                             | The config plugin of 8.2                                                       |
| `modules/glance/expo-module.config.json`                                             | Lets Expo find the module                                                      |
| `modules/glance/index.ts`                                                            | What JS can call (8.6)                                                         |
| `modules/glance/ios/FamiliaGlance.podspec`                                           | Builds the module into the app                                                 |
| `modules/glance/ios/GlanceModule.swift`                                              | The functions of 8.6 for JS                                                    |
| `modules/glance/ios/GlanceStore.swift`                                               | The files, and what the shortcuts can call                                     |
| `modules/glance/ios/WatchLink.swift`                                                 | The connection to the watch, from launch on                                    |
| `modules/glance/android/build.gradle`, `…/GlanceModule.kt`, `…/Drawing.kt`           | The request to draw, and the alarm (8.4)                                       |
| `native/ios/FamiliaShortcuts.swift`                                                  | The three Siri shortcuts                                                       |
| `native/ios/shared/Glance.swift`                                                     | The types in Swift, how they are read, and which time is shown                 |
| `native/ios/shared/Action.swift`                                                     | An action, and how it is made                                                  |
| `native/ios/shared/Look.swift`                                                       | Colours, letters and icons of the phone design                                 |
| `native/ios/shared/Words.generated.swift`                                            | The words, made by the tool                                                    |
| `targets/widgets/{expo-target.config.js,Info.plist,Widgets.swift,fonts/}`            | The three iPhone widgets                                                       |
| `targets/watch/{expo-target.config.js,Info.plist,icon.png,fonts/}`                   | The settings of the watch app                                                  |
| `targets/watch/{WatchApp,PhoneLink,DosesView,CheckInView,CardView}.swift`            | The watch app: start, connection with its background task, and its three pages |
| `targets/watchface/{expo-target.config.js,Info.plist,Face.swift,fonts/}`             | The next dose on the watch face                                                |
| `src/lib/glance/make.ts`                                                             | Makes the files from doses, check-ins, card and switches. Rules only           |
| `src/lib/glance/keep.ts`                                                             | Writes and wipes them                                                          |
| `src/lib/glance/switches.ts`                                                         | The switches of this phone                                                     |
| `src/lib/glance/whose.ts`                                                            | `turn`, `owner` and the salt                                                   |
| `src/lib/glance/outbox.ts`                                                           | Sends the actions                                                              |
| `src/lib/glance/for-watch.ts`                                                        | The state for the watch, and the card in words                                 |
| `src/lib/glance/KeepGlance.tsx`                                                      | Runs it while someone is signed in, as `KeepReminders`                         |
| `src/widgets/{NextDose,CheckIn,EmergencyCard}.tsx`                                   | The Android widgets                                                            |
| `src/widgets/task.ts`                                                                | Draws them when Android asks                                                   |
| `src/assets/widgets/{next-dose,check-in,emergency-card}.png`                         | Their pictures in Android's list, with the private look                        |
| `src/navigation/open-from.ts`                                                        | The three addresses of 5.7                                                     |
| `src/screens/glance/GlanceScreen.tsx`                                                | The page of 5.5                                                                |
| `tests/glance-*.test.tsx`, `tests/open-from.test.tsx`, `tests/glance-build.test.mjs` | The tests of 9.1, also for the fonts                                           |
| `tests/glance-module.ts`, `tests/android-widget.ts`                                  | Stand-ins for the module and for the Android library                           |

**Changed**

| File                                                                                                                                               | Why                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `app.config.js`, `package.json`, `index.js`, `pnpm-lock.yaml`, `.gitignore`                                                                        | The plugin, the packages, the task handler, and the copied files                          |
| `app.json`                                                                                                                                         | `version`, `ios.buildNumber`, `ios.appleTeamId`                                           |
| `eas.json`, `BUILD.md`                                                                                                                             | Build numbers, the Xcode image, the profile `testflight` (8.5)                            |
| `tsconfig.json`, `vitest.config.ts`                                                                                                                | `modules` and `targets/*/*.js`, and the stand-ins. The `lint` script covers `modules` too |
| `src/lib/api.ts`, `src/navigation/RootNavigator.tsx`                                                                                               | The locked phone (7.3), and `KeepGlance`                                                  |
| `src/lib/at-sign-out.ts`                                                                                                                           | The reason: signed out, or ended                                                          |
| `src/lib/me/card-copy.ts`                                                                                                                          | Its comment (4.5)                                                                         |
| `src/lib/me/follow-card.ts`                                                                                                                        | Tells the glance and the watch about a newer card                                         |
| `src/features/areas.ts`                                                                                                                            | The row in Me                                                                             |
| `src/screens/doses/TodayScreen.tsx`, `DoseList.tsx`                                                                                                | Actions that are waiting or were not saved                                                |
| `src/screens/check-ins/CheckInScreen.tsx`                                                                                                          | The same for a check-in                                                                   |
| `src/screens/SignOutButton.tsx`                                                                                                                    | The question of 7.2                                                                       |
| `src/screens/me/KeptCard.tsx`                                                                                                                      | An address that comes while the kept card is open                                         |
| `native/ZoneChangedReceiver.kt`                                                                                                                    | Asks the widgets to draw                                                                  |
| `tests/session.test.tsx`, `tests/secure-store.ts`, `tests/settings.test.mjs`                                                                       | A locked phone, and the finished list of permissions                                      |
| `apps/api/prisma/schema.prisma`, `src/medication-day/*`, `src/health-records/check-ins.service.ts`, `dto.ts`, `src/emergency/emergency.service.ts` | 7.4                                                                                       |
| `apps/api/tests/{roles,delete-account}.test.ts`, `tests/invariants/{policies,isolation}.test.ts`                                                   | The new table                                                                             |
| `packages/sdk/src/index.ts`                                                                                                                        | 7.4                                                                                       |
| `packages/copy/src/legal.ts`, and the words of `apps/web/src/app/(app)/me/sessions/page.tsx`                                                       | 4.5 and 10                                                                                |
| `.github/workflows/ci.yml`                                                                                                                         | Makes the iOS project, and builds the Android app                                         |

## 12. Phases

Each can be built and checked on its own. After each one the app works as before.

| #   | What                                                                                                                                                                                            | Built and tested on Linux                                                  | Still needs                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------- |
| 0   | One iPhone build of the app **as it is now**, and one from a project with four nearly empty targets                                                                                             | no                                                                         | Apple account, EAS or a Mac     |
| 1   | The locked phone (7.3)                                                                                                                                                                          | **all**, it is only JavaScript                                             | a look at it on an iPhone       |
| 2   | The API changes with their migration, and the SDK (7.4)                                                                                                                                         | **all**                                                                    | nothing                         |
| 3   | Types, example files, words, the interface of the module with its stand-in, `make`, `keep`, switches, the three addresses, and the page with the widget switches. The row in Me isn't shown yet | **all**                                                                    | nothing                         |
| 4   | Android widgets, their drawing and alarm, the permissions, the CI job, the row in Me on Android, the privacy text                                                                               | **all**: it ends with `./gradlew assembleRelease` and a run in an emulator | a Pixel and a Samsung           |
| 5   | The config plugin, the Swift module, the generated words, and the test of the made project                                                                                                      | all but compiling                                                          | a Mac                           |
| 6   | iPhone widgets: next dose and check-in, then the emergency card. The page on iPhone, and the words on the website's list of devices                                                             | only the example files and the words                                       | a Mac, then an iPhone           |
| 7   | The outbox, and what the dose and check-in pages say                                                                                                                                            | **all**, with the stand-in                                                 | nothing. It has no use before 8 |
| 8   | Siri: the two that open the app, then "Log a dose" with its switch                                                                                                                              | only the outbox                                                            | a Mac, then an iPhone           |
| 9   | Watch app: connection, first page, check-in, doses                                                                                                                                              | only the state and the outbox                                              | an iPhone and a watch           |
| 10  | The emergency card on the watch                                                                                                                                                                 | only the state and the wipe                                                | an iPhone and a watch           |
| 11  | The watch face, only if phase 9 has shown that a closed watch app gets new states often enough                                                                                                  | only the state                                                             | a watch                         |

- **1 to 4 come first and need no Mac.** After phase 4, Android is ready to ship. 7 can also be built early.
- **Phase 0 must show**, before 5 begins: the app as it is starts on the newest iOS; the finished file has the same version, build number and App Group in all four bundles; the named Xcode image works; the shared Swift files are really compiled into each target; and a small shortcut in the background proves that JavaScript starts there.
- 1 must be in every build that has 8 or 9, and 2 in the API before 7.
- 0 can run beside 1 to 4 and 7.
- The page shows only what the build has: the parts "On your Apple Watch" and "Siri" come with their phases.

## 13. Risks

| Risk                                                                                                                | What we do                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| No iPhone build of this app has ever been made                                                                      | Phase 0 first                                                                                                                                     |
| Starts in the background delete reminders or sign people out (7.3)                                                  | Fixed and tested before anything can cause them                                                                                                   |
| "Kept" is taken for "saved"                                                                                         | Three different states: waiting, saved, not saved. "Taken" and "Dose logged" only for saved. The widget says "Waiting to be saved" too            |
| A dose is logged for the wrong time, or by nobody                                                                   | Siri always asks and says the time. Yesterday's late doses stay in the list until 4:00 AM                                                         |
| A dose is marked again after an undo                                                                                | The API remembers the ID of each action, also of an undone one                                                                                    |
| A widget says "2 to mark" for doses marked on the website                                                           | Gone after 24 hours at most, and no marking from the widget. The watch says "As of 9:10 AM". The watch and Siri never change a mark that is there |
| With the phone in a pocket, the watch often says "Waiting for your iPhone."                                         | It is true, and nothing is lost. Question 6                                                                                                       |
| The watch doesn't hear of a wipe while its app is closed                                                            | Sent twice, doses and face end at `freshUntil`, the page says it, and the mark on the phone stays until the watch has answered                    |
| The card on a lost watch                                                                                            | Off at first. Not without a passcode, if the system tells us. The page names Find My                                                              |
| The time of a dose already says something about health                                                              | Off at first, no names, and the private look where Apple devices ask for it                                                                       |
| Someone relies on the allergies on the widget                                                                       | Always "not verified", never cut, always with their date, gone after 30 days without news, and a pointer to the phone's own medical card          |
| `@bacons/apple-targets` brings `@expo/prebuild-config` 55 and an alpha Xcode parser, `@bacons/xcode` 1.0.0-alpha.32 | Pinned exactly, and a test guards the project it makes                                                                                            |
| A small library stops being kept up                                                                                 | The Swift files don't depend on theirs, and the Android widgets are three small files                                                             |
| A newer Xcode or iOS wants scenes (8.3)                                                                             | One named Xcode image, and phase 0 tries the newest iOS                                                                                           |
| Expo's builder and Xcode give the bundles different build numbers                                                   | One number in `app.json`, checked in the finished file                                                                                            |
| iOS or Android draws a widget late                                                                                  | Only times of day, no times after `freshUntil`, and on Android the name of the day                                                                |

## 14. Questions for the owner

Work can start with the defaults. Only 1 to 3 stop the iPhone part.

| #   | Question                                                                                                                                                                                                                               | What we do if you say nothing                                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Apple account**: is there a paid Apple Developer account, in whose name, and what is its Team ID?                                                                                                                                    | No default. Without it there is no widget, watch app or Siri on a real device. We build phases 1 to 4 and 7 meanwhile                                                |
| 2   | **IDs**: are `com.familia.app` and `group.com.familia.app` really yours to use? They can't be changed after the first release, and all four IDs are built on them                                                                      | We go on with them until the first release                                                                                                                           |
| 3   | **Devices**: who has a Mac, an iPhone with iOS 17 or newer, and a paired Apple Watch with watchOS 10 or newer?                                                                                                                         | We build with EAS and test through TestFlight. The watch can't ship without a real one                                                                               |
| 4   | **"Dose logged"**: Siri says it only once the dose is saved in the records. Without a connection it says "It's not logged yet. It's kept on this iPhone and saved as soon as possible." Is that right?                                 | Yes. Saying it earlier sounds better but could be untrue                                                                                                             |
| 5   | **Several doses at one time**: is "I took all of them" right on the watch and with Siri, with the app for anything else?                                                                                                               | Yes, because names are not shown there                                                                                                                               |
| 6   | **Locked phone**: may a dose from the watch wait until the iPhone is unlocked? Sending it sooner means keeping the sign-in readable while the phone is locked                                                                          | It waits                                                                                                                                                             |
| 7   | **Doses on the watch**: they are there only after one switch in the phone app. Or should they be there from the start?                                                                                                                 | One switch, off at first                                                                                                                                             |
| 8   | **Names of medicines** on the watch, or on the next dose widget                                                                                                                                                                        | Never in this version. On the watch it could come later as a switch of its own, off at first, with sensitive ones always hidden. For the widget we advise against it |
| 9   | **Allergies on the emergency widget**: with its switch on, they can be read on a locked iPhone. That is the only way this widget helps while the phone is locked. The phone's own medical card does it too, and helpers know it better | We build the switch, off at first. If you prefer, the widget stays a button only                                                                                     |
| 10  | **A day without opening the app** makes the next dose time go away. That is safer than an old time, but people who rarely open the app will see it often                                                                               | 24 hours for doses, 30 days for allergies                                                                                                                            |
| 11  | **A switch for Siri**: logging doses with Siri says times of doses aloud, and needs a file with them on the iPhone. Should it need one switch first, or work from the start?                                                           | One switch, off at first. "Start a check-in" and "Open my emergency card" work without one                                                                           |
| 12  | **Siri asks each time** "Did you take your 1:00 PM dose?" before it logs. One more word from the person, but no automation, wrong time or other voice can log a dose by itself                                                         | It always asks                                                                                                                                                       |
| 13  | **A watch without a passcode**: should the emergency card be allowed on it, after a clear warning?                                                                                                                                     | No, if the watch tells us that it has none                                                                                                                           |
| 14  | **The watch face** can be hours behind if the watch app is never opened. Is it still wanted if tests on a real watch show that?                                                                                                        | We leave it out then. The watch app itself stays                                                                                                                     |
| 15  | **"1 earlier to mark"** on the Android widget, below a later time of the same day. Is this wording right? "1 still to mark" could be read as one at that time                                                                          | It says "earlier", as built                                                                                                                                          |
| 16  | **"Start" on the Android check-in** goes when there is no room for it and a real piece of sky, on a low widget also with normal letters. Or should it stay there, with less sky?                                                       | It goes, as built: pressing anywhere on the widget starts a check-in                                                                                                 |

## 15. Sources for what the systems do

- Android lock-screen widgets and `not_keyguard`: [Android Developers Blog, Widgets on lock screen: FAQ](https://android-developers.googleblog.com/2025/03/widgets-on-lock-screen-faq.html). From March 2025, before phones had it, so it needs a new look. That `not_keyguard` belongs beside `home_screen`, and that Android's own list only has widgets for the home screen, come from a review that read summaries of it, not the page.
- "Allow Access When Locked" for lock-screen widgets: [Apple Platform Security, WidgetKit security](https://support.apple.com/guide/security/secbb0a1f9b4/web), and reports of it behaving differently: [Apple Developer Forums](https://developer.apple.com/forums/thread/717197).
- That a closed watch app is not reliably woken comes from answers in Apple's forums, as a review summed them up. Section 9.3 tests it.
- Sizes in points, the half hour on Android, the car and the Mac, the side button, what the systems keep of `WatchConnectivity` and WidgetKit, backups of a watch, and which iOS has which part of App Intents come from general knowledge and were not looked up for this text.

## 16. Changed after review

Two reviews on 2026-12-30: one on privacy and safety (P1 to P25), one on building (A, B, C, D).

**Doses**

- P1, P3: Siri always asks and says the time. It never picks an old open time by itself, and offers the next one only within 2 hours (5.6).
- P2: open times of yesterday stay until 4:00 AM on the watch and with Siri, and the API answers from yesterday on (4.1, 4.4, 7.4).
- P4, P5, P6: the API remembers each action's ID, and which mark it saved. Second copies, lost answers, early undos and undos after midnight are safe, and an undo can't delete the phone's own mark. This needs one migration (7.4). The gap that the first version left open is closed.
- P5: the order goes by a counter, not by a clock, and an undo that waits or fails has words (5.4, 7.1).
- P7: doses of one time are sent together, and there is a result "partly" (7.2, 5.4, 5.5, 5.6).
- P8: a renewal of the session never starts while the phone is locked, and a failed `store` is tried again (7.3).
- P9: actions outlive a session that ended by itself, for 7 days and only for the same person. The question at sign-out names the watch (4.7, 7.2).
- P10: the table has every answer of the API, a clock may be 5 minutes ahead, results stay until the watch has them, and "not sent" is told apart from "unknown" (7.2).
- P11: a time that waits says so on the widget, on Today's medications and with Siri. The watch says "As of" (4.1, 5.2, 5.4, 5.5).

**What stays behind, and what others see**

- P12: allergies leave the widget after 30 days without contact, and a lost phone or watch is in section 6, on the page and on the website.
- P13: the card goes to the watch as a file, never in the state. The copies that the systems keep are listed (4.6).
- P14: folders are kept out of backups, `turn` is also in the watch's Keychain, and the switches and `turn` stay on this device only (4.6).
- P15, A3: no more "at once" for the watch. Wipes go two ways, the switches say what is still there, and the watch app takes a waiting state in before it draws (4.7, 5.5).
- P16: native code takes an action only for the `owner` in `whose.json`, and `keep.ts` checks before each write (4.7, 7.2).
- P17, B6: the protection of the widgets is named, and time zones and the first unlock are marked [check] (4.6, 6, 8.3).
- P18, B7: on Android a time always stands with the name of its day, an alarm draws at the next change, and the words about timing are honest (5.3, 8.4).
- P19, P20: logging with Siri has a switch, off at first, and `doses.json` exists only with it. The comment in `card-copy.ts` and the privacy text change too (4.5, question 11).
- P21: with a sensitive allergy on the card no allergy is named (5.2, 7.4).
- P22: the date is also on the lock-screen rectangle (5.2).
- P23, P24: section 6 is corrected for the locked iPhone and has a column for a watch off the wrist. A watch without a passcode gets a warning, and no card if we can tell (5.5, question 13).
- P25: the next person on the phone is not told that there was a card (5.5).
- P, small ones: a clock set back counts as old, the action's own time zone is sent, and the tests are in 9.1.

**Building**

- A1: the category is `home_screen|not_keyguard`, with a second way if older phones refuse it (8.4).
- A2: build numbers are local, one for all four bundles (8.5).
- A4: one named image with Xcode 26, and phase 0 proves that JavaScript starts in the background (8.3, 12).
- A5: a profile `testflight`, and `BUILD.md` is corrected (8.5).
- B1, B2: the module handles only raw files and has a written interface for JavaScript and Swift. Shared Swift files are copied into each target (8.2, 8.6).
- B3, B4: the three target files are given in full, with icon, name and App Group, which is set before the targets are read (8.1).
- B5: the reason why the Android handler makes no request is corrected (8.4).
- B8, B9: large text on Android is decided by `fontScale`, widgets can be resized and have pictures, and the press is tested on Android 14 to 16 (5.8, 8.4).
- B10: rules for an address that comes twice, signed out, or over an open card (5.7).
- B11: the two shortcuts that open the app always say the same, so no file has to say if there is a card. Yes and No are a choice (5.6).
- B12: the private look is drawn by us, not by `privacySensitive()` (5.4, 6).
- B13: the finished Android permissions are listed and tested (8.4).
- C: phase 1 is only JavaScript, phase 4 ends with a real Android build and CI does one too, phase 0 proves more, the outbox comes just before Siri, the row in Me needs the module, and the test of the made project runs in a copy (9.1, 12).
- D: the missing files are in section 11.

**Not followed, or not in full**

- P1, logging without asking when one time is near: P3 asks for a question every time, and that is the safer of the two.
- P5, `triedAt` as the way to make undo safe, and P4, a list only on the phone: the memory of the API does both, also when the phone has lost its files. `triedAt` stays, only to tell "not sent" from "unknown".
- P9, a line for actions that were dropped because someone else signed in: nobody is told. The person who is there would learn something about the one before.
- P17, stricter protection for the widgets: only the class that opens after the first unlock. With the strictest one the widgets could show nothing on a locked phone, and that is what the person turned on.
- P18, a widget after the app was stopped in the settings: Android gives us no way to draw then. The name of the day is all that helps.
- P24, taking the card away when a passcode is removed later: the page warns, but the card stays, because the person counts on it.
- A2, full `Info.plist` files or an extra step in EAS: one local number is simpler, and there is no EAS project yet to change.
- A3, dropping the watch face now: a real watch decides (phase 11, question 14).
- A5, a fix for the `development` profile: this work doesn't need it.
- B7, no drawing by Android itself for the emergency card: followed, except for one alarm after 30 days, when the allergies must go.
- C2, an Android build in every CI run: only when something changes that can break it, because it is slow.
