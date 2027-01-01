# What to do once there is an Apple Developer account

Everything for the iPhone, its widgets, Siri and the watch is written, but **the widgets, Siri and the
watch have never run**. They need an account with Apple to get onto a real phone and watch. This is
the order. Stop at the first step that fails: each one needs the one before.

"Owner" is the person whose account it is. "Builder" is whoever works with the code.

## Part 1: the owner

1. **Join the Apple Developer Program** at <https://developer.apple.com/programs/>. It costs 99 US
   dollars a year. Choose "organization" if a company is to stand in the App Store as the seller. Apple
   then asks for the company's D-U-N-S number, and checking it can take days or weeks.
2. **Agree to the contracts.** Sign in at <https://appstoreconnect.apple.com/> and accept what Apple
   shows there. Until that is done, every upload is refused.
3. **Give the builder these three things**:
   - an invitation to App Store Connect ("Users and Access"), with the role **Admin** for the first
     build. Never your own password, and never a code that Apple sends you;
   - the **Team ID**, from the page "Membership details". It has ten letters and digits;
   - the e-mail address that people can write to for help.
4. **Have ready for the trial**: an iPhone with iOS 17 or newer, and an Apple Watch with watchOS 10 or
   newer that is paired with it. The watch needs a passcode. A second watch without one, or a while
   without the passcode, is needed once.

The rest is for the builder, until part 5.

## Part 2: one build without the new parts

This shows that the account and the signing work, before anything new can be the reason for a fault.

1. Fill in every `REPLACE_WITH_…` in `app.json` and `eas.json`, and `ios.appleTeamId` in `app.json`.
   [BUILD.md](../BUILD.md#one-time-setup) says where each one comes from.
2. In App Store Connect, create the app with the bundle ID of `app.json`, and put its number into
   `eas.json` as `ascAppId`.
3. If that bundle ID is taken, or the company wants its own: change **only** `ios.bundleIdentifier` in
   `app.json`. The IDs of the other three parts and the App Group follow from it.
4. On a branch of your own, take `./plugins/with-glance.js` out of `app.config.js`. Build for
   TestFlight (part 4) and open the app on the iPhone. Don't keep that branch.

## Part 3: identifiers, App Group and capabilities

`eas build` should make all of this when you sign in with Apple. **Nobody has tried it yet**, so look
at it under "Certificates, Identifiers & Profiles", and make by hand what is missing.

1. One **App Group**: `group.com.familia.app`.
2. Four **identifiers**, each with "App Groups" turned on and that group chosen:

   | Identifier                         | What it is         | Also needs |
   | ---------------------------------- | ------------------ | ---------- |
   | `com.familia.app`                  | the app            | HealthKit  |
   | `com.familia.app.widgets`          | the iPhone widgets |            |
   | `com.familia.app.watchkitapp`      | the watch app      |            |
   | `com.familia.app.watchkitapp.face` | the watch face     |            |

3. The widgets and the watch face ask for **Data Protection** ("protected until first user
   authentication"). If signing fails with a word about it, turn that on for these two identifiers.
4. The four profiles and the certificate: let EAS keep them. No key and no certificate goes into the
   repo.

## Part 4: the build for TestFlight

1. With all parts in place again, run in `apps/mobile`:

   ```bash
   eas build --platform ios --profile testflight
   ```

2. Before you upload, unpack the finished `.ipa` and look: the app, the widgets, the watch app and the
   watch face must be there, all with the **same version, the same build number and the same App
   Group**. Apple refuses an upload if the numbers differ.
3. Look in the log of the build: it used the Xcode image that `eas.json` names, and the files of
   `Shared.generated` were compiled for the widgets, for the watch app and for the watch face.
4. Upload it, and add yourself and the owner as testers ("Internal Testing", which needs no review):

   ```bash
   eas submit --platform ios --profile testflight
   ```

5. The app starts on the newest iOS, and the page "Widgets, watch and Siri" is in Me.
6. In the log of the phone (Console on a Mac), press something on the watch while the app on the iPhone
   is closed. **Does JavaScript start in the background and send it?** If not, all still works, but only
   the next time the app is opened. Write down which it is.

## Part 5: the trial on a real iPhone and a real watch

Use a made-up account with made-up medicines. Write down each point as "works" or what happened
instead. The words must always be true: **nothing says "saved" or "Taken" before it is in the records.**

### iPhone

- [ ] Put each of the three widgets on the home screen and the lock screen. Without a switch turned on,
      none of them says anything about health.
- [ ] Turn on each switch, then look again, also in the dark, tinted, and with the largest letters. No
      word is cut.
- [ ] Lock the phone. In the settings for Face ID, turn off "Allow Access When Locked" for widgets: now
      they show the private look.
- [ ] Put the phone on its side on a charger: the widgets can be read.
- [ ] Close the app and change the time zone in the settings. No dose time of the old zone stays.
- [ ] Say "Log a dose in FAMILIA". Siri asks first, and says "Dose logged" and never the medicine. Try it
      with the phone locked, with headphones, from an automation at a set time, and with the Action
      button: without an answer, nothing is logged.
- [ ] Sign out: all widgets are empty.

### Watch

- [ ] Open the app on the watch before anyone is signed in on the iPhone: it only says to sign in there.
- [ ] Sign in, and turn on "Doses in the watch app" on the page on the iPhone. The times come to the watch, without
      the name of a medicine.
- [ ] Mark a dose with the iPhone near: "Saving…", then "Taken", one light tap, and the iPhone shows it
      too. Press "Undo": the buttons are back.
- [ ] Mark a dose with the iPhone **locked**, then **out of reach**, then **switched off**. Each time the
      watch says that it waits for the iPhone. Later it is saved, once.
- [ ] Do a check-in, also one with questions skipped, and one that is left halfway and opened again.
- [ ] Put the wrist down on each page: only the title stays.
- [ ] Use the largest letters, and VoiceOver with closed eyes: each button says what it does.

### Emergency card on the watch

- [ ] It is not there until someone presses "Keep it on my watch" on the iPhone.
- [ ] On a watch **without a passcode** it is refused, and the page on the iPhone says so. If the watch
      doesn't tell whether it has a passcode, the card is kept: then the words on the page must be
      enough. Write down which it is.
- [ ] Send the card while the watch is **locked**. Unlock it: the card is there.
- [ ] Press the red button **only** if the made-up card has a country whose number you may call, or with
      a contact that you know. Does the button really call? Never call an emergency number for a trial.
- [ ] Sign out on the iPhone with the watch near, and open the app on the watch: the card is gone, and
      never flashes up.
- [ ] The same with the watch away, and then near. Write down when the card goes, and when the face.
- [ ] Sign out after the watch app was removed, and after the watch was unpaired: the app says at the
      next sign-in what may still be there.
- [ ] Set up a second watch from a backup of the first one: no card.

### Watch face

- [ ] Add "Next dose" in each shape: round, in a corner, as a rectangle, and as one line. Without its
      switch it only shows the sign or the name of the app.
- [ ] Turn on its switch. Press it: the doses open, also when the watch app was closed.
- [ ] Take the watch off the wrist so that it locks: the face shows nothing of the person.
- [ ] Turn the switch off while the watch app is closed. Write down how long the time stays.
- [ ] **Wear it for a week.** If the face is often empty or behind, leave the watch face out: it is
      better to have none than one that is wrong.

## Part 6: before the App Store

1. Put right what the trial found, and do the points that failed again.
2. Have someone with medical knowledge look at the emergency numbers and the words.
3. Fill in the questions about privacy and health data in App Store Connect, and write for Apple's
   review that the watch app needs the iPhone app, with a made-up account to try it.
4. Tick what was checked in [BUILD.md](../BUILD.md), and take away its words that nobody has tried it.
