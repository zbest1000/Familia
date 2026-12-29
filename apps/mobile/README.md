# @familia/mobile

The phone app: React Native through Expo (SDK 57), TypeScript and React Navigation. It has no analytics or crash reporting package.

- Runs on Android and on iPhone from this one code base.
- Works: signing in, with the second step for people who turned it on on the website; the five places of the website (Home, Records, Add, Family, Me); a check-in; conditions, medications, allergies, vaccines and visits (list, detail, add, change, remove); and documents (list, open, upload from the camera, the photos or the files). The fields and rules of a record come from `@familia/records`, which the website uses too. Home only counts records, so it names nothing. Records, Add and Me list every area that the website has. An area without a screen on the phone opens its page on the website, and its row says so. Not built: the other areas, turning the second step on or off, Apple Health and Health Connect.
- Works: signing in, with the second step for people who turned it on on the website; the five places of the website (Home, Records, Add, Family, Me); a check-in; and, from `src/features/me.ts`, the Me area with the profile, the health answers, checkups, the emergency card and the second sign-in step, and the care team, insurance, lab results and the timeline under Records. Privacy choices, devices and the activity log can only be read, and lab results and photos of insurance cards are added on the website. Home only counts records, so it names nothing. Records, Add and Me list every area that the website has. An area without a screen on the phone opens its page on the website, and its row says so. Not built: the other areas, Apple Health and Health Connect.
- Works: signing in, with the second step for people who turned it on on the website; the five places of the website (Home, Records, Add, Family, Me); and a check-in. Home only counts records, so it names nothing. Records, Add and Me list every area that the website has. An area without a screen on the phone opens its page on the website, and its row says so. Bringing in numbers from Apple Health and Health Connect also works (see [below](#health-apps)). Not built: the other areas, and turning the second step on or off.
- Accounts are made and finished on the website. "New here? Create an account" opens its sign-up in the browser. Someone whose account is not ready, or not any more, gets a screen that says what to do in place of the five places (`src/lib/account.ts`). The app asks for the state of the account when it starts, when it comes back to the front, and when the API answers `account_not_ready`.
- Family shows only if the API says `familyEnabled` (`GET /users/me`).
- The app's name and the texts of the permission questions come from `@familia/copy`, through `app.config.js`. Everything else is in `app.json`. Build the packages before you run any `expo` or `eas` command.
- The API's address is `EXPO_PUBLIC_API_BASE_URL`, or else `extra.apiBaseUrl` in `app.json`. That is `http://localhost:3000`, which the iOS simulator can reach. In an Android emulator the app uses `10.0.2.2` in place of `localhost`, by itself (`src/lib/address.ts`). A real phone needs the address of your computer in the same network.
- The website's address is `EXPO_PUBLIC_WEB_BASE_URL`, and the one for help is `EXPO_PUBLIC_SUPPORT_EMAIL`. In development they default to `extra` in `app.json`. For anything else all three must be set to real ones, and the API's and the website's must be https: the examples in `eas.json` are refused. `EXPO_PUBLIC_ENV` says which it is: `development`, `preview` or `production`. Only `pnpm start` works without it.
- An access token that is too old is renewed by `src/lib/api.ts`, which then sends the request again. A screen never has to.
- A file for an upload is a copy in the cache of the app (`src/records/picked.ts`). It is deleted after the upload, when the person takes it back, when they sign out, and when the app starts (`keepNoCopies`, called by `RootNavigator`). Before an image is uploaded, `src/records/clean-image.ts` takes out what it says besides the picture, such as where it was taken. A PDF is uploaded as it is. Before Android 10 the app offers no camera, because taking a photo would need the shared storage, which the app never asks for.
- A document opens in the browser of the phone, which may save a copy in its downloads. The app can't delete that copy, so it says so next to the button.
- The period calendar and "Week by week" are in `src/screens/cycle` and `src/screens/pregnancy`. On Home there is nothing of them unless the person turned that on.
- What no doctor has reviewed yet is only for the test version. The API says whether it is one: `useMe().testersOnly`. Show it with its source and "Not yet reviewed by a doctor.", and nowhere else.
- Never show what a sensitive record says (`isSensitive` in `@familia/domain`): someone else may see the screen.
- Reminders are shown by the phone itself (`expo-notifications`, local ones only). The API says which come next (`getReminderPlan`), and `src/lib/reminders/keep.ts` plans them: when the app opens, after each request that saved something, and never more than 64, which is what an iPhone keeps. A notification never says what a reminder is about. `withoutPush` in `app.config.js` takes out what the package needs for messages from the servers of Google and Apple. All of them go when the person signs out.
- An iPhone moves the reminders to another time zone by itself. On Android `native/ZoneChangedReceiver.kt` does so while the app is closed, and `followZone` when it is opened, also without a connection. The receiver uses classes of `expo-notifications` that are not documented, so build the app and look at it again when that package changes.
- Checkups and visits are planned up to a year ahead, and the others 14 days. The last notification asks to open the app. If nothing comes again and again, one is added for that where the plan ends.
- Tokens for signing in are kept with `expo-secure-store`. If some of them can't be removed after signing out, the next start does not use them, and removes them before it shows anything. Colors and spacing come from `@familia/tokens`.
- The daily things are on the phone too: past check-ins with a summary, today's doses and past ones, and measurements with a chart (`src/features/daily.ts`). Dose times, refills and the height for the BMI are still set on the website.
- The only health data that the app keeps is a copy of the emergency card, which opens without a connection. It is in `expo-secure-store` (`src/lib/me/card-copy.ts`), only after the person asks for it, and goes when they sign out or the session ends. `KeepsCardCopy` (`src/lib/me/follow-card.ts`) brings it up to date when the app starts and when it comes back to the front.
- What no doctor has reviewed, such as the emergency numbers, is only in builds with `EXPO_PUBLIC_ENV` set to `development` or `preview` (`src/lib/me/test-version.ts`). For the checkups the API decides.

## Local

```bash
pnpm --filter "@familia/mobile^..." build
pnpm android # or: pnpm ios
```

That makes the app and installs it on the emulator or on a phone at the cable, which needs Android Studio, or Xcode on a Mac. After that `pnpm start` is enough, until a package with native code or `app.json` changes. **The app does not run in Expo Go**: it reads the health app of the phone, for which Expo Go has no code.

To make an app that can be installed, see [BUILD.md](BUILD.md).

## Health apps

Me has "Health apps and devices". There a person turns on, one by one, what the app may read from Apple Health (iPhone) or Health Connect (Android). It only reads.

- `src/lib/health-source.ts` is the one interface for both. `native-health.ios.ts` uses `@kingstinct/react-native-healthkit`, and `native-health.android.ts` uses `react-native-health-connect`. Everything else gets `null` (`native-health.ts`). Import a library for a phone only in the file for that phone: the other phone can't load it.
- `src/lib/health-sync.ts` sends what is new to the API when the app opens or comes back to the front, at most every 15 minutes, and never in the background. What is on, and how far each kind was read, is in `expo-secure-store` for each person. The numbers are not kept on the phone.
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
     about: "measurements.about", // below the name on the row (optional for a key of areas.ts)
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
- A key that is not in `areas.ts` gets a new row at the end, with the icon of `kind` if there is one.
- A screen reads what it was opened with from `route.params`: `function One({ route }: ScreenProps<{ id: string }>)`. `ScreenProps` is a type from `src/features/types.ts`. Don't import `src/features` itself into a screen: it imports the screens.
- Another screen: `const go = useGo()` from `src/navigation/go.ts`, then `go.to("MeasurementForm", { id })`, `go.back()` or `go.to("Records")`, which closes the screens that are over the five places.

## The parts of a screen

All from `src/ui`:

| Part                                       | What it does                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Screen`                                   | The frame: scrolls, and keeps clear of the bars of the phone and of the keyboard. `intro` is the first text. The title is above it already.                                                                                                                                                                                                                                         |
| `useLoad(load, otherwise?)`                | `{ data, failed, reload }`. Loads again when the person comes back to the screen or to the app. Without a connection the old `data` stays. If the API refuses, such as after someone stopped sharing or a record was deleted, `data` is null again. `otherwise` says what could not be loaded.                                                                                      |
| `WhenLoaded of={…}`                        | The spinner, what went wrong with "Try again", or `children(data)`. There are also `Loading`, `LoadFailed` and `Empty` (when there is nothing, and we know that).                                                                                                                                                                                                                   |
| `useForm({ name, start, check, save, … })` | `{ values, set, busy, isChanged, problem, problemOf, savedAlready, submit, discard }`. Keeps what was typed while the person looks at other screens, in memory only, until it is saved or they sign out. `save(values, { draftId, draftTry })` sends it. For a new record also give `update(id, values)`, which changes the one that was saved before although its answer was lost. |
| `SaveButton form={form} label="…"`         | The end of a form with its problem. If the form was saved before and says something else now, it asks whether to change that one or to add another. Without it, show `form.savedAlready` yourself, or the person can't get on.                                                                                                                                                      |
| `TextField`, `OneChoice`, `ManyChoices`    | Fields with a label, a hint and their `problem`. Nothing is chosen for the person, and one answer can be taken back unless it is `needed`.                                                                                                                                                                                                                                          |
| `DateField`                                | A typed date (`DateParts` of `@familia/domain`), of which only a part may be known. Check it with `whyWrongDate(value, { needsDay })`. Send `toPartialDate(value)` or `wholeDay(value)`.                                                                                                                                                                                            |
| `Button`                                   | `look`: `main`, `second`, `light` (on a dark ground) or `quiet` (a link). `busy` stops a second press.                                                                                                                                                                                                                                                                              |
| `Row` in `Rows`, `Card`, `Heading`, `Text` | A row can be pressed all over. `KindIcon` is the icon of a kind of record.                                                                                                                                                                                                                                                                                                          |
| `useBack(() => boolean)`                   | The Back button of Android, for steps inside one screen. Whole screens need nothing.                                                                                                                                                                                                                                                                                                |

`useMe()` and `useLocale()` are in `src/lib/signed-in.tsx`, and `whyFailed(err, otherwise)` is in `src/lib/why-failed.ts`.

A test shows a screen with `show(<MyScreen … />)` of `tests/helpers.tsx`, and then uses `press`, `type`, `field`, `button`, `words` and `comeBack`. React Navigation has a stand-in that really goes from screen to screen (`tests/navigation.tsx`), so don't mock it. Mock `../src/lib/api` and `expo-constants`, as `tests/screens.test.tsx` does. `expo-secure-store` has a stand-in too (`tests/secure-store.ts`).
