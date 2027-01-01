# @familia/mobile

The phone app: React Native through Expo (SDK 57), TypeScript and React Navigation. It has no analytics or crash reporting package.

- Runs on Android and on iPhone from this one code base.
- Works: signing in, with the second step for people who turned it on; the five places of the website (Home, Records, Add, Family, Me); and these areas:
  - `src/features/records.ts`: conditions, medications, allergies, vaccines and visits (list, detail, add, change, remove), and documents (list, open, upload from the camera, the photos or the files). The fields and rules of a record come from `@familia/records`, which the website uses too.
  - `src/features/check-in.ts` and `daily.ts`: check-ins, doses and measurements.
  - `src/features/cycle.ts`: the period calendar and "Week by week".
  - `src/features/me.ts`: the profile, the health answers, checkups, the emergency card and the second sign-in step, and under Records the care team, insurance, lab results and the timeline.
  - `src/features/health-apps.ts`: numbers from Apple Health and Health Connect (see [below](#health-apps)).
  - `src/features/reminders.ts`: reminders, which the phone shows itself.
- Not on the phone: connecting a health system, the doctor packet, showing a doctor what you choose, teen accounts and family. Privacy choices, devices and the activity log can only be read, and dose times, refills and photos of insurance cards are set on the website. Records, Add and Me list every area that the website has. An area without a screen on the phone opens its page on the website, and its row says so.
- Others can see Home, so it names no medicine, no condition and no doctor. It shows at what times something is due and how much is marked, with the sun at now, and never what it is (`src/lib/home-day.ts`). `SHOW_TIMES_ON_HOME` in `screens/doses/DosesCard.tsx` turns the times off: then it only says how many are left. If something can't be loaded, Home says so in its place, except for the calendar and "Week by week", which would tell that they are on.
- A page writes its title itself, once. The header has the arrow back, and the title of the route only after the one of the page has moved away. The name of a record never gets there (`Page` in `src/navigation/MainNavigator.tsx`). With large text or on a low screen the bar with the places is flat, and otherwise it floats over the page (`PlacesBar.tsx`).
- `KnowsMyHealth` (`src/lib/my-health.tsx`) loads the lists of records once for Home and Records.
- Accounts are made and finished on the website. "New here? Create an account" opens its sign-up in the browser. Someone whose account is not ready, or not any more, gets a screen that says what to do in place of the five places (`src/lib/account.ts`). The app asks for the state of the account when it starts, when it comes back to the front, and when the API answers `account_not_ready`. The kept emergency card can be opened from each of these pages.
- Family shows only if the API says `familyEnabled` (`GET /users/me`).
- The app's name and the texts of the permission questions come from `@familia/copy`, through `app.config.js`. Everything else is in `app.json`. Build the packages before you run any `expo` or `eas` command.
- The API's address is `EXPO_PUBLIC_API_BASE_URL`, or else `extra.apiBaseUrl` in `app.json`. That is `http://localhost:3000`, which the iOS simulator can reach. In an Android emulator the app uses `10.0.2.2` in place of `localhost`, by itself (`src/lib/address.ts`). A real phone needs the address of your computer in the same network.
- The website's address is `EXPO_PUBLIC_WEB_BASE_URL`, and the one for help is `EXPO_PUBLIC_SUPPORT_EMAIL`. In development they default to `extra` in `app.json`. For anything else all three must be set to real ones, and the API's and the website's must be https: the examples in `eas.json` are refused. `EXPO_PUBLIC_ENV` says which it is: `development`, `preview` or `production`. Only `pnpm start` works without it.
- An access token that is too old is renewed by `src/lib/api.ts`, which then sends the request again. A screen never has to.
- A file for an upload is a copy in the cache of the app (`src/records/picked.ts`). It is deleted after the upload, when the person takes it back, when they sign out, and when the app starts (`keepNoCopies`, called by `RootNavigator`). Before an image is uploaded, `src/records/clean-image.ts` takes out what it says besides the picture, such as where it was taken. A PDF is uploaded as it is. Before Android 10 the app offers no camera, because taking a photo would need the shared storage, which the app never asks for.
- A document opens in the browser of the phone, which may save a copy in its downloads. The app can't delete that copy, so it says so next to the button.
- The period calendar and "Week by week" are in `src/screens/cycle` and `src/screens/pregnancy`. On Home there is nothing of them unless the person turned that on.
- Records: `src/records/groups.ts` says which fields of a form are open and which are folded. A field that no group names is open, so none is lost. `about.ts` decides the one tag, the line and the marks of a record, for its row and for its page. `OnePage.tsx` is the page of one record or document. It covers a sensitive one and keeps Hide in reach.
- The day: `src/screens/check-ins` and `src/screens/doses` have the check-in with its saved page, past check-ins, today's medications by time with a line at now, and past doses as folds. Home uses `useToday` too.
- Another result of the same lab test opens with `push`, not `go.to`, so that Back leads to the one before.
- What is sensitive among the health questions and the checkups is covered until the person asks for it, and again when they leave the app: use `useWhenLeft` of `src/screens/me/care-parts.tsx`. Covered checkups stand in one place, so that a group never tells their status.
- The switch of a kind of health number is on only while the phone allows it. A reminder in the list is a `TimeRow`: its time always stands directly below its name.
- The list of insurance plans has only the end of each member ID. The whole number is loaded when someone presses the eye, and is covered again when they leave the app.
- Every field where people type goes through `Input` of `src/ui`, and never straight to the `TextInput` of React Native. On an iPhone that one mixes up what someone types fast: see the comment there. A test looks for it.
- Signing in: a code has 8 digits or 12 letters and digits, so the keyboard has letters and no text says how long it is. A code that arrives in the field all at once is sent by itself; one that is typed is not.
- What no doctor has reviewed yet is only for the test version. The API says whether it is one: `useMe().testersOnly`. Show it with its source and "Not yet reviewed by a doctor.", and nowhere else.
- Never show what a sensitive record says (`isSensitive` in `@familia/domain`): someone else may see the screen.
- Reminders are shown by the phone itself (`expo-notifications`, local ones only). The API says which come next (`getReminderPlan`), and `src/lib/reminders/keep.ts` plans them: when the app opens, after each request that saved something, and never more than 64, which is what an iPhone keeps. A notification never says what a reminder is about. `withoutPush` in `app.config.js` takes out what the package needs for messages from the servers of Google and Apple. All of them go when the person signs out.
- An iPhone moves the reminders to another time zone by itself. On Android `native/ZoneChangedReceiver.kt` does so while the app is closed, and `followZone` when it is opened, also without a connection. The receiver uses classes of `expo-notifications` that are not documented, so build the app and look at it again when that package changes.
- Checkups and visits are planned up to a year ahead, and the others 14 days. The last notification asks to open the app. If nothing comes again and again, one is added for that where the plan ends.
- Whatever a feature keeps on the phone goes when the person signs out or the session ends, in one place: `src/lib/at-sign-out.ts`. It is told whether they signed out or the session only ended. Today that is the lock (its PIN, its count of wrong tries and its quick way), the copy of the emergency card, the planned reminders, what widgets show, and what is turned on for health apps. A feature that keeps something new calls `atSignOut` beside the code that keeps it. If something can't be removed, the next start tries again before it shows anything.
- Tokens for signing in are kept with `expo-secure-store`. If some of them can't be removed after signing out, the next start does not use them, and removes them before it shows anything.
- An iPhone lets the app read and write `expo-secure-store` only while it is unlocked, but the app can run while it is locked. So `bootstrapSession` can say "cantRead", which is not the same as nobody: `RootNavigator` then removes nothing, and reads again when the app comes to the front or the phone is unlocked. A token is renewed only if a test value can be kept first. What could not be kept is kept at one of the same two moments by `storeAgain`.
- Colors and spacing come from `@familia/tokens`.
- The daily things are on the phone too: past check-ins with a summary, today's doses and past ones, and measurements with a chart (`src/features/daily.ts`). Dose times and refills are still set on the website.
- The only health data that the app keeps is a copy of the emergency card, which opens without a connection, and also without the PIN. What the lock keeps (see [The lock](#the-lock)) is no health data. It is in `expo-secure-store` (`src/lib/me/card-copy.ts`), only after the person asks for it, and goes when they sign out or the session ends. `KeepsCardCopy` (`src/lib/me/follow-card.ts`) brings it up to date when the app starts and when it comes back to the front. The emergency card has one look, `CardView`: on its page, in the preview, beside its code and as the copy on the phone. `CallNumber` comes first on the page, and nothing but the title may stand above it.
- What no doctor has reviewed, such as the emergency numbers, is only in builds with `EXPO_PUBLIC_ENV` set to `development` or `preview` (`src/lib/me/test-version.ts`). For the checkups the API decides.

## Local

```bash
pnpm --filter "@familia/mobile^..." build
pnpm android # or: pnpm ios
```

That makes the app and installs it on the emulator or on a phone at the cable, which needs Android Studio, or Xcode on a Mac. After that `pnpm start` is enough, until a package with native code or `app.json` changes. **The app does not run in Expo Go**: it reads the health app of the phone, for which Expo Go has no code.

To make an app that can be installed, see [BUILD.md](BUILD.md).

## The lock

Everyone who is signed in makes a PIN of 6 digits before they see a page with health data. The app asks for it at each start, and when it was away for a minute or longer. People can choose at once, 1 minute or 5 minutes, and turn on Face ID, Touch ID or the fingerprint or face of an Android phone. Nobody can turn the lock off. The design, with what it does not protect against: [2027-01-01-app-lock-design.md](../../docs/superpowers/specs/2027-01-01-app-lock-design.md).

- **Where it sits.** `LockGate` (`src/navigation`) stands in place of the navigator. While the app is locked, the pages are not hidden below it: they are never made. The workers that bring widgets, the watch, Siri and the reminders up to date are in `Workers.tsx`, beside the gate, and go on. They show nothing.
- **Only three functions can open it**: `tryPin`, `tryQuick` and `makePin` in `src/lib/lock/lock.ts`. Whatever goes wrong in there, it stays locked. Don't add a fourth, and never ask only the phone whether a face was right: what opens the app is a secret that the phone gives only after a face or finger that was saved when the person turned this on.
- **What the phone keeps**, in `expo-secure-store`, and only through `src/lib/lock/kept.ts`. Only the first one can come along in a backup to another phone: that is how the app notices there that the PIN is gone.

  | Key                  | What                                                                                    |
  | -------------------- | --------------------------------------------------------------------------------------- |
  | `familia.lock.has`   | Whose PIN there should be. So a PIN that is gone is noticed, and signs out              |
  | `familia.lock.pin`   | A slow hash of the PIN (scrypt) with its salt, and the SHA-256 of the quick secret      |
  | `familia.lock.tries` | How many wrong tries there were, and when the last one was, by the time since the start |
  | `familia.lock.grace` | After how long it asks again                                                            |
  | `familia.lock.quick` | The quick secret, behind a face or a finger                                             |

- **Wrong tries.** From the third on people wait: 30 seconds, then longer, up to an hour. A try is counted before it is checked, and no wait gets shorter by setting the clock, closing the app or restarting the phone. The tenth signs out, and everything that the app keeps on the phone goes. "Forgot your PIN?" does the same, after asking.
- **What is pressed outside**, such as a widget, a link, Siri or a reminder, waits and opens its page after unlocking. Only the kept copy of the emergency card opens without the PIN.
- **A page that sends people away** for a moment, such as to the camera, a question of the phone or a share sheet, puts `errand(…)` of `src/lib/lock/away.ts` around that call. A page with something that is nowhere else, while people look up a code in another app, calls `useErrand(true)`. Then the app waits at least 5 minutes before it asks for the PIN.
- **The list of recent apps** shows a cover and not the page: `modules/lock` (Swift and Kotlin) and `plugins/with-cover.js`. On Android 12 and older nobody can take a screenshot of the app, because those phones can't leave only that picture out.
- **Notices.** `Notices` is inside of the gate, so none lies over the lock page. One that comes while the app is locked waits.
- **In a test** that opens the whole app, call `keepPin(kept)` before it and `unlock(root())` after it, both from `tests/unlock.ts`.
- **The iPhone Simulator** doesn't really ask for a face: Features, Face ID, Enrolled, and then Matching Face. Use a real phone to be sure. Neither was tried so far.

## Widgets, watch and Siri

The [design](../../docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md) has the whole plan. Android has its widgets. Those of the iPhone, Siri's shortcuts, the watch app and the watch face are written. All of it compiles and its tests pass on a Mac, and the widgets, the watch app and the shortcuts ran in the Simulator with made-up data ([what was seen, and what not](docs/iphone-simulator-build-notes.md#widgets-watch-and-siri-2027-01-01)). **None of it has run on a real phone or watch.** What to do once there is an Apple Developer account is in [docs/apple-account-steps.md](docs/apple-account-steps.md). The row in Me that leads to the page is only there if the app has the native part (`src/features/glance.ts`).

- `src/lib/glance/keep.ts` writes what they show and wipes it. Other people see them, so everything about health is off until the person turns it on, and nothing ever has the name of a medicine. The shape of the files is in `packages/domain/src/glance.ts`, with examples in `packages/domain/fixtures/glance` that the types in Swift are tested with too. A new field needs a new version.
- `src/widgets` draws the three widgets of Android, with `react-native-android-widget`. That makes a picture out of a tree of its own parts: no hooks, nothing of React Native, and one name for a screen reader that says all of it. A picture may stay for hours longer than it should, so **each time has the name of its day beside it**, never "today". Android doesn't say if words fit, so `fit.ts` reckons it: nothing may ever be cut off. The sky of the check-in is made in `sky-picture.ts`, for any size. **A wide or high `svg` needs its own `width` and `height`**: without them the library makes a square of it, and Android puts that in the middle.
- `src/widgets/draw.android.tsx` reads only what `keep.ts` has written. Android also starts it while the app is closed, with the same `index.js`, so it never asks the API and never looks who is signed in. It draws after each change of what is kept, when Android asks (about every half hour), in another time zone, and at the next moment at which something changes (`next-change.ts`): an inexact alarm in `modules/glance/android`, which needs no permission. The phone makes one picture after the other. So at sign-out the widgets that showed something go first, one that looks the same on a dark phone is made only once, and nothing is drawn twice: a new drawing removes the pictures of the one before, also while the home screen still loads them.
- A file for one kind of phone needs **the same extension** as the one beside it for the others. So `draw.tsx` is a `.tsx` without any JSX: Metro looks for every `.ts` before any `.tsx`, and beside a `draw.ts` it never finds `draw.android.tsx`. `tests/split-files.test.mjs` looks at the names, and CI looks at the finished bundle with `tools/split-files.mjs`.
- `plugins/with-glance.js` adds the widgets to the Android project. Run `expo prebuild` in `apps/mobile`: the library writes its files into the folder that the command runs in. The library lets any app ask for the picture of a widget, because the home screen is another app; only its random name of 32 bytes keeps others out, so look at that again before you update it.
- `src/lib/glance/outbox.ts` sends what was pressed on the watch or said to Siri, which the native part keeps as one file each. An action stays until the API has said what became of it, for at most 7 days, and only for the person who made it: for anyone else it is dropped, and nobody is told. The API remembers its ID, so sending it again changes nothing. What became of it is in `settled.json`, for at most 8 days. While nobody is signed in, or the account can't be used, `dropOld` in `kept-actions.ts` keeps the same limits: only what the same person is told later stays. `SentNotes` says on Today's medications and on the check-in what still waits and what was not saved. Nothing says "saved" before the API has.
- `modules/glance` is the interface of the native part: `ios` in Swift, `android` in Kotlin. In a test, use `vi.mock("expo", () => import("./glance-module"))`: `tests/glance-module.ts` is an iPhone that has it.
- Widgets and Siri open one of three addresses: `familia://check-in`, `familia://card` and `familia://doses` (`src/navigation/open-from.ts`). Any app can open them too, so they have no values and never save anything.
- Each press opens its page once. On Android, `getInitialURL` can't be used for that: after Android has ended the app in the background it still gives the address of an older press, and the new press comes before JavaScript runs. So `plugins/with-glance.js` changes `MainActivity`: a window that is made again lets go of its old address, and a new one is kept in its intent until `takeAddress` of `modules/glance` takes it.

### The parts in Swift

| Folder               | What it is                                                                                                  | Goes into                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `targets/widgets`    | the widgets of the iPhone, from iOS 17                                                                      | `FamiliaWidgets`                    |
| `targets/watch`      | the watch app, from watchOS 10                                                                              | `FamiliaWatch`                      |
| `targets/watchface`  | what a watch face shows                                                                                     | `FamiliaFace`, inside the watch app |
| `native/ios/shared`  | the types and rules of `packages/domain/src/glance.ts`, the words, and the look (`Ink.swift`, `Look.swift`) | the three above, and the app itself |
| `native/ios/*.swift` | Siri's shortcuts, and the card below what Siri says                                                         | the app itself                      |
| `modules/glance/ios` | the kept files, the way to the watch, and what JavaScript calls                                             | the app itself, as a pod of its own |

- **A new Swift file** for one target goes into its folder in `targets`, and nothing else has to change: Xcode takes the whole folder. One that several need goes into `native/ios/shared`, and then `expo prebuild` copies it. The app itself compiles that folder too and starts at iOS 16.4, so what needs more goes into `Look.swift`, which only the targets get, or behind `#available`. What draws and needs no more is in `Ink.swift`. A new file for the app alone goes beside `FamiliaShortcuts.swift`.
- Never change what is in `targets/*/Shared.generated`: each prebuild makes it again.
- `plugins/with-glance.js` makes the targets with `@bacons/apple-targets`. The library stopped when it ran a second time over the same project, so we changed it in `patches/`. After an update, make that change again if `tests/glance-build.test.mjs` fails.
- The bundle IDs and the App Group all come from `ios.bundleIdentifier` in `app.json`. Write none of them anywhere else: in Swift the group is `AppGroup.id`.
- The pod can't see the types in `native/ios/shared`. It moves whole files, and reads only six fields of an action.
- The words come from `packages/copy`. After a change of one: `node tools/glance-words.mjs` in the top folder. Swift has no words of its own.
- **Rules are the same on both sides**: `packages/domain/fixtures/glance` has example files and cases that the tests in TypeScript and in Swift both read. Change a rule in both, and its cases once. What needs only Foundation is tested without an iPhone, on a Mac or on Linux with Swift:

  ```bash
  swift test --package-path apps/mobile
  ```

- **The widgets of the iPhone**: `DoseWords.swift` and `WidgetWords.swift` decide what each says and when it changes, with tests. `targets/widgets` only draws that. `Previews.swift` there has every state for the canvas of Xcode. Without room, `ViewThatFits` takes the next smaller layout: the note goes first, then the label, and a time or an allergy is never cut. Where iOS asks for nothing private (`redactionReasons`), they show the private look. Nobody knows yet if iOS draws them anew by itself in another time zone, so they look again after 6 hours.
- **Siri**: `FamiliaShortcuts.swift` has the three shortcuts. They run in the app itself, so only one process ever uses the session. `SiriWords.swift` decides what Siri asks and says, with tests. "Log a dose" needs its switch on the page, and always asks with the time before it logs. It keeps the action with `GlanceStore`, `outbox.ts` sends it, and "Dose logged" is only said once `outbox.ts` tells that it is saved. After 8 seconds without an answer, Siri says that it is kept if nothing was sent, and otherwise that it doesn't know. The other two hand one of the three addresses to `GlanceStore.open`, which keeps it until JavaScript listens (`opened`). Apple reads titles and phrases from the code, so they stand there as they are, and `tests/glance-siri.test.mjs` compares them with `packages/copy`. If the switch is on but its times could never be loaded, there is no file yet, and Siri says to turn it on.
- **The watch**: the phone sends a state with a number that only goes up, and the card as a file of its own. `src/lib/glance/for-watch.ts` makes them, and `watch.ts` beside it knows what the watch has said. What was turned off or signed out only counts as gone once the watch says so, because a closed watch app is not surely woken. Until then the page and the next sign-in say that something may still be there.
- On the watch, `WatchStore.swift` keeps the files and takes a state only if it is newer, and `WatchWords.swift` decides what each page says, both with tests. `targets/watch/PhoneLink.swift` is the connection, and the views only draw. Each press is kept in a file first, then queued, and sent at once if the phone is in reach. It is not dropped before the phone says what became of it, and given up after 7 days. The card is refused without a passcode. `turn` is in the Keychain of the watch: files from a backup of another watch don't match it, and go before anything is drawn.
- The icons and the sky in Swift come from `src/ui/Icon.tsx` and `src/ui/Sky.tsx`. After a change of one: `node tools/glance-shapes.mjs` in the top folder.
- `tests/glance-build.test.mjs` runs prebuild in a copy and looks at the project that it makes. It needs no Mac, and it can't say if Xcode builds it.

## Health apps

Me has "Health apps and devices". There a person turns on, one by one, what the app may read from Apple Health (iPhone) or Health Connect (Android). It only reads.

- `src/lib/health-source.ts` is the one interface for both. `native-health.ios.ts` uses `@kingstinct/react-native-healthkit`, and `native-health.android.ts` uses `react-native-health-connect`. Everything else gets `null` (`native-health.ts`). Import a library for a phone only in the file for that phone: the other phone can't load it.
- `src/lib/health-sync.ts` sends what is new to the API when the app opens or comes back to the front, at most every 15 minutes, and never in the background. What is on, and how far each kind was read, is in `expo-secure-store` until the person signs out: after that each kind has to be turned on again. The numbers are not kept on the phone.
- Steps, sleep, heart rate and blood oxygen become one number for each day (`src/lib/health-days.ts`), or the lowest and the highest. The API replaces a day that is sent again, so the last days are always read again: a watch may be late. A day without data is left out, and is not 0. Weights and blood pressures go to the measurements, once each, by the ID that the health app gave them.
- Apple does not say if a person refused. The screen explains that, and never claims that a kind is allowed.
- `plugins/with-health-connect.js` adds what Health Connect needs in the Android project. It asks for Android 8 or newer, and Health Connect can open `/legal/health_data` of the website from its own question.
- In a test, use `vi.mock("../src/lib/native-health", () => import("./health-source"))`. `tests/health-source.ts` is a health app without a phone.

## Add a feature

One file and one line. The navigator, the lists and their tests read the rest from there.

1. Write its screens in `src/screens/<feature>/`, from the parts below.
2. Describe it in `src/features/<feature>.ts`:

   ```ts
   import { MeasurementsScreen } from "../screens/measurements/MeasurementsScreen";
   import { MeasurementForm } from "../screens/measurements/MeasurementForm";

   import type { Feature } from "./types";

   export const measurements: Feature = {
     key: "measurements", // of src/features/areas.ts: takes the place of the row to the website
     place: "records", // "home", "records", "add" or "me", or a list of them
     title: "measurements.title", // a key of @familia/copy, on the row and above the screen
     about: "measurements.about", // below the name on a row whose area `explains` itself (optional for a key of areas.ts)
     route: "Measurements", // for go.to, and the only one in the app
     screen: MeasurementsScreen,
     more: [
       {
         route: "MeasurementForm",
         title: "measurements.edit",
         screen: MeasurementForm,
       },
     ],
   };

   export const addMeasurement: Feature = {
     key: "measurements",
     place: "add",
     title: "measurements.add.short",
     route: "AddMeasurement",
     screen: MeasurementForm,
   };
   ```

3. Add one line at the end of `src/features/all.ts`:

   ```ts
   export { addMeasurement, measurements } from "./measurements";
   ```

- `params` opens the screen with something, so that one component can serve several features: `params: { kind: "allergies" }`. Give each of them a `route` of its own, also with the same `screen`. The title above the screen and the `params` then belong to the feature that was opened, also after `go.to("Allergies")`. A test fails if two screens have the same route.
- `HomeCard` is a component for Home. It shows nothing (`null`) while it loads, if that failed, or if there is nothing to say, and names nothing that is sensitive.
- A key that is not in `areas.ts` gets a new row at the end, with its `about` and the icon of `kind` if there is one. In `areas.ts` the areas stand in groups with a title, and only one that `explains` itself has a text below its name.
- A screen reads what it was opened with from `route.params`: `function One({ route }: ScreenProps<{ id: string }>)`. `ScreenProps` is a type from `src/features/types.ts`. Don't import `src/features` itself into a screen: it imports the screens.
- Another screen: `const go = useGo()` from `src/navigation/go.ts`, then `go.to("MeasurementForm", { id })`, `go.back()` or `go.to("Records")`, which closes the screens that are over the five places.

## The parts of a screen

All from `src/ui`:

| Part                                                     | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Screen`                                                 | The frame: scrolls, and keeps clear of the bars of the phone and of the keyboard. `head`: `page` has the title, `compact` is for a form, with `own` the page writes a `Heading level={1}` itself, and `none` has none. `intro` is the first text, `action` stands beside the title (`Add`), and `foot` stays at the lower edge (`SaveFoot`, or a `Foot`). `resetOn` for steps: when it changes, the page begins at the top. `refresh={list.refresh}` lets people pull it down. `parts` for a page of `Part`s. |
| `useLoad(load, otherwise?)`                              | `{ data, failed, reload }`. Loads again when the person comes back to the screen or to the app. Without a connection the old `data` stays. If the API refuses, such as after someone stopped sharing or a record was deleted, `data` is null again. `otherwise` says what could not be loaded.                                                                                                                                                                                                                |
| `WhenLoaded of={…}`                                      | Quiet shapes after 300 ms, what went wrong with "Try again", or `children(data)`. If loading again fails, the old data stays, with a line that it may be old. There are also `Loading`, `LoadFailed` and `Empty` (when there is nothing, and we know that; give it the `kind`).                                                                                                                                                                                                                               |
| `useForm({ name, start, check, save, … })`               | `{ values, set, busy, isChanged, problem, problemOf, savedAlready, submit, discard }`. Keeps what was typed while the person looks at other screens, in memory only, until it is saved or they sign out. `save(values, { draftId, draftTry })` sends it. For a new record also give `update(id, values)`, which changes the one that was saved before although its answer was lost.                                                                                                                           |
| `SaveFoot form={form} label="…"`                         | The end of a form, as `foot` of the `Screen`. If a field is wrong, the page goes to it: give the field the same `name` as in `check`, and a `Fold` around it `holds={["name"]}`. Also put `<SavedAlready form={form} />` last in the page: if the form was saved before and says something else now, it asks whether to change that one or to add another. `SaveButton` does both inside a page, and with `look="second"` where the page has its main button already. `useSave` is for a button of your own.  |
| `TextField`, `OneChoice`, `ManyChoices`                  | Fields with a label, a hint and their `problem`. `next` is the `name` of the field that Return goes to, `big` is for a number that is measured, with its `unit`, `accessibilityLabel` says more where several fields have the same label, and `isName` is for names, which the phone must not correct. Nothing is chosen for the person, and one answer can be taken back unless it is `needed`.                                                                                                              |
| `Filters`, `Scale`, `Switch`, `Checkbox`                 | `Filters` changes what a list shows. `Scale` is 0 or 1 to 10, with words at both ends. A `Switch` works at once, and a `Checkbox` is an answer that is sent later.                                                                                                                                                                                                                                                                                                                                            |
| `DateField`                                              | A typed date (`DateParts` of `@familia/domain`), of which only a part may be known, in the order of the person's country. `quick` offers today and yesterday. Check it with `whyWrongDate(value, { needsDay })`. Send `toPartialDate(value)` or `wholeDay(value)`.                                                                                                                                                                                                                                            |
| `Button`, `Buttons`, `Add`, `RoundButton`                | `look`: `main` (one on a page), `second`, `light` (on a dark ground), `quiet` (a link), `danger` (only in a sheet that asks) or `call` (emergency numbers). `busy` stops a second press. `compact` is as wide as its words, as all are in `Buttons`.                                                                                                                                                                                                                                                          |
| `Row` in `Rows`, `Card`, `Heading`, `Text`               | A row can be pressed all over. It may have a `value`, a `tag`, and a button or switch of its own as `beside`. With a list as `note`, all of each text can be read. `KindIcon` is the icon of a kind of record.                                                                                                                                                                                                                                                                                                |
| `Cell` in `Cells`                                        | Several kinds in two columns, to open or to add. One column with large text.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `Lead`, `Facts` with `Fact`, `Closing`, `Part`           | For one record: its most important number or words, the others with their names, and one quiet line about where it comes from. A `Fact` without a value isn't shown. `Part` is a part of a page with a title.                                                                                                                                                                                                                                                                                                 |
| `Fold`, `Sheet`, `AskSheet`                              | What is only for some people, and a question over the page. Ask with an `AskSheet` before something is deleted, never with `Alert`.                                                                                                                                                                                                                                                                                                                                                                           |
| `Tag`, `Said`, `Saved`, `SettledLine`, `Problem`, `Note` | A tag always has words, never only a color. `SettledLine` is for what is done, with a way to take it back. `Said` and `Saved` are read aloud. `Note` is something they should know, on a quiet ground.                                                                                                                                                                                                                                                                                                        |
| `IntoView`                                               | What has just come, such as a question: the page goes to it. `SavedAlready` does so by itself. `usePage().showField(name)` goes to a field, and `readFrom(ref)` puts a screen reader somewhere.                                                                                                                                                                                                                                                                                                               |
| `LineChart`, `MonthHead`, `Weeks`, `Week`, `DayCell`, …  | The one chart, which has no opinion of the numbers, and the looks of a calendar. Give the chart `say` with the unit, for a screen reader, and for a record `dayInWords` with the whole date. `fitsWeek` says whether there is room for it: otherwise show a list.                                                                                                                                                                                                                                             |
| `Sky`, `SkyStrip`                                        | The picture of Home, by the time of the day, and a strip of it.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `useDayInWords()`                                        | "Today", "Yesterday", "4 March" or "4 March 2025", in the way of the person's country.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `useNow()`                                               | The time now. New each minute while the screen is seen.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `useReduceMotion()`, `useLargeText()`                    | Whether nothing should move, and whether text is so large (1.3 times) that things go below each other.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `useBack(() => boolean)`                                 | The Back button of Android, for steps inside one screen. Whole screens need nothing.                                                                                                                                                                                                                                                                                                                                                                                                                          |

Words are in Mona Sans, which has one file for each weight. Use a `variant` of `Text`, or `strong`, and never `fontWeight`. Digits are the same everywhere. Those of equal width look like code in this font, so only a table where numbers are compared below each other writes `fontVariant: ["tabular-nums"]`. Colors have names: `colors` of `src/ui`. Everything that can be pressed is at least 48 dp high. New words go into the file of their group, `packages/copy/src/features/phone-*.ts`.

`useMe()` and `useLocale()` are in `src/lib/signed-in.tsx`, and `whyFailed(err, otherwise)` is in `src/lib/why-failed.ts`.

A test shows a screen with `show(<MyScreen … />)` of `tests/helpers.tsx`, and then uses `press`, `type`, `field`, `button`, `words` and `comeBack`. `setPhone({ width, fontScale })` makes the text large, `turnOn("reduceMotionChanged")` turns a setting on, and `moved` says where the page went to. While a sheet is open, `button` finds only what is in it. React Navigation has a stand-in that really goes from screen to screen (`tests/navigation.tsx`), so don't mock it. Mock `../src/lib/api` and `expo-constants`, as `tests/screens.test.tsx` does. `expo-secure-store` has a stand-in too (`tests/secure-store.ts`).
