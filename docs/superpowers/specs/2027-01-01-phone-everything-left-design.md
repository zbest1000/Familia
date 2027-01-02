# Everything the phone app still lacks: design

Date: 2027-01-01. For `apps/mobile`. It builds on [the phone design](2026-12-29-phone-design.md), [widgets, watch and Siri](2026-12-30-widgets-watch-siri-design.md) and [the app lock](2027-01-01-app-lock-design.md).

Marks: **[read]** was read in this repository or in the package named. **[check]** is an assumption that only a build or a real phone can prove. Nobody has run anything of this yet.

## 1. What is left

The pages and the API calls of the website were compared with those of the phone. The website calls 95 methods of `@familia/sdk` that the phone never calls, found by comparing the names in both **[read]**. They belong to the items below, or to what only a browser does (signing in with a cookie, signing up).

| #   | Item                                                      | What the phone has today                                                                                        | Decision                       | Package |
| --- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------- |
| 1   | Family: see, create, join, invite, manage                 | One page with a button to the website                                                                           | Build                          | B       |
| 2   | Family: sharing, tree, relations, blocks, alerts          | Nothing                                                                                                         | Build                          | C       |
| 3   | Teen accounts, and the page of a teen who waits           | A row and a page that open the website                                                                          | Build                          | D       |
| 4   | Summary for a doctor (PDF), with `leftOut`, `nameByHand`  | No page at all, only a row that opens the website                                                               | Build                          | E       |
| 5   | Show your doctor, and what a doctor wrote                 | A row that opens the website                                                                                    | Build                          | E       |
| 6   | Connected health systems, and checking imported records   | A row, and three buttons that open the website                                                                  | Build, except signing in there | E       |
| 7   | Dose times and refills                                    | Shown, set on the website                                                                                       | Build                          | A       |
| 8   | Signing out another device                                | A list to look at                                                                                               | Build                          | A       |
| 9   | Withdrawing an agreement, and reading the texts           | A list to look at                                                                                               | Build                          | A       |
| 10  | Photos of an insurance card                               | Shown, added on the website                                                                                     | Build                          | A       |
| 11  | Email for a reminder, and the time zone of reminders      | Says to go to the website                                                                                       | Build                          | A       |
| 12  | "Finish setting up"                                       | The row is there. It can't be closed, and the card "one of your answers has ended" is missing                   | Build the two that are missing | A       |
| 13  | The message that some records were marked sensitive       | Nothing                                                                                                         | Build                          | A       |
| 14  | Planned reminders move to a new Android phone             | They do, without the person having signed in there                                                              | Stop it                        | A       |
| 15  | Press effect of buttons is square on Android              | A view doesn't cut off its own ripple                                                                           | Repair                         | A       |
| 16  | Watch: the third row is slightly cut at 40 mm             | The first page has three rows of 44 and more                                                                    | Tighten                        | A       |
| 17  | The lab's own mark ("High", "Low")                        | **Done.** `resultInRow` has it in the list and in the rows below the chart, the record page shows it as a field | Nothing                        |         |
| 18  | Activity log                                              | **Done.** All, by me, days, older ones                                                                          | Nothing                        |         |
| 19  | Wallet card, signing up, starting a connection, web links | On the website                                                                                                  | Left out, see section 9        |         |

**No change of the API or the database is needed.** If a builder finds that one is, they stop and say so, and don't invent a route.

Five packages, one after the other: **A** groundwork and small pages, **B** family core, **C** family sharing and the rest of family, **D** teen accounts, **E** doctor and health systems. Each leaves the app whole: what a later package brings keeps its way to the website until then.

## 2. Rules for all packages

### 2.1 Look

One app. Everything comes from `src/ui`, and no screen writes a colour, a size or a weight.

- A page has one lead and at most one dark button (`main`). `second` stands below or beside it, `quiet` is a way on, `danger` is only in a sheet that asks.
- White page, sky only on tabs. People have **no pictures and no initials in circles**: a name in `h3` and a quiet line below it. No hearts, no illustrations, no colour for a family.
- A list is `Rows` with `Row`. What is for some people is a `Fold`. A question that can't be undone is an `AskSheet`. What has just worked is `notice` or `Saved`. What went wrong stands where it happened (`Problem`), never only as a notice.
- Forms: `useForm`, `SaveFoot`, `SavedAlready`. What was typed stays in memory until it is saved or they sign out.
- Loading: `useLoad` and `WhenLoaded`. An empty page says what to do next (`Empty`).
- Every page works at 200 % text on 360 by 640 dp, with a screen reader, and with reduced motion. Each target is 48 dp or more. A button whose visible word is short ("Remove") has the whole name for a screen reader (`family.removeFor`).
- After a change, the screen reader goes to what changed. Nothing relies on colour alone.

### 2.2 Words

Website keys are reused **as they are**. Where a website text speaks of a browser, a tab, a download or a page to reload, the phone has a key of its own, listed with each page below. New keys go into `packages/copy/src/features/phone-family.ts` (B and C), `phone-teen.ts` (D), `phone-doctor.ts` (E), and for A into the file of their group (`phone-acct`, `phone-day`, `phone-care`, `phone-help`). Wire a new file in `en.ts` like `phoneHelp`. Remove keys that nothing uses any more.

No text praises, hurries or makes someone feel guilty. None says what a value means.

### 2.3 Privacy

1. **The lock.** Every new page is a route of `MainNavigator`, so `LockGate` stands in front of it. No new page is opened from anywhere else. The only exception is the page of a waiting teen (D), which has no health data and where a PIN is asked only if there is one, as for every account that isn't ready.
2. **Nothing is shared by default.** No box is ticked beforehand, no "share all", no reminder to share.
3. **Nothing new is kept on the phone.** No family, person, link, code, PDF or choice goes to `expo-secure-store`, to widgets, the watch or Siri. They are in memory and go at sign-out. Use `onAuthChange` or `atSignOut` for what lives outside of a screen.
4. **Secrets of a link** (family, guardian, doctor) are never in a route, a route's params, an error text, a log or a notice. They live in the state of the one screen that shows or opens them.
5. **Blocks give no hint.** A person whose `age` is null while their `state` is `member` may have blocked this person. The app shows the name and nothing else: no "blocked", no "no age known", no disabled button, no explanation. It offers no relation, alert or sharing with them. Only who `listBlocks` names is called blocked, and only to the one who blocked.
6. **The app says what it knows.** After a lost answer it says that it doesn't know, loads again, and never claims that something stopped being shared.
7. **`me.familyEnabled`** false: no way leads to a family page, and the pages themselves show `join.notAvailable`.
8. **Errands.** Around each call that leaves the app (camera permission, share sheet, picking a photo) stands `errand(…)`. `useErrand(true)` is only for a page where people fetch something from another app and come back, such as a code from an email. **Corrected after the review:** a page that _shows_ a code or a link, as for a doctor, does not use it. The usual time of the lock holds there, or whoever picks up the phone would find both.

### 2.4 How to add screens

Each screen is a `Feature` or in `more` of one. Screens that belong to the Family tab are in `src/features/family.ts` with `place: []`: they get a route and no row in a list. A test fails if two have the same route.

Words and rules that the website has in `apps/web/src/lib` and the phone needs too are **moved**, not copied: pure functions without React go to `packages/records/src` (the website imports them from there, and its tests stay green). Each package names which.

### 2.5 Tests

Test first wherever there is behaviour. With `show`, `press`, `words` of `tests/helpers.tsx`, one file for each area (`family.test.tsx`, `family-sharing.test.tsx`, `teen.test.tsx`, `doctor.test.tsx`, …). Each new route is in the list that `features.test.tsx` checks. For each page test at least: loading, empty, failed with "Try again", the thing works, the thing is refused, and the answer is lost (`mayHaveWorked`). Names in tests are invented.

For each package run `pnpm --filter @familia/mobile typecheck`, `lint` and `test`, `pnpm --filter @familia/copy test`, `pnpm format:check` and `pnpm check:repo`, and once at the end the whole `turbo` run. Where website files moved, also the tests of the website.

The owner wants to see how it looks. Each package ends with pictures of its new pages in the usual state, at 100 % and one at 200 %, with invented people, outside of the repository.

## 3. Package A: groundwork and small pages

### A1. Press effect (item 15)

Today `Button` is one `Pressable` with the radius, `overflow: "hidden"` and `android_ripple`. On Android the ripple is drawn by the background of that very view, which the view does not clip.

Build one small part in `src/ui/Press.tsx`: an outer `View` with the radius and `overflow: "hidden"`, and the `Pressable` in it.

- **Outer**: what places it in its parent (`alignSelf`, `flex`, margins, `maxWidth`, `width`, `style` of the caller), radius, `overflow`.
- **Inner**: padding, minimum height, `flexDirection`, ground, edge, all accessibility props, `onPress`, the ripple.
- The ground and the edge stay on the inner one with the same radius, so that an iPhone looks as today.

Use it in `Button` and `RoundButton`, and for the check-in card in `PlaceScreens`. Look at the other ripples (`Cells`, `Row`, `Fold`, `TimeRow`, `care-parts`, `DosesCard`) and wrap those that have round corners and no clipping parent. `PinPad` is right already. The `quiet` look has no radius and needs no wrap.

Tests: a button of each look has a parent with its radius and `overflow: "hidden"`. A `style` with `alignSelf` lands outside. The ones that stand in `Buttons` and in a sheet keep their width. **[check]** on an emulator, pressed and held.

### A2. Reminders stay on the old phone (item 14)

`allowBackup` is off, but since Android 12 that no longer stops a transfer from one phone to another. The rules that `expo-secure-store` adds even **include** all shared preferences except its own **[read]**, and `expo-notifications` keeps the planned reminders there (`expo.modules.notifications.SharedPreferencesNotificationsStore`) **[read]**. So a new phone can show reminders of someone who never signed in on it.

- `app.json`: `["expo-secure-store", { "configureAndroidBackup": false }]`.
- New `plugins/with-no-transfer.js`. It writes `res/xml/no_transfer.xml` with `<data-extraction-rules>`, and in both `<cloud-backup>` and `<device-transfer>` one `<exclude domain="…" path="." />` for each of `root`, `file`, `database`, `sharedpref`, `external`, `device_root`, `device_file`, `device_database`, `device_sharedpref`. It writes `res/xml/no_backup.xml` with the same excludes for Android 11 and older. It sets `android:dataExtractionRules` and `android:fullBackupContent`. `allowBackup` stays false.
- Nothing is moved on purpose: on the new phone people sign in, and `refresh()` plans the reminders anew from the API.
- README: one line beside "Whatever a feature keeps on the phone". In the fold "What this phone can't do" a line for Android, `reminders.phone.keeps.newPhone`: "On a new phone, sign in once. Your reminders are then planned there."

Tests: as `settings.test.mjs` does with `compileModsAsync`, the manifest has both attributes, the files exclude every domain and include none, and `allowBackup` is false. **[check]** of a real transfer: nobody can do this here.

### A3. Home (items 12 and 13)

- **Finish setting up**: the row stays. Below it stands a `quiet` button `home.setUp.dismiss` ("Don't show this again"). It calls `api.changeHealthProfile({ dismissPrompt: true })`. Then the row goes, and a notice says `home.setUp.dismissed`. If it fails: `home.setUp.dismissFailed` below the row, and the row stays.
- **An answer has ended**: if `profile.endedAnswers` is not empty, a `Note` at the place of `Ways` with `home.ended` and a `second` button `home.endedLink`, which opens the health questions. It names no question and no record.
- **Sensitive records**: if `me.sensitiveNoticeAt` is not null, a `Note` on Home with `sensitive.notice`, a `second` button `sensitive.noticeLink` to Records, and `quiet` "Close" (`phone.ui.close`). Both call `api.endSensitiveNotice()`. As on the website, closing works at once, also if the call fails: it comes again the next time.

Order on Home from the top, each only if there is something: what is there today, then these notes, then the ways. Never more than these three notes, and no number on a tab.

Tests: each is there when it should be, not for an account where it isn't, goes after the press, and comes back after a failure as said.

### A4. Dose times and refills (item 7)

New screen `DoseTimes` with `{ id }`, in `more` of the doses feature. Title `doses.set.title`, lead: the name of the medication as `shownIn` has it (a sensitive one as everywhere else on the phone). `readTimes`, `readRefill`, `timesFormOf` and `refillFormOf` move from `apps/web/src/lib/doses/form.ts` to `packages/records`, with their tests, and return the `id` of the field as now.

```
  <  Dose times
  Ibuprofen 200 mg
  Every day at 8:00 AM and 8:00 PM

  When do you take it?            doses.set.when
  (o) At set times                OneChoice: doses.set.kind.*
  ( ) Every few hours
  ( ) Only when I need it

  Time 1   [ 8:00 AM ]            typed, as in the reminder form
           Remove
  Time 2   [ 8:00 PM ]
           Remove
  + Add a time

  On which days                   ManyChoices, all chosen at first
  [ Save ]                        doses.set.save
  Remove these times              AskSheet before it

  Refill                          Part: doses.set.refill
  ...                             doses.set.refill.*
```

- Two forms with two `SaveFoot`s would be two dark buttons. So the page has only the times, and a `Row` "Refill" (with what is set as its note) leads to `DoseRefill` with the same `{ id }`.
- The time is entered with the part that the reminder form has. Days, hours between doses and the first dose as on the website. Words: `doses.set.*`.
- Removing asks first with an `AskSheet`: title new `phone.doses.remove.title` "Remove these dose times?", text `phone.doses.remove.does` "Nothing more is planned for it. What you marked stays." The button is `doses.set.remove`.
- After saving: back, with a notice of `doses.set.saved`. `onSaved` plans the reminders and brings widgets up to date by itself.
- Ways to it: each medication in "Mine" on Today's medications becomes a `Row` that opens it. With only one medication and no times, the button `phone.doses.set` opens it. With several and no times, the card says to press one below (`phone.doses.set.choose`): all of them are in the open list right under it, so there is no page only to choose from. A medication that is over: `doses.set.gone`.
- `phone.doses.set.about` and the hints that say "on the website" change or go.

Tests: what is sent for each kind, each mistake at its field, keeping what was typed, removing, a refill by date and by amount, and that no widget file has a name of a medication (the test that exists stays green).

### A5. Devices (item 8)

The list stays. Each other device gets a compact `second` button `action.signOut` beside it, for a screen reader `sessions.signOutDevice`. An `AskSheet` asks: new `phone.devices.ask` "Sign out {device}?", with new `phone.devices.ask.does` "It has to sign in again. What it has already on its screen or in a widget can stay until it next has a connection." Yes `action.signOut`, no `action.cancel`. Then `api.revokeSession(id)`, a notice `sessions.signedOut`, and the list loads again. 404: `sessions.changed`. This phone has no button: signing out is in Me and removes what the phone keeps. `sessions.widgets` stands at the end. The button to the website and `phone.devices.website` go.

### A6. Privacy (item 9)

- Each agreement is a `Part` with its title, the day, a `Row` "Read “{title}”" (new `phone.agree.read`), and how it ends. Everything about one text is in one place, as on the website; a list first and then a part for each would say each title twice. The row opens the new screen `AgreedText` with `{ kind, version? }`: `LEGAL[kind].title` and its paragraphs as `Text`, with what `/legal/[kind]` of the website says above a draft. The text is in the app, so it can be read without a connection. Package B, D and E use the same screen for what must be agreed to, without `version`. With the version that someone agreed to, it says if that was another text (`phone.agree.otherText`).
- `health_data` and `family_name_age` end with a `quiet` button `privacy.withdraw`. An `AskSheet` with the text of the website: `WITHDRAWING` with `WITHDRAWING_ENDS_FAMILIES`, or `WITHDRAWING_NAME_AND_AGE`, and `privacy.withdraw.proposed` where the website has it. Yes `privacy.withdraw.yes` (`danger`), no `privacy.withdraw.no`. The text must be seen whole, so the sheet scrolls and its buttons stay.
- After `withdrawHealthData` the account is no longer ready: the app closes every page of the account at once (`askAnew`, also without a connection), asks for its state again and shows the page that exists for that. What was loaded leaves the memory. After `withdrawNameAndAge` it says `privacy.leftFamilies` and the families are gone.
- The terms can't be withdrawn here. Say what the website says, with the way to support.

### A7. Photos of an insurance card (item 10)

In the plan form, in place of the text and the button to the website: for each side a row `insurance.photo.label.front` / `.back` with "Take a photo" and "Choose a photo" (the parts and words of adding a document, `picked.ts`), a small preview, and `insurance.photo.takeOff`. Below it `insurance.photos.hint`.

- An iPhone gives a photo from its library as HEIC, which a plan can't have. So the picker is asked for the compatible form, which is a JPEG.
- The photo is uploaded when the plan is saved, as on the website: `kind: "insurance"`, title `insurance.photo.title.*`, `sensitivity: "sensitive"`, `read: "no"`. Its ID then goes with the plan. A second try doesn't upload it again. JPEG, PNG or WebP only, otherwise `insurance.photo.wrongType`.
- It is made clean and small by the code that documents use, and the copy in the cache is thrown away after saving, when it is taken off, on leaving the form, and at sign-out.
- Also for a new plan: nothing has to be saved first. `phone.insurance.photos` and `phone.help.photosLater` go.
- The plan changed elsewhere, or the photo is gone: as on the website (`insurance.changedElsewhere`, `insurance.photo.gone`).

### A8. Reminders (item 11)

- In each reminder that can come by email, a switch `reminders.email`, for a screen reader `reminders.email.label`. For one of their own it is in its form, for the automatic ones below the row while it is on. Off until they turn it on. The hint is what the website says about it: that an email doesn't show their own text. `reminders.phone.byEmail` becomes "This one comes by email too."
- If `all.timeZone` is not that of the phone: a `Note` with new `phone.care.zone` "Reminder emails go by the time in {zone}." and `reminders.zone.other` (the phone itself goes by its own clock, so only the emails are meant), and a `second` button `reminders.zone.change`, then `reminders.zone.changed`. With the same zone, nothing is shown.

### A9. Watch at 40 mm (item 16)

`FirstPage` in `targets/watch/WatchApp.swift` has three rows with 6 between them, each at least 44 high and with a second line about 53. On a 40 mm watch (197 points high, less the title) the third one is cut a little. The page scrolls, so nothing is lost.

Change only the space: 4 between the rows, and in `RowButton` 6 above and below the words in place of 8. The least height of 44 stays, and no letter gets smaller. With larger letters it still scrolls. Nothing else was found open about the layout of widgets in the documents.

Without a Mac this can't be seen. The builder says so, and adds the picture at 40 mm to the list in `docs/iphone-simulator-build-notes.md` under "Not seen yet".

## 4. Package B: family, the core

### B1. Groundwork

- **Reading a link.** `src/lib/our-link.ts`: `readLink(text, "/join" | "/guardian")` gives `{ token }` or `{ problem }`, by the rules of `apps/web/src/lib/join-link.ts`: http or https, the **origin of our own website** (export it from `lib/website.ts`), the exact path, and after `#` exactly 43 letters of `A-Za-z0-9_-`. Any other text is refused without opening it and without repeating it. Problems for a family: `join.notALink`, `join.otherSite`, `join.notAFamilyLink`, `join.cutOff`, `join.noLink`.
- **`src/ui/ScanOrPaste.tsx`**, used here and in D. First a `main` button `join.scan`, below it a field `join.paste` with a `second` button `join.openLink`. Pressing the first asks the phone for the camera, and never before.

```
  [ Scan a code ]
  or
  Link to the family
  [                         ]
  [ Open the link ]

  While it scans:
  +-------------------------+
  |                         |
  |        ( camera )       |   square, radius 16, a white frame in the middle
  |                         |
  +-------------------------+
  Point the camera at the code.
  [ Stop the camera ]
```

- **The camera without Google's reader.** `expo-camera` 57.0.6 brings `com.google.mlkit:barcode-scanning` and `play-services-code-scanner` on Android **[read]**. Google's own documents say of ML Kit that it reports on its use, which is from knowledge and was not looked up **[check]**. The app promises no trackers, so it must not be in the app: config plugin `["expo-camera", { "barcodeScannerEnabled": false, "recordAudioAndroid": false, "microphonePermission": false, "cameraPermission": … }]` **[read]**.
  - **Corrected while building:** that switch alone does nothing on Android. The package comes ready-made, with Google's reader inside, and the switch only counts where it is compiled. So `package.json` of the app also has `expo.autolinking.android.buildFromSource: ["expo-camera"]`, a small plugin `withoutMlKit` removes the line that asks Google Play for the reader, and `tools/android-permissions.mjs` fails in CI if the finished app has any of it.
  - iPhone: `onBarcodeScanned` with `barcodeTypes: ["qr"]`, which Apple's own camera system reads. That it still works with the switch off is **[check]**.
  - Android: a small picture about every 400 ms with `takePictureAsync` (`pictureSize` 640x480, low `quality`, `shutterSound: false`; **corrected:** no `base64`, the app reads the file itself, so the picture is not in memory twice), read on the phone with `jsqr` 1.4.0, which the website uses already, after `jpeg-js`. Each picture is deleted from the cache at once, and the folder is in `throwAwayAll` too. One look at a time, and the pause grows if the phone is slow.
  - If that is too slow on the emulator (more than 2 seconds for a code that fills a third of the picture), stop and say so. Do not turn Google's reader on.
- It stops when a code is found, on "Stop the camera", when the app goes to the back, when the screen loses the focus, and when the app locks. Nothing of the picture is kept or sent.
- No camera, refused, or failed: new `phone.join.cameraRefused` "The app isn't allowed to use the camera. You can allow it in your phone's settings, or paste the link.", with a button to the settings (`reminders.phone.off.open`), `join.cameraFailed`, `join.cameraStopped`. (`join.noCamera` is only for the website: on a phone the camera either opens or fails, and `join.cameraFailed` says that.) Pasting always works.
- `permission.camera` must say that it also reads codes: "{app} uses your camera to scan medical documents like lab reports, and codes that people show you." Update `settings.test.mjs` and `tools/android-permissions.mjs` if what the app asks for changes: it may not ask for the microphone.
- **Sharing a link**: `Share.share` of React Native inside `errand`, as the emergency code does. The sheet of the phone has "Copy" itself, so no package for the clipboard is added. The link is also there as text that can be selected.
- **Why it failed**: move the map of `apps/web/src/lib/why-no-family.ts` to a place both can use.

### B2. The Family tab

```
  (sky) Family
  A family is a group of people who see each other's name and age ...   family.intro

  New in your families                 family.news.title, only if there is something
  +--------------------------------+
  | Someone asked to join Rivera.  |   each with its button
  | [ Open the family ]            |
  +--------------------------------+

  Your families                        family.yours
  | Rivera                      >  |   note: family.one.youManage
  | The Okafors                 >  |   note: family.managedBy
  [ Create a family ] [ Join a family ]

  Families you asked to join           family.asked.title
  | Lindqvist                      |   family.asked.until, button: Take back

  | What I share                >  |   C
  | What others share with you  >  |   C
```

- No family yet: `Empty` with `family.empty`, `main` "Create a family" and `second` "Join a family". With a family both are `second` and stand side by side. With 10 families both go, and `family.tooMany` stands there.
- Taking back a request: `AskSheet` with `family.asked.cancel.title`, `.does`, `.keep`, then `family.asked.cancelled`.
- **People an invite connected you with** (`proposedFamilies`): a part `family.proposed.title` with agree (box `family.agree`, text to read) and decline (`AskSheet`). All `family.proposed.*`. In place of `family.proposed.textChanged` new `phone.agree.changed` "This text has changed. Update the app to read the new one, then try again."
- **News**, here as one `Note` each: unread alerts, open requests, offers, notices, in the order of `apps/web/src/lib/family-news.tsx`. An urgent alert comes first and never says what it is about. On Home one `Note` with at most two lines and a way to the tab. With three or more the second line is new `phone.family.news.more` "And {count} more.", so that none is left out without a word. `family.news.read` marks a notice as seen with `markNoticeSeen`. Alerts open `Inbox`. **Corrected with C:** before it they opened the website's `/inbox`.
- **Corrected with C:** the two rows at the end open `FamilyShared` and `FamilySharing`. Until then they opened the website.

### B3. Create a family (`FamilyNew`)

Title `family.new.title`, intro `family.new.intro`, field `family.new.name`, a `Checkbox` `family.agree` with `family.new.whoSees` above it and a row to read the text, foot `family.new.create`. It calls `createFamily(name, { family_name_age: LEGAL.family_name_age.version }, draftId)`, then `createFamilyLink(id)`, and goes to the page of the family, where the link is open. If only the link fails, the family is there and the page says `family.link.makeFailed`. Lost answer: `family.new.unsure`. The box is empty at first. Already agreed or not, they are asked each time, as on the website.

### B4. Join a family (`FamilyJoin`)

One screen with three states in its own memory, and nothing in the route.

1. `join.how`, then `ScanOrPaste`.
2. `previewFamily(token)`:

```
  <  Join a family
  Rivera                              h1, the lead
  Ana manages this family.            join.managedBy
  4 people are in it.

  [ note ] Someone you blocked is in this family.     only if the API says so
  Ana sees your name and age, and then decides. ...   join.whoSees
  | Read "Your name and age in a family"          > |
  [ ] I agree that this family sees my name and age
  [ Ask to join ]
  Not now
```

3. `join.waiting` and `join.waiting.next`, or `join.member` with `join.openFamily`.

`join.someoneYouBlocked` with `.still`. `wasMember` shows `WAS_MEMBER_NOTE`. A family of the same name and manager that they are in already: `join.sameName` with the way to it. Errors: `join.notWorking`, `join.declined`, `family.full`, `join.failed`, `join.unsure`. Leaving the screen forgets the token.

### B5. One family (`FamilyOne`, `{ id }`)

The header has the name of the family. Its ID in the params is random and allowed.

```
  <
  Rivera
  You manage this family.
  People here see your name and age, and nothing of your health records ...

  [ Ana asks you to take over ]       family.offer.*, if there is an offer

  Asking to join                      family.requests.*, only for the manager
  | Theo Lindqvist, 41 years old     |
  | [ Approve ] [ Decline ]          |

  People
  | Theo Rivera                   >  |   41 years old
  | Mia Rivera                    >  |   15 years old
  | Jo Rivera is no longer in this family. |

  Invite people                       family.link.title, only for the manager
  [ Make a link ]

  Manage the family                   Fold
  | Hand over                     >  |
  | Close this family                |
```

- **A person** opens `FamilyPerson` with `{ familyId, userId }`. B builds: name, age, `family.remove` for the manager, and new `phone.family.person.gone` "This person is not in this family any more." C adds the rest. Nobody is removed from the list itself: it would be too close to opening.
- Left people: one quiet line, no arrow, for the days that the API lists them.
- **Link**: with a link the page shows the QR code, the date, `action.share` (`main` there only if the page has no other), the link as text, and quiet `family.link.big`, `family.link.replace`, `family.link.end`. "Show the code large" is a page of its own, white, with the code as wide as the phone, the name of the family and "Close". It stays bright only as far as the phone is. Replacing and ending ask first.
- **Requests**: approving asks nothing, as they can remove again. Declining asks nothing either, as on the website. Each says what became of it. `iBlockedThem` shows `family.requests.youBlocked`.
- **Hand over**: screen `FamilyHandOver` with one choice among members with an age, then `AskSheet` `family.handOver.title`. While it waits: `family.handOver.waiting` and `family.takeBack`. New `phone.family.handOver.choose` "Choose who you want to ask." if nobody was chosen, and `phone.family.handOver.nobody` "There is nobody here you can ask right now.", which gives no reason, because the reason can be a block.
- **Leave**, for everyone else: `quiet` at the very end, `AskSheet` with `family.leave.does` (`FAMILY_LIMITS.leftDays`). The manager reads `family.leave.handOverFirst` if others are there.
- **Close**: `AskSheet`, `danger`.
- Not in it any more, or no longer the manager: `family.one.gone`, `family.one.notAnyMore`, `family.one.notManager`, with `family.one.back`. Nothing of the family stays in sight.
- Notices about this family are marked as seen when they were shown.

### B6. Tests

Reading links: each wrong kind, another site, a longer path, a token that is too short, `http` in development. The texts never contain what was pasted. Scanner: asks for the camera only after the press, stops on each of the ways above, deletes each picture. Create: nothing without the box, one family after a lost answer. Join: token not in the params or a notice, all answers. One family: a member sees no link, no requests and no "Remove". A member without an age looks like one with an age that has nothing else, and the page has no word about it. Manager: each action asks as said, and what is refused. `familyEnabled` false: no tab, no news, no way. All pages lie behind the lock (one test that walks over all routes of `family.ts` with a locked app).

## 5. Package C: family sharing and the rest of family

Move `apps/web/src/lib/sharing/words.ts` (`kindsInWords`, `notesInWords`, `recordsInWords`, `cardInWords`) to `packages/records`, with the words of scores, symptoms and measurements that it needs, or give it those as arguments.

### C1. What I share (`FamilySharing`)

```
  <  What I share
  Nobody in your families sees your health records until you choose it here. ...

  Everyone in a family
  | Rivera                        >  |  You share nothing with this family.
  One person
  | Theo Rivera                   >  |  Theo sees none of your records.
  | Mia Rivera                    >  |  Mia sees: Allergies and Medications. Without your notes.

  Who looked                          the newest 10
  | Theo looked at: Allergies        |  2 January at 9:10 AM
  Show older ones

  Stop sharing everything             only if something is shared
```

- A family opens `ShareWithFamily` (`{ familyId }`), a person `ShareWithPerson` (`{ userId }`). Each shows first what is so now, and the form behind "Choose". **Corrected:** that is the `main` button, because it is the one thing to do there. Nothing opens from choices that may be old: the form loads them anew.
- **The form**: `ManyChoices` with the nine kinds and their hints, none ticked that isn't shared today. Then `sharing.form.notes` as a separate box, off. Foot `action.save`. Above it, in words, who it is for: `sharing.family.who`, with the names. Exactly those names are sent, so that someone who joined meanwhile isn't included.
- **Sensitive records**, only for one person: a `Fold` that is closed, with `sharing.form.sensitive.about`. Its content is loaded only on `sharing.form.sensitive.show`, because that is written in the log. Each has its own box, off. With a newly chosen one, the box `sharing.form.sensitive.sure` must be ticked. If one changed meanwhile: `sharing.form.changed`, it isn't chosen any more, and nothing was saved.
- New members: `sharing.family.new` with `sharing.family.include`.
- **See what Theo sees** (`sharing.person.preview`): a page of its own (`SharePreview`, `{ userId }`) with the parts of C2, filled with `previewShared`.
- `sharing.person.asFamily` and **stop everything** ask first. Afterwards `sharing.stop.done`. Lost answer: `sharing.unsure` / `sharing.stop.unsure` with `sharing.lookAgain`, and no form until it has loaded.
- `sharing.never` and `sharing.takeBack` stand at the end of the page.

### C2. What others share with you (`FamilyShared`, then `SharedFrom` `{ userId }`)

A list of people with the kinds they share. A person's page has `shared.from.about` and `shared.from.keep` at the top, then one closed `Fold` for each kind. **Opening one fetches it and is written in their log**, so nothing is fetched beforehand, and not again by coming back to the app: after the lock or from the back it is closed. Closing forgets it. Nobody can press further into a record, save it or share it. `shared.gone` and `shared.empty` are two different things and neither says that the person has none. An emergency card has its own parts, and a phone number there can be called with `CallNumber`.

### C3. One person (`FamilyPerson`, more)

```
  Theo Rivera
  41 years old

  What is Theo to you?                family.related
  | Brother                       >  |  Only Theo can see this answer.
  Theo said what you are to them: Brother.   [ Theo is to me: Brother ]

  | What Theo shares with you     >  |
  | What I share with Theo        >  |
  | Send an alert                 >  |
  (switch) Alerts from Theo

  Block Theo                          quiet, at the end
  Remove Theo                         quiet, only for the manager
```

- Relation: `FamilyRelated`, one choice from the list of the website and "No answer", then the question about blood with `family.blood.hint`. It is optional, and none is chosen beforehand.
- Alerts: a `Switch` with the new name `phone.family.alertsFrom` "Alerts from {name}". After it `family.mute.isOn` or `.isOff`.
- **Block**: `AskSheet` with `block.does` and the three `block.limit.*`, a `Fold` `block.limits` with `BLOCK_LIMITS`, and `block.yes` as `danger`. Then back to the family, `block.done`. Nothing tells the other person, and the app doesn't suggest to tell them.
- A person without an age: only the name, and "Remove" for the manager. So they can't be blocked from the phone, as they can on the website. One that they blocked: `family.person.blocked` and the way to the list of blocks.

### C4. Tree (`FamilyTree`, `{ familyId }`)

From a row `familyTree.open` on the page of a family. By `familyTree()` of `@familia/domain`, as the website: one part `familyTree.tree`, in which each group of a generation has its name (**corrected:** a generation can hold several groups, such as parents and aunts), people as small white cards in rows that wrap, in the middle a card "You" with the ink edge. A card opens the page of the person. A short thin line joins the generations (**corrected:** in `edge`, as `hairline` was too faint alone). No branches between single people: the tree never says whose child or parent someone is. Below: `familyTree.others`, and `familyTree.unplaced` with a way to say what they are. Two answers that don't fit: `familyTree.clash` in a `Note` below the cards of the group, with a way to change the answer, seen only by this person. With large text it is a list. A screen reader hears each group with its name, then the people.

### C5. Blocks, notes, alerts

- **Blocking people** (`Blocked`), from a row at the end of the Family tab: `blocked.*`, `blocked.undo` asks first.
- **Private notes** (`family.notes.*`): a part on the tab, only if there are any.
- **Send an alert** (`AlertNew`, perhaps with `{ userId }`): kind, topic, who (members with an age whom they haven't blocked), nobody chosen beforehand except the one they came from. `family.alert.whatTheySee`, `family.alert.howItArrives`. For `hereditary_risk` also `family.alert.hereditary`. For `emergency` `family.alert.phoneInstead` stands **above** the button. The same draft ID for the very same answers, for 10 minutes, as on the website. The form of the phone keeps an ID while answers change, and the API would take a changed alert for a repeat, so `useForm` has `onlySame` for this. Too many: the text of the API and `family.alert.leaveOut`.
- **Inbox** (`Inbox`): `inbox.*`, unread ones first as the API gives them, "Mark as read" for each. Opening the page marks nothing. The news on the tab leads here, and Home leads to the tab.
- **News** on the tab and Home: now also for these.
- Remove the last links to `/family…` and `/inbox` from `WebsitePage`, and `family.onPhone`.

### C6. Tests

The ones of the website for the same rules are the model. Nothing ticked at first. Names sent are names shown. Sensitive ones are fetched only on the press, and saving without "sure" is stopped. A kind is fetched once per opening, and never by loading again, coming back or unlocking. What was opened is gone after locking. Person without an age: no relation, sharing, alert or hint. Blocks: only own ones. Tree: no name of another person's relation. Emergency: the sentence about phoning is read before the button. Lost answers.

## 6. Package D: teen accounts

- **`Guardian`** (`teen.mine.title`), in Me in place of the row to the website. Notices first (`teen.notice.*`, `teen.notice.seen`).
  - For a teen: `teen.mine.guardian` with name, relation and since when, what they see, when they last opened the card, `teen.mine.guardian.ends` and `.until`. There is no button to end it: only the guardian can, and the text says where to find help.
  - For an adult: each teen as a card: name and age, since when, `teen.mine.teen.sees`, what the teen chose to share (`teen.mine.teen.shares`, with the way to C2), a `second` button `teen.mine.card` and `quiet` `teen.mine.end`.
  - **The card** opens only on the press, with `teen.mine.card.logged` above the button. It is shown in `CardFrame` and `CardView`, never kept on the phone, never in a widget, and is closed after the lock or when they leave.
  - Ending: `AskSheet` with all of `teen.mine.end.does` and `.again`, `danger`.
  - Nothing there: `teen.mine.none`, `teen.mine.none.how`, and for adults a `main` button, new `phone.teen.open` "Scan a code or paste a link".
- **`GuardianConfirm`**: `ScanOrPaste` with words of its own, as those of `join.*` speak of a family: `phone.teen.how` "Ask the teen for the link or code that they made for you. You can scan the code here, or paste the link.", `phone.teen.paste` "Link from the teen", `phone.teen.notALink` "This isn't a link from a teen. Ask them for the link that they made for you." Then as `apps/web/src/lib/teen/confirm.tsx`: who asks, what you'll see, what they'll see, until when, `teen.notReviewed`, the relation (none chosen), the box `teen.confirm.statement`, `teen.confirm.yes`. In place of `teen.confirm.textChanged` use `phone.agree.changed`. Afterwards `teen.confirm.done` and the page of teens.
  - Someone who isn't an adult sees no way to this screen, and the API refuses them anyway.
- **Waiting teen**: `AccountNotReadyScreen` with `needs_guardian` becomes a page of its own, `GuardianWait`, without going to the website: `teen.wait.title`, `.why`, what they'll see (`teen.wait.sees*`), then the link (`teen.link.*`) with the QR code, share, large, replace, end. "Check again" (`teen.wait.check`, `teen.wait.notYet`). Below: notices, `teen.wait.families` if there are any, the way to support, signing out. Also, where the account state allows it, Privacy and Devices. The link and the code are the same part as in B5, with other words.
  - It asks again by itself when the app comes back to the front, as now. Nothing about health is loaded there.
- Under 13 nothing changes: nobody can sign up, and nothing in the app says that they can. Texts about age come from the API's rules.
- News for Home: `teen.notice.open` with the way to the page.
- On the emergency card of a teen: `teen.emergency.guardianSees`, if it isn't there.

Corrected while it was built:

- The waiting page has a small stack of its own (`WaitNavigator`), as the code as wide as the phone, Privacy and Devices need one. It has routes only for what the API answers for an account in this state. A page that takes `useMe` fails there, so that no health page can be added by mistake.
- Signing in with a second step isn't offered there: that page is also about the lock of this app, which begins once the account is ready. It is still on the website.
- `AskFirst` asks before ending, as everywhere else, and not `AskSheet`. A lost answer says that nobody knows, and not that it failed.
- The one link part for both is `LinkWithCode`.
- New texts beyond those above: `phone.teen.otherSite` (the one of `join.*` speaks of a family), `phone.teen.adultsOnly`, `phone.teen.card.closes`, and `phone.teen.families`, as the page is called "What you agreed to" on the phone and not "Privacy choices".
- `teen.emergency.guardianSees` was there already.

Tests: a teen sees no way to confirm and no button to end it. The card of a teen is fetched only on the press, once, and is gone after locking. The token is in no param. Nothing is sent without relation and box. Each answer of `guardianProblem`. The waiting page makes no health request, shows the link, and goes on by itself once confirmed. Words for those without a name.

## 7. Package E: doctor and health systems

### E1. Summary for a doctor (`Packet`)

In place of the row `packet`. Also from the card of the next visit on Home (`home.nextVisit.packet`).

```
  <  Doctor packet                      the title that the area has today
  A summary of your records and health answers, to print or send to a doctor. ...

  Reason / specialty (optional)
  [                       ]
  What goes in                        all on, as on the website
  [x] Allergies   [x] Medications ...
  (!) Without your allergies, ...     packet.noAllergies, if left out

  > Sensitive items                   Fold, closed. packet.sensitive.about
      [ ] ...                         each one off
  2 sensitive items are left out. ...
  Some of your records ... nobody has checked them. ...    packet.unchecked
  Your name has letters that the PDF can't show. ...       packet.nameByHand

  [ Generate PDF ]
```

- The rules of the website move to `packages/records`: which items are wanted, and what `leftOut` is. **What is sent must be what was on the page**: `{ reason, sections, includeSensitive, leftOut, nameByHand }`. `leftOut` has each sensitive item that isn't chosen and whose part is on, and each unchecked record (`kind` other than `answer`) whose part is on by `PACKET_SECTION_OF`. `nameByHand` is that of the choices that were shown. It is what makes the API refuse if something changed: `packet.choiceChanged`, then the choices load again and what was chosen and still exists stays.
- Opening the page is written in the log, as on the website: that is when the list with the sensitive ones is loaded.
- `withFreshAuth` around it. Then the PDF is written to a folder of its own in the cache (`Summary`), and `expo-sharing` (~57.0.27) opens the sheet of the phone inside `errand`. From there people print, save or send it.
- The page then says new `phone.packet.made` "Your PDF is ready.", or with something left out `phone.packet.madeIncomplete` "Your PDF is ready. It says that it may not be complete.", with `second` `phone.packet.share` "Share or print it" and `phone.packet.about` "You decide where it goes. This app deletes its own copy when you leave this page." In place of `packet.tooMany`: `phone.packet.tooMany` "You've made many PDFs in a short time. Try again in {minutes} minutes."
- **The copy** is deleted on leaving the page, before a new one, at sign-out and at the start of the app (`throwAwayAll`). It is never deleted right after the sheet closes: on Android the other app may still be reading it **[check]**. Its name is `packet.fileName`, without the name of the person.
- No sharing possible on this phone: say `phone.packet.cantShare` "This phone can't share files. You can make the PDF on the website.", with the button.
- Problems: `packet.unprintable…`, `packet.tooLarge`, `packet.oneAtATime`, `packet.failed`.

### E2. Show your doctor (`Doctor`, `DoctorNew`, `DoctorReady`, `DoctorNotes`)

- **List**: `doctor.intro`, `main` `doctor.new`, a row `doctor.inbox` with how many wait, `doctor.shares` with until when and how often opened, `doctor.share.show`, `doctor.share.end` (asks), and a `Fold` `doctor.shares.past`. With 5 open: `doctor.new.tooMany` in place of the button.
- **New**: parts, **none chosen**, `doctor.new.neverIn`, `doctor.new.alwaysIn`, sensitive ones in a closed `Fold` and off, `doctor.new.unchecked`, how long (`DOCTOR_SHARE_TIMES`, as the website begins), `doctor.new.warning` above `doctor.new.make`. Fresh check.
- **Ready**: the QR code, `doctor.ready.code` with the 6 digits in `number`, read one by one by a screen reader (`doctorCodeInWords`), `doctor.ready.code.about`, the link with "Share". **The share sheet gets only the link, never the code.** Both are only on this screen. **Corrected after the review:** no `useErrand(true)` here. Only `errand` around the share sheet excuses a moment away. `DoctorReady` gets only the ID of the share and asks for the link and the code itself: nothing secret is in a route. A new one shows them on the page that made it. Showing it again needs the fresh check.
- **Notes**: `doctor.inbox.*`, to check and checked. Each with who typed it (`doctor.inbox.from`, always "not verified"), add or keep, dismiss (asks). A note that looks sensitive has its switch on, as on the website. Added: `doctor.note.see` opens the record on the phone. `rowsOf`, `textsOf` of `apps/web/src/lib/doctor/words.ts` move to `packages/records`.
- **A record that a doctor wrote**: on its page a `Fact` `doctor.record.by`, as `written-by.tsx`, only for those with the source `clinician_reported`.

### E3. Health systems (`Connect`, `RecordsToCheck`, `RecordToCheck`)

- **Connections**: what is connected, "Is this you?" (`connect.person.*`), bring in and look for new ones, what came in, disconnect (asks). `connect.*`. Move the words of the result to `packages/records` if they are pure.
- **Starting** one, or signing in again, opens `/records/connect` of the website: the hospital sends people back to an address of the website. New `phone.connect.start` "This opens our website in your browser. You may need to sign in there first. Connect it there, then come back here." It names no system, because the button opens the list of the website and not that system. The list loads again when the app comes back to the front. Nothing available: `connect.none`. Teens: `teen.connect.off`.
- **To check**: a list, sensitive ones only by their kind. One: what we understood beside what they sent, with what is doubtful marked by words (`connect.one.doubt`) and a thicker edge, `main` `connect.one.yes`, `second` `connect.one.change` (the record form), `quiet` `connect.one.remove` (asks). Then the next one. All of them are on one page, which changes from one to the next, so "back" goes to the list. The buttons of the next one can't be pressed for the first moment: the website has `Settled` for that, because it stands in the same place. There is no "yes to all".
- `connect.one.yes` sends `record.updatedAt`, so that nobody confirms what they haven't seen. Changed or withdrawn meanwhile: as on the website.
- The three buttons that open the website (record page, emergency page, Records) go here. The emergency card only ever has checked records, and that stays so.

### E4. Tests

Packet: for each part off and each sensitive one chosen or not, exactly the right `leftOut`, with the same cases as the website. `nameByHand` is sent. Changed choices load again. The file is deleted in each of the four cases and not right after sharing. Its name says nothing. Doctor: nothing chosen at first, the code is never in what is shared, gone after leaving, the fresh check, each refusal. Notes: sensitive on, dismissed asks. Check: old `updatedAt` refused, sensitive only by kind, a quick second press doesn't confirm the next record. Areas: **no area opens the website by itself any more**, and a test pins the list of pages that the app still opens there.

## 8. At the end of E

- `areas.ts` has no area without a feature. `WebsitePage` has only `/signup` and `/setup/account`, `/home` (agreeing again after an agreement was taken back), `/records/connect`, and `/packet` for a phone that can't share files. `website-pages.test.mjs` stays green.
- README: "Not on the phone" has only what is left out. New: the scanner and why Google's reader is off, the cache folders, what `place: []` is for.
- `BUILD.md`: `expo-camera` and `expo-sharing` need a new build of the app. An update over the air is not enough.

## 9. Left out, and why

| What                                                                                 | Why                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Signing up and finishing an account on the phone                                     | The API lets only browsers sign up, with a cookie. It would need new routes for phones, and a plan for apps that still have an older text to agree to. A question for the owner. The button stays as it is   |
| Links that open the app by themselves (`/join`, `/guardian`)                         | Needs the real web address, the Apple team and the key of the Android app, and files on that website. Scanning and pasting in the app do the same. The phone's own camera opens the website, which works too |
| Agreeing again after taking an agreement back                                        | It is part of finishing an account, which is on the website                                                                                                                                                  |
| Starting a connection with a hospital inside the app                                 | The hospital sends people back to an address of the website. Inside the app it would need the links above and a new agreement with each system                                                               |
| A card for Google Wallet or Apple Wallet                                             | Needs accounts and certificates that aren't there. Without them the website shows nothing either, so nobody could see whether it works                                                                       |
| Notifications when something happens in a family                                     | The app gets nothing pushed on purpose, and no server of Google or Apple is part of it. It shows news when it is opened, and the API sends its emails                                                        |
| Family on widgets, the watch or Siri                                                 | Names and alerts of others don't belong on a lock screen                                                                                                                                                     |
| The pages for doctors (`/d`), strangers (`/e`, `/sos`) and the undo link of an email | They are for people without the app                                                                                                                                                                          |
| Asking for a family while signing up (`/setup/family`)                               | Part of signing up. The Family tab does the same afterwards                                                                                                                                                  |
| Dark mode, photos of people, chats, location                                         | Never asked for here, and partly ruled out in the phone design                                                                                                                                               |

## 10. Questions for the owner

Each has a default, so that building goes on.

1. Should people be able to **sign up in the app**? Default: on the website, as now. It is new work in the API.
2. What is the **real web address**, and who has the Apple and Google accounts? Default: no links that open the app.
3. **Who checks the rules for teens** and the texts that people agree to? They are still marked as drafts. Default: the note "A lawyer hasn't checked them yet" stays.
4. Who can try it on a **real iPhone, Android phone and 40 mm watch**? The camera, the share sheet, the move to a new phone and the watch can't be proven without them.

## 11. What was looked at for this, and what was not

Read: all screens, features and `src/ui` of the phone that are named here, the pages and `lib` of the website for family, sharing, teens, alerts, doctor, packet, connections, doses, sessions, privacy and insurance, the SDK, the controllers of the API for families, sharing, guardians and alerts, and the Android and plugin files of `expo-camera` 57.0.6, `expo-sharing` 57.0.27, `expo-secure-store` 57 and `expo-notifications` 57. The two first were downloaded to look at and are not in the project.

Not done: nothing was built, run or drawn. The sketches are not pictures. No test ran for this text. How long it takes an Android phone to read a code in JavaScript is a guess, and so is that iPhones read codes with the switch off. No person has reviewed this text.
