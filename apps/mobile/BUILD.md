# FAMILIA mobile — build & ship

The Expo app builds to iOS (TestFlight + App Store) and Android (Play Console)
via [EAS Build](https://docs.expo.dev/build/introduction/). Everything for other
people goes through EAS.

**The app no longer runs in Expo Go.** It reads Apple Health and Health Connect,
and Expo Go has no code for them. On your own computer use `pnpm android` or
`pnpm ios` in this folder. The first time it builds the app and installs it, which
needs Android Studio, or Xcode on a Mac. After that `pnpm start` is enough, until
a package with native code or `app.json` changes.

`app.config.js` takes the app's name from `@familia/copy`, so run
`pnpm --filter "@familia/mobile^..." build` before any `eas` or `expo` command.

On EAS's own machines the `postinstall` script in `package.json` does this. It
does nothing anywhere else. Expo's hook `eas-build-post-install` would be too
late: EAS reads `app.config.js` before it. It works in a clean copy, but
**has not been tested on EAS yet.** The order comes from the source of
`@expo/build-tools` 28.5.0.

## One-time setup

### 1. Apple Developer account

The whole order, also for someone who doesn't write code, is in
[docs/apple-account-steps.md](docs/apple-account-steps.md).

- Enroll in the **Apple Developer Program** ($99/year).
- In [App Store Connect](https://appstoreconnect.apple.com/), create a new
  app with bundle id `com.familia.app` (matches `app.json:ios.bundleIdentifier`).
- Under Certificates, Identifiers & Profiles, turn on **HealthKit** for this bundle
  id. `eas build` can do it for you when it makes the profile. Without it the iPhone
  build can't be signed.
- The app has three parts with IDs of their own: `com.familia.app.widgets`,
  `com.familia.app.watchkitapp` and `com.familia.app.watchkitapp.face`. All four share the
  App Group `group.com.familia.app`. `eas build` should make them when you sign in with Apple,
  but **nobody has tried it yet**. If it doesn't, make them by hand in the same place, and
  turn on **App Groups** for each.
- Note your **Apple Team ID** (visible on the Membership page), write it into
  `app.json` as `ios.appleTeamId`, and note the
  **App Store Connect App ID** (the numeric `ascAppId` from the app's URL).

### 2. Google Play account

Only for Google Play. Testers can install the app without it: see
[Android](#android).

- Enroll in the **Play Console** ($25 one-time).
- Create a service account in Google Cloud → grant it the "Release manager"
  role in Play Console → download the JSON key as `apps/mobile/pc-api-key.json`
  (gitignored).

### 3. EAS / Expo

```bash
# Install once
npm install -g eas-cli@latest

# Once in each terminal: no reports to Expo from the commands on this page
export DISABLE_EAS_ANALYTICS=1 EXPO_NO_TELEMETRY=1

# Sign in to your Expo account (or create one)
eas login

# From apps/mobile/, link the project to an EAS project
cd apps/mobile
EXPO_PUBLIC_ENV=development eas init
# This populates extra.eas.projectId in app.json — commit it.
```

### 4. Replace placeholders

Edit `apps/mobile/app.json` and `apps/mobile/eas.json`, replacing every
`REPLACE_WITH_*` with the real values from the steps above. **Do not commit
real Apple credentials** — `eas.json` only references IDs, not secrets;
secrets live in EAS's secret store.

## Building

Four profiles. `testflight` is `preview` for Apple's TestFlight, with its channel:

| Profile       | Distribution                    | Use for                              | Channel       |
| ------------- | ------------------------------- | ------------------------------------ | ------------- |
| `development` | internal                        | dev clients on simulator (see below) | `development` |
| `preview`     | internal (only phones you name) | QA. On Android an APK                | `preview`     |
| `testflight`  | TestFlight                      | beta testers with an iPhone          | `preview`     |
| `production`  | App Store / Play Store          | public release. On Android an AAB    | `production`  |

```bash
# Development build (simulator)
eas build --profile development --platform ios

# For testers, through TestFlight
eas build --profile testflight --platform ios

# Production build (App Store)
eas build --profile production --platform ios
```

- `development` needs the package `expo-dev-client`, which is not installed. So it doesn't work
  today. Use `pnpm ios`, or the [Simulator](#an-app-for-the-simulator-made-on-a-mac).
- **The Mac of Expo.** Each iPhone build runs on `macos-tahoe-26.5-xcode-26.6`, the one that Expo
  names for SDK 57. It is in `eas.json` for each profile, and never `latest`: a newer Xcode can
  change how the app behaves. Look at Expo's list again with each new SDK. **The app with its
  widgets, watch app and Siri was only built with Xcode 26.2 so far**, for the
  Simulator and, unsigned, for a real iPhone. Before the first build there, try an archive for a real iPhone on a Mac with Xcode 26.6. It needs no account:
  `xcodebuild archive -workspace ios/FAMILIA.xcworkspace -scheme FAMILIA -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO`.
- **Numbers.** Version and build number are in `app.json`, for the app, its widgets and the watch
  app together, because Apple refuses an upload if they differ. A build raises the number in
  `app.json` by itself: commit it. Before the first upload, look into the finished `.ipa` that all
  four have the same version, build number and App Group.

### Submitting to TestFlight / App Store

```bash
# For testers: TestFlight
eas submit --profile testflight --platform ios

# For everyone. Build first (or grab an existing build by id)
eas build --profile production --platform ios

# Submit the latest production build
eas submit --profile production --platform ios
```

`eas submit` reads the Apple ID, ASC app id, and team id from the profile of the
same name under `submit` in `apps/mobile/eas.json`.

### OTA updates (no rebuild needed)

JS-only changes ship via EAS Update without going through App Store review.
The runtime version is pinned to `appVersion` (see `app.json:runtimeVersion`)
so an OTA update only lands on builds with the same `version` — bumping
`version` forces a rebuild, which is correct.

**Not for new native code.** `expo-camera` (scanning a code) and `expo-sharing`
(the PDF for a doctor) are in the app only after a new build of it. An update
over the air to an older build would open pages whose native part is missing.
So raise `version` and make a new build for both platforms first.

```bash
# Push an OTA to production-channel installs
EXPO_PUBLIC_ENV=production \
EXPO_PUBLIC_API_BASE_URL=https://api.familia.example.com \
EXPO_PUBLIC_WEB_BASE_URL=https://app.familia.example.com \
EXPO_PUBLIC_SUPPORT_EMAIL=... \
  eas update --channel production --environment production \
  --message "Fix typo in onboarding copy"
```

`eas update` does not read the `env` values in `eas.json`. Without the addresses
in front, the update would send people's apps to `localhost`. If the EAS
environment also has a variable with one of these names, that one wins.

**Not tested yet.** `expo-updates` is not installed, so no build can receive an
update until it is.

## Android

There are two kinds of file. An **APK** is an app that a tester opens on their
phone to install it. An **AAB** is what Google Play takes: Google makes the app
for each phone from it, and nobody can install it directly.

### What the owner needs

| For                      | Needed                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| Testers, with an APK     | A free Expo account, and the API and the website at an https address                                    |
| Google Play, with an AAB | The same, and a **Google Play developer account** ($25, once), in the name of whoever publishes the app |

Before the app can be public on Google Play, Google also asks for a privacy
policy at a web address, answers about data safety, and a declaration for health
apps. For Health Connect it asks for a reason for each of the six kinds in
`app.json`: see [Health Connect](#health-connect). Google may ask a new personal account to test the app with a group of people first. The
Play Console says what applies.

### An app for testers, made by Expo (the easy way)

1. Do step 3 (EAS / Expo) and step 4 (placeholders) above, once.
2. In `eas.json`, under `preview`, write the real addresses of the API and the
   website, and a real support address. The build stops if one is missing or still an
   example, such as an address that ends in `example.com`.
3. In `apps/mobile`:

   ```bash
   EXPO_PUBLIC_ENV=development eas build --profile preview --platform android
   ```

   The first time it asks to make a signing key. Say yes: Expo keeps it. Every
   later version must be signed with the same key.

4. It ends with a link and a QR code. A tester opens it on their phone, downloads
   the file and allows their browser to install it.

### The app for Google Play

```bash
EXPO_PUBLIC_ENV=development eas build --profile production --platform android
EXPO_PUBLIC_ENV=development eas submit --profile production --platform android
```

The second command needs `pc-api-key.json` from step 2. Google takes the first
version only through the Play Console: download the `.aab` file from the link of
the first command, and upload it there to "Internal testing".

`EXPO_PUBLIC_ENV=development` in front is only for reading `app.config.js` on your
computer. The build itself takes its values from the profile in `eas.json`.

### An app made on your own computer

Needs Java 17 and the Android SDK, which comes with Android Studio. `ANDROID_HOME`
must say where the SDK is. If only a newer Java is there, Gradle downloads version
17 for itself. The first build also downloads the Android NDK, and all of it takes
about 6 GB. Then, from the top folder:

```bash
pnpm install
pnpm --filter "@familia/mobile^..." build
cd apps/mobile

export EXPO_PUBLIC_ENV=development EXPO_NO_TELEMETRY=1
# An emulator reaches this computer by itself. For a real phone, give the address of
# this computer in your network, for example:
# export EXPO_PUBLIC_API_BASE_URL=http://192.168.1.5:3000
# export EXPO_PUBLIC_WEB_BASE_URL=http://192.168.1.5:3001

pnpm expo prebuild --platform android --clean
cd android
./gradlew assembleRelease
```

The app is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
Install it with `adb install -r <file>`, or drop it on the emulator.

- The folder `android` is made from `app.json` and `app.config.js` each time. Don't
  change it by hand, and don't commit it.
- For one kind of phone only, which is much faster, add
  `-PreactNativeArchitectures=arm64-v8a` (real phones) or `x86_64` (most emulators).
- This app is signed with a key that everybody has, so it is only for trying
  things out. For testers and for Google Play use Expo's build, or sign it with
  your own key.
- Only a development build can use an address without https.
- While you work on the code, `pnpm android` and later `pnpm start` are faster.

### What the app does on Android

- It draws up to the edges of the screen, below the clock and the buttons of the
  phone. `Screen` (`src/ui`) keeps the content clear of them, and of the keyboard.
- The Back button goes back a screen, then to Home, and then out of the app.
- It is not part of the person's Google backup, because it is about their health.
- It needs Android 8 or newer, because Health Connect does.
- Permissions: only the ones that something uses. Libraries bring some of their own, so
  look at the finished app, with the reason for each:

  ```bash
  node tools/android-permissions.mjs apps/mobile/android/app/build/outputs/apk/release/app-release.apk
  ```

- It has three widgets for the home screen: Next dose, Check-in and Emergency card. They
  come with `plugins/with-glance.js`, and are never on the lock screen. After a change of
  them, look at a Pixel and a Samsung: at what is in the list of widgets, after a restart,
  while the phone saves power, with large text, and with TalkBack.
  Press each one once, just after it was added: the first press must open the app. The
  library let that one go if the phone gives a widget another size than it thinks, so we
  changed it in `patches/`. After an update of the library, make that change again.
  Press one more after Android has ended the app: open Check-in with its widget, go to the
  home screen, run `adb shell am kill com.familia.app`, and press Emergency card. The card
  must open. Do the same with the icon of the app: it must open on Home.

### Health Connect

The app reads steps, sleep, heart rate, blood oxygen, weight and blood pressure from
Health Connect, each only after the person turned it on. It writes nothing, and reads
nothing in the background.

- Android 14 and newer have Health Connect. On older phones the person gets it from
  Google Play, and the app shows the way there.
- `plugins/with-health-connect.js` puts a small screen in the Android project that
  opens `/legal/health_data` of the website. Health Connect opens it if someone asks
  in its question how the app uses the data. Google checks this.
- The declaration in the Play Console must name the same six kinds as
  `android.permissions` in `app.json`. Google refuses permissions that no screen uses,
  so take one out if its kind is ever taken out of the app.
- To try it in an emulator, use Android 14 or newer. It has no data at first: add some
  with Google's "Health Connect Toolbox".

## iPhone

### An app for the Simulator, made on a Mac

This worked on 2026-12-29, on a Mac with macOS 26.4 (arm64): the app was built, opened in the
iOS 26 Simulator and used. The Mac had Xcode 26.2, Node 22.24, and Ruby 3.4.5 with CocoaPods 1.17.
Nobody has to pay Apple for this. From the top folder:

```bash
pnpm install
pnpm --filter "@familia/mobile^..." build
cd apps/mobile

# CocoaPods stops if the terminal has no UTF-8.
export LANG=en_US.UTF-8 EXPO_PUBLIC_ENV=development EXPO_NO_TELEMETRY=1
pnpm expo prebuild --platform ios --clean --no-install
cd ios
pod install
xcodebuild -workspace *.xcworkspace -scheme FAMILIA -configuration Release \
  -sdk iphonesimulator -arch arm64 CODE_SIGN_IDENTITY=- build
```

These lines are the usual way to the same app. The first time, the project was made on another
computer and brought to the Mac, so **they have not been run in this order on one Mac**: see
[the notes](docs/iphone-simulator-build-notes.md), which also have the traps.

- `pod install` took about a minute and `xcodebuild` about six.
- Keep `CODE_SIGN_IDENTITY=-`, and don't turn signing off: Apple Health and the keychain need
  what is signed into the app.
- The folder `ios` is made from `app.json` and `app.config.js` each time. Don't change it by hand,
  and don't commit it.
- While you work on the code, `pnpm ios` and later `pnpm start` are faster.
- **The app that was built that day had no widgets and no watch app.** The project has them now, and
  Xcode builds them together with the app. That needs the Simulator for watchOS too, which Xcode
  downloads under Settings, Components. Nobody has built it yet.

### Widgets, watch and Siri

`xed ios` opens the project. For the Simulator no team is needed. For a real iPhone or watch, choose
your team once for each of the four targets, then run the app or the watch app.

Swift files can be changed in Xcode under `expo:targets`: they are the real files in `targets`. Not
so the ones in `Shared.generated`: they are copies, so change them in `native/ios/shared` and run
`prebuild` again. Everything else in `ios` is made anew by the next `prebuild`. Where a new file goes
is in [README.md](README.md#the-parts-in-swift).

The rules need neither Xcode nor a Simulator: `swift test --package-path apps/mobile`.

`targets/widgets/Previews.swift` shows every state of the widgets in the canvas of Xcode. Look at them
also in the dark, tinted, and with the largest letters. Nobody has seen them yet.

To try Siri's shortcuts, open the app once and sign in, then look for them in the Shortcuts app, which
can also run them in the Simulator. "Log a dose" needs its switch: Me, then Widgets, watch and Siri.
Nobody has tried them yet.

`targets/watch/Previews.swift` does the same for the pages of the watch. In the Simulator, pair a watch
with the iPhone. Apple says that `transferUserInfo` doesn't work there, so a press only arrives while
the app on the iPhone is in reach. Nobody has tried the watch yet.

**Not done yet:** a build for a real iPhone, a build by EAS, and TestFlight. They need the Apple
Developer account. [docs/apple-account-steps.md](docs/apple-account-steps.md) has the order, and what to
try on a real iPhone and a real watch.

### What the app does on iPhone

- `usesNonExemptEncryption` in `app.json` says that the app has no encryption of its own. Prebuild
  writes `ITSAppUsesNonExemptEncryption` from it, so don't add that one to `infoPlist` too.
- It also runs on an iPad (`supportsTablet`). There is no design of its own for it: every page is a
  column in the middle, at most 640 wide, and its fields and main buttons are as wide as that column.

## API base URL per environment

The build profile's `EXPO_PUBLIC_API_BASE_URL` env variable wins over the
default in `app.json:extra.apiBaseUrl`. So:

- `development` → `http://localhost:3000` (your laptop). In an Android emulator the
  app uses `http://10.0.2.2:3000` for it.
- `preview` → `https://api-staging.familia.example.com`
- `production` → `https://api.familia.example.com`

`EXPO_PUBLIC_WEB_BASE_URL` is the address of the website in the same way.
`EXPO_PUBLIC_SUPPORT_EMAIL` is where people write for help. What `eas.json` has for
preview and production are only examples. Those builds fail until it has a real
support address and the real addresses of the API and the website, both https.

Every other `expo` or `eas` command also needs `EXPO_PUBLIC_ENV`, such as
`EXPO_PUBLIC_ENV=development eas init`.

Replace `api-staging` / `api` hostnames with whatever the K8s Ingress
(deploy/k8s/60-ingress.yaml) terminates.

## Letters

Mona Sans is built into the app: three files in `src/assets/fonts`, which the plugin
`expo-font` in `app.json` puts into both builds. They come from
`@expo-google-fonts/mona-sans` 0.4.1, and `OFL.txt` is their licence. Each file has the
name that the font has inside, because Android uses the one and an iPhone the other.
An app that was built before the fonts were added needs a new build: an update over the
air can't bring them, and the app would show the letters of the phone.

## What's deferred

- **App icons + splash**: the pictures in `src/assets` are placeholders (the hills
  and the sun of Home). For real ones, keep the names: `icon.png` 1024×1024
  without transparency; `adaptive-icon.png` and `monochrome-icon.png` for Android,
  1024×1024 with what matters in the middle two thirds; `splash.png`, square.
- **Development client**: the `development` profile needs the package
  `expo-dev-client`, which is not installed. Use `pnpm start` or a local build.
- **Apple Health on a real iPhone**: the entitlement and the texts come from the plugin
  `@kingstinct/react-native-healthkit` in `app.json`. The app was only built for the
  Simulator so far, and never for a real iPhone: see [iPhone](#iphone).
- **Push notifications**: APNs key + EAS push token registration. Sprint 2.
- **Privacy nutrition labels** (App Store): fill out in App Store Connect
  before first submission. Lift the data categories from `docs/08_TRUST_AND_SAFETY.md`.
- **Face ID and fingerprint**, where a store asks what they are for: "To open the app. The
  face or fingerprint stays with the phone, and the app never gets it."

## CI integration

On every change, CI bundles the app for Android (`expo export --platform android`),
looks if the bundle has the files that are meant for Android (`tools/split-files.mjs`),
and makes its Android project (`expo prebuild`). If something in `apps/mobile`, in
`packages` or in the lock file has changed, it also builds the app for one kind of phone
(`./gradlew assembleRelease`) and looks at its permissions. It keeps no file to install.
The tests also make the iPhone project, and the rules in Swift have a job of their own
(`swift test`). Nothing in CI builds the iPhone app: that needs a Mac.

The recommended pattern: trigger preview builds on every PR to main,
production builds on tagged releases. This sketch has not been run.

```yaml
# .github/workflows/eas-preview.yml — sketch
on:
  pull_request:
    branches: [main]
    paths: ["apps/mobile/**", "packages/**"]
jobs:
  preview:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 9.12.0 }
      - uses: actions/setup-node@v4
        with: { node-version: "22", cache: pnpm }
      - run: pnpm install --frozen-lockfile
      # app.config.js needs the built packages.
      - run: pnpm --filter "@familia/mobile^..." build
      - run: npm install -g eas-cli
      - run: eas build --profile preview --platform ios --non-interactive
        working-directory: apps/mobile
        env:
          DISABLE_EAS_ANALYTICS: "1"
          EXPO_NO_TELEMETRY: "1"
          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
```
