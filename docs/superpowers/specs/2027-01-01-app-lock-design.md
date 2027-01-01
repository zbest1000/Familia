# The lock of the phone app: design

Date: 2027-01-01. For `apps/mobile` (Expo SDK 57, React Native 0.86), Android and iPhone from one code base.
Looks follow the [phone design](2026-12-29-phone-design.md). Widgets, watch and Siri follow [their own design](2026-12-30-widgets-watch-siri-design.md). Where this text says something else about opening the app, this one counts.

Marks: **[read]** was read in the code of the library that is installed here. **[measured]** was run here. **[check]** is an assumption that only a real phone can prove. This is built, in seven steps (section 10). What had to be different was changed here. What was never tried on a real phone is listed in section 15.

## 1. In short

The owner asked: "Make sure opening the app requires a pin or face id or somekind of security".

- Each person who signs in makes a PIN of 6 digits before they see any health page. After that they can turn on Face ID, Touch ID or a fingerprint. The PIN always works too. Nobody can turn the lock off.
- The app is locked at every cold start, and when it comes back after more than 1 minute. They can choose at once, 1 minute or 5 minutes.
- While it is locked, the health pages are not hidden: they are not there. A widget, Siri or a reminder can still ask for a page. It opens after unlocking.
- After 3 wrong PINs in a row the waits begin. The 10th signs out and removes what the app keeps on the phone.
- The only thing that opens without the PIN is the emergency card, and only for someone who keeps a copy of it on the phone.

**The most important limit, said first.** Signing in takes a code from an email, and no password. Someone who holds the phone while it is unlocked, and can open the email on it, can press "Forgot your PIN?", sign in with a new code and make a PIN of their own. The lock can't stop that. The second sign-in step helps against it, unless its codes are on the same phone. See section 12 and question 1.

### 1.1 Two corrections to the request for this design

1. It says that a forgotten PIN means signing in "with email and password". The app has no passwords: it is a code from an email, and the second step for those who turned it on **[read]**. So that is what "Forgot your PIN?" leads to.
2. It names `expo-local-authentication` for Face ID and fingerprints, and also wants the PIN after a change of the saved faces or fingerprints. That library can't tell of such a change **[read]**. `expo-secure-store`, which the app also has, can. So the second one is the lock, and the first one only says what the phone has. See 3.4.

## 2. Words used here

- **Lock page**: the page that asks for the PIN.
- **Quick way**: Face ID, Touch ID, or the fingerprint or face of an Android phone.
- **Grace time**: how long the app may be away without asking again.
- **Errand**: the app itself sends the person away for a moment, such as to the camera (3.7).
- **Workers**: parts without a picture that keep widgets, reminders, the watch and the copy of the card up to date: `KeepsCardCopy`, `KeepGlance`, `KeepOutbox`, and the planning half of `KeepReminders`.

## 3. Choices

### 3.1 How the PIN is kept

What the hash can do, honestly: a PIN of 6 digits has only a million possibilities. Whoever can read the secure store of the phone also finds the sign-in tokens beside the hash, and a strong computer then tries all PINs in seconds or minutes, whatever we choose here. **The real protection is the secure store and the limit of 10 tries.** The slow hash is the second wall: it keeps the PIN itself, which people use elsewhere too, from lying there readable, and makes guessing cost something.

| Way                                                      | For                                                                                                                                                | Against                                                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **scrypt from `@noble/hashes`**, in JavaScript           | A known method with published test values. It needs memory, which makes guessing on graphics cards much dearer. No native code. Can be tested here | Slow in the JavaScript engine of a phone, so its cost stays small                                                                                 |
| PBKDF2 from the same package                             | The best known one                                                                                                                                 | For the same wait it is far cheaper to guess. 10,000 rounds take as long as scrypt with N = 4096 **[measured]**                                   |
| Many rounds of `digest` from `expo-crypto`               | Already in the app, native                                                                                                                         | It has only plain SHA and MD hashes, no slow one **[read]**. We would build a method of our own, which one never does                             |
| PBKDF2 of iOS and Android through native code of our own | 60 times more rounds for the same wait                                                                                                             | New native code for a secret, which nobody here can try on a phone. And a million PINs would still fall within minutes, so it buys nearly nothing |

**Chosen: scrypt**, `@noble/hashes` pinned to exactly `1.8.0`. It has no dependencies and is in the lock file already, as a part of `@paralleldrive/cuid2`; here it becomes a direct one of `apps/mobile`. Use `scryptAsync`. It does **not** give the screen time to draw, although its description says so: in 1.8.0 it only waits for something that is ready at once **[read]**. So the app lets the screen draw before each hash begins, and nothing on it changes until the hash is done. That is one more reason for the limit of 600 ms.

**Cost.** `r = 8`, `p = 1`, 32 bytes out, a new random salt of 16 bytes (`getRandomBytes` of `expo-crypto`) for each PIN. `N` is chosen on the phone when the PIN is made: `tuneCost()` tries 1024, 2048, 4096, 8192 and 16384 and takes the highest that needs at most 600 ms. It stops when the next one, which takes twice as long, can't fit any more. Never less than 1024. `N` is kept with the hash, so a later version can raise it at the next PIN.

Measured here on an Intel Xeon at 2.8 GHz with Node, second column without the compiler that phones don't have either:

| Method            | With it | Without it |
| ----------------- | ------- | ---------- |
| scrypt, N = 1024  | 12 ms   | 272 ms     |
| scrypt, N = 2048  | 8 ms    | 541 ms     |
| scrypt, N = 4096  | 17 ms   | 1071 ms    |
| scrypt, N = 16384 | 67 ms   | 4350 ms    |
| PBKDF2, 10,000    | 25 ms   | 990 ms     |

This is **not** a phone. In a release build of the app, on an emulator with Android 17 that runs on a server, `tuneCost()` measured **[measured]**:

| Method           | Android emulator, in the app |
| ---------------- | ---------------------------- |
| scrypt, N = 1024 | 201 ms                       |
| scrypt, N = 2048 | 279 ms                       |
| scrypt, N = 4096 | 558 ms                       |

So 4096 was taken there. That emulator is no cheap phone either. **Before a version goes to people**, someone measures on a cheap Android phone and an iPhone, in a release build, and writes the times here. If N = 1024 needs more than 1.5 s there, this choice is opened again. **[check]**

**Comparing**: `sameBytes(a, b)` goes through all 32 bytes, collects every difference with `|=` and looks at the result once at the end. Another length is a no.

**In memory**: what was pressed lives only in the page with the pad, and is emptied when the check begins, and when the app goes to the back: nobody who takes the phone then finds five digits entered. Making a PIN and changing it begin again from their first step then. JavaScript can't wipe a text from memory for certain, so we don't claim it. It is never logged, never in an error, never in a draft and never in a spoken text.

### 3.2 What is too weak

Refused, by comparing digits and without any pattern (Semgrep blocks patterns on what people type):

1. All the same: 000000.
2. A straight run up or down, also over the end: 123456, 987654, 890123.
3. Two or three digits that repeat: 121212, 123123.
4. A short fixed list: 112233, 332211, 123321, 159753, 147258, 111222, 222111.

Not refused: a birthday. It is a likely guess, but refusing 6 digits that look like a date takes away a large part of all PINs, and asking the API for the birthday gives little. The page says "Don't use your birthday." instead.

### 3.3 What is in the secure store

All through `expo-secure-store`. "Only here" is `onlyHere()` of `src/lib/in-parts.ts`: `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. That means: only while the phone is unlocked, never in a backup, never on another phone. It is an option of iPhones. On Android the key is in the Android Keystore and can't leave the phone, and `allowBackup` is off.

| Key                  | What                                                                                   | Accessibility                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `familia.lock.pin`   | `{ v: 1, owner, n, salt, hash, quick }`. `quick`: SHA-256 of the quick secret, or null | only here                                                                                                    |
| `familia.lock.tries` | `{ count, last: { boot, ms } \| null }`                                                | only here                                                                                                    |
| `familia.lock.grace` | `"0"`, `"60000"` or `"300000"`                                                         | only here                                                                                                    |
| `familia.lock.quick` | 32 random bytes as hex, behind the quick way                                           | `requireAuthentication: true`, `WHEN_PASSCODE_SET_THIS_DEVICE_ONLY`, `keychainService: "familia.lock.quick"` |
| `familia.lock.has`   | The ID of who has a PIN here. Nothing secret                                           | the default, `WHEN_UNLOCKED`, as the tokens                                                                  |

- `WHEN_PASSCODE_SET_THIS_DEVICE_ONLY` is stricter. We don't take it for the PIN: a phone without a code of its own could then keep no PIN at all, and turning that code off would delete it. For the quick secret it is right, because Face ID needs such a code anyway.
- The own `keychainService` of the quick secret matters. On Android, when a key has become invalid, the library removes everything under the same service that needs a fingerprint **[read]**. Every call for it, also deleting, must name the service.
- **Why `familia.lock.has`.** The tokens may move to a new iPhone with a backup, and the PIN never does. Without this sign, the new phone would find someone signed in and no PIN, and would let whoever holds it choose one. With it the app knows that a PIN is missing, and signs out. This also covers a broken or half-deleted store.
- Before a new quick secret is kept, the old one is deleted: on an iPhone, writing over one that is there asks for a face too.
- Order when a PIN is made: `tries` away, then `pin`, then `has`. When it is removed: `quick`, `grace`, `pin`, `tries`, and `has` last.

What is found at a start, for the person who is signed in:

| Found                                          | Then                                                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `pin` of this person                           | locked                                                                                               |
| no `pin`, and `has` names this person          | `lost`: sign out, with a sentence why (5.9)                                                          |
| no `pin`, and no `has` or that of someone else | `none`: they make a PIN                                                                              |
| `pin` of someone else                          | remove it, then `none`                                                                               |
| `count` is 10 or more                          | signing out goes on, whatever else is there. No PIN is checked                                       |
| something can't be read                        | `cantRead`: nothing opens. Read again when the phone is unlocked or the app comes to the front (5.8) |
| something that makes no sense                  | as if it were missing, so `lost` if `has` is there                                                   |

People who are signed in when this version arrives have no `pin` and no `has`, so they make a PIN at the next opening. Whoever holds the phone at that moment can do it. That is no worse than today, when the app has no lock.

### 3.4 Face ID and fingerprints

| Way                                                              | For                                                                                                                                                                                                                                            | Against                                                                                                                                   |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `authenticateAsync` of `expo-local-authentication`               | Says exactly why it failed. Own words on the buttons                                                                                                                                                                                           | It only says yes or no. It can't tell that a new finger was added. A phone that was tampered with can just say yes                        |
| **A secret of `expo-secure-store` with `requireAuthentication`** | The phone itself gives the secret only after the face or finger. On iPhone it is bound to the faces and fingers of now (`.biometryCurrentSet`). On Android only strong ones (class 3) are taken, and a change makes the key invalid **[read]** | Fewer words of our own, and errors that are hard to tell apart. The iPhone Simulator gives the secret without asking, as the library says |
| Both, one after the other                                        |                                                                                                                                                                                                                                                | Asks twice                                                                                                                                |

**Chosen: the secret.** It unlocks only if the secret was really read **and** its SHA-256 is the one in `familia.lock.pin`. So cancelled, failed or locked out can never be a yes, whatever the library says.

`expo-local-authentication` stays for one thing: `supportedAuthenticationTypesAsync()` says whether to write "Face ID" or "Touch ID". On Android it lists what the phone has, and not what is set up **[read]**, so there we always write "fingerprint or face".

What the answers mean:

| Answer of `getItemAsync`                                            | Then                                                                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| a text with the right SHA-256                                       | open, and the wrong tries are forgotten                                                                             |
| a text with another one                                             | as null                                                                                                             |
| `null`: the saved faces or fingers changed, or it is gone           | the quick way is turned off at once (`quick: null`, secret deleted), and the lock page says so                      |
| it fails: cancelled, not recognized, locked out, in the back, other | still locked. Nothing is turned off, no wrong try is counted. They type the PIN, or press the sign to try once more |

That an iPhone gives `null` after a change, and fails after a cancel, is what the code and Apple's documents say. **[check]** on a real iPhone: it is the one thing here that must not be assumed.

- **The phone's own code is never taken in place of our PIN.** Families often know each other's phone code, and the point of this lock is a second wall behind it. With `requireAuthentication` neither system offers it **[read]**.
- **When it asks by itself**: once each time that the lock page comes to the front. Never again by itself after it was cancelled or failed. The question of iOS makes the app "inactive" and then "active", which must not count as coming back: only a real "background" does.
- While one of them waits out wrong PINs, the quick way still works: it is not guessing.
- **Turning it on** needs the PIN just before. Android shows its question when the secret is written. An iPhone doesn't, so there the app reads the secret back at once, and the person sees Face ID work. If anything fails, the secret is deleted and the switch stays off.
- **Who can open it.** Anyone whose face or finger is saved on the phone. The app can't know whose they are. The page that offers it says so.
- While iOS waits for a face, other reads of the secure store wait too, because the library has one queue **[read]**. It lasts only as long as the question. So the lock reads everything it needs before it asks.
- The text that iOS shows (`permission.faceId`) is set in `app.config.js` already, by the config of the plugin. It stays there, because it holds the name of the app, and `app.json` can't. A test looks that it arrives.

**A phone without any** (no reader, none set up, a weak face unlock on Android, or Face ID refused for the app): there is no offer, no sign on the pad, and Me says why in one line. The PIN alone is a whole lock. `canUseBiometricAuthentication()` is asked anew each time that a page needs to know.

### 3.5 Where the lock sits

| Place                                   | For                                                                        | Against                                                                                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A page over the others                  | Nothing typed or opened is lost                                            | The health pages are still there below it, readable for a screen reader or after any mistake with layers. The request forbids it               |
| A page inside the navigator             | Fits the navigator                                                         | Back, a deep link or a press could go round it                                                                                                 |
| **In place of the navigator, above it** | Nothing of the health pages exists while it is locked. One place, one rule | Pages are drawn anew after unlocking. The app can do that already, for Android (`src/lib/in-memory.ts`): the page and what was typed come back |
| Around everything, also the workers     | Simplest                                                                   | Would break Siri ("Dose logged" needs `KeepOutbox`), the watch and the widgets, which the request forbids                                      |

**Chosen: in place of the navigator, with the workers outside.** New shape of `RootNavigator.tsx`:

```tsx
function SignedIn() {
  const account = useAccount(); // as today, with its effects
  const me = readyOf(account.view); // ReadyMe or null
  return (
    <>
      <KeptCardOver>
        <LockGate>
          <Notices>
            <ForAccount {...account} />
          </Notices>
        </LockGate>
      </KeptCardOver>
      {me ? (
        <SignedInAs me={me} drafts={draftsInMemory(me.id)}>
          <Workers />
        </SignedInAs>
      ) : null}
    </>
  );
}
```

- `LockGate` shows its children only for `open` and `none`. For all others it shows a page of `src/screens/lock` and never makes the children.
- Inside `ForAccount`, a ready account with `none` gets `MakePinScreen` in place of `Pages`. An account that isn't ready has no health pages, so nobody makes a PIN just to read "Finish setting up on the website". If a PIN is there, it is asked before any of those pages too.
- The part that shows `MakePinScreen` remembers itself that someone is making a PIN, until the offer of the quick way is over. The PIN is kept before the offer, so the lock is `open` by then, and going by that alone would open the pages behind the offer.
- `Workers` shows nothing, and stands after the gate, because its effects always ran after those of the pages. `SignedInAs` stands there twice. Both use the same box of drafts from memory, so nothing is doubled.
- `KeepReminders` is split: `PlansReminders` (a worker) and `OpensReminder` (beside `OpenFrom`, inside `Pages`).
- `KeptCardOver` stands above the gate. Someone who reads the emergency card keeps it when the grace time ends, and closing it leads to the lock page. Only the kept copy can be there, never the card page of the app.
- `Notices` moves inside the gate, and stands around `AuthStack` on its own. So a notice never lies over the lock page. One that comes meanwhile waits until the app is open.
- `useLockWatch()` is in `RootNavigator` itself, and not in `SignedIn`: the cover also comes on the sign-in pages, and someone has to lift it there. Signed out, it only lifts.
- A session that doesn't say whose it is signs out like `lost`: nobody can tell whose PIN to ask for.
- `App.tsx` needs no change.

**What is kept in memory while it is locked**: which page was open, and what was typed (`in-memory.ts`). It is in the working memory of the app and nowhere else, as today. Throwing it away would cost people what they typed whenever they look something up in another app for two minutes. Nothing draws it. The state of a page that is in neither of the two is lost: how far it was scrolled, an open fold, a question in a sheet. For two pages that would hurt, and 3.7 has the answer.

### 3.6 When it asks again

| Grace time   | For                                                                          | Against                                                                        |
| ------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| None         | Strictest. `docs/08_TRUST_AND_SAFETY.md` 2.7 says "on every open by default" | Each look at a message in between asks again. Many then choose a very easy PIN |
| **1 minute** | Covers a look at another app. Hardly time to hand the phone over by mistake  | Who picks up the unlocked phone within a minute sees the app                   |
| 5 minutes    | Comfortable                                                                  | Long enough to leave a phone on a table                                        |

**Chosen: 1 minute**, with "At once", "After 1 minute" and "After 5 minutes" in Me. Cold starts always ask. This is one step softer than the sentence in `docs/08`, which gets the new rule. See question 2.

- Measured with the time since the phone was started, which also runs while it sleeps and which nobody can set: `now()` of `modules/lock` (3.10). The clock on the wall is not used at all, so setting it forward or back changes nothing.
- Away is from "background" to "active". "Inactive" alone, such as the notifications pulled down on an iPhone, is not away.
- Exactly the grace time is too long already: `>=`.
- **Android says "background" also while it shows a question of its own**, such as for a permission **[read]**. Without 3.7, "At once" would lock the app on each of them.
- Unlocking, signing in and making a PIN all begin with nothing away.
- **The app never opens while it isn't in front.** A PIN or a face can turn out right just after they left. Then it stays locked, remembers that, and opens when they are back within the grace time. Otherwise pages would be made at the back with no cover over them.
- **Android can make the window anew while the app runs**, such as for another size of the text. What hears the phone is therefore there once for the whole run of the app and not for one window, and a new window decides before it makes a page.
- **A longer time needs the PIN**, on a page of its own, with the same count and waits. It makes the lock weaker, and otherwise whoever holds the open phone for a moment could do it. A shorter one is free.

### 3.7 Errands

Some pages send people away: the camera, choosing a file, a permission, the website, or the email app for a code. With "At once" the camera could never be used. And two pages have things that are nowhere else: the codes of the second step, and the question for an emailed code (`fresh-auth.tsx`).

- `errand(job)`: around a call that opens something and comes back with an answer. For `getDocumentAsync`, `launchCameraAsync`, `launchImageLibraryAsync`, `requestPermissionsAsync` of notifications, both health apps, `Share.share`, and the question of Android when the quick way is turned on.
- `useErrand(isOn)`: while a page is there that people leave and come back to. For the second-step setup, new recovery codes, and `Ask` in `fresh-auth.tsx`.
- While one is on, being away counts as too long only after **5 minutes**, or after the person's own grace time if that is longer. After that it locks like always. It counts if it ran when they left or when they came back.
- Some answers never come, such as when Android ends the window that waits for one. So an `errand(job)` **excuses one absence** and ends by itself after 5 minutes. A page with `useErrand` excuses each absence for as long as it is there.
- `Linking.openURL` gets none: nothing is lost there.
- The cover for the list of recent apps comes up on errands too.

What it costs: with "At once", someone who takes the phone within 5 minutes while the camera is open gets into the app. Without it, "At once" would not be usable.

### 3.8 Waits after wrong tries

| Way                                   | For                                           | Against                                                            |
| ------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------ |
| Only 10 tries, no waits               | Simple                                        | A child presses 10 times and the app is signed out within a minute |
| Same wait each time                   | Simple                                        | Either annoys at once, or never slows anyone down                  |
| **Waits that grow, and an end at 10** | A mistake costs nothing, guessing costs hours | A few more states to draw                                          |

| Wrong tries in a row | 1, 2 | 3    | 4     | 5     | 6      | 7      | 8      | 9      | 10       |
| -------------------- | ---- | ---- | ----- | ----- | ------ | ------ | ------ | ------ | -------- |
| Then wait            | none | 30 s | 1 min | 5 min | 15 min | 30 min | 1 hour | 1 hour | sign out |

`docs/03_TASK_FLOWS.md` already has 30 seconds after 3. All 10 take at least 2 hours 51 minutes. The chance to guess a random PIN in 10 tries is 1 in 100,000. For a PIN that many people take it is higher, hence 3.2.

- **The try is counted before it is checked**, and taken back if it was right. So nobody gets a free try by closing the app at the right moment. If the phone can't keep the count, nothing is checked (5.8).
- The wait runs from the last wrong try, by the time since the phone was started, with an ID of that start (`boot`). If the phone was started anew, or the ID is unknown, the wait **begins again in full**, once, and that is kept. So neither the clock, nor closing the app, nor a restart makes it shorter.
- Right, by PIN or quick way: `tries` is deleted.
- Changing the PIN and turning on the quick way use the same counter and the same waits. Otherwise an open app would be a place to guess without end.

**The tenth**: `signOut()` of `src/lib/api.ts`. That is the one way out of the app. It removes the tokens, the copy of the card, what widgets, watch and Siri have, the reminders, what is turned on for health apps, drafts and copies of files, and now the lock. It doesn't ask about doses that wait on a watch. Nothing on the server is deleted: after signing in again all records are there. Without a connection it still signs out here.

If the app is closed in the middle, `count` stays 10, and the next start goes on with signing out before it shows anything.

### 3.9 The picture in the list of recent apps

| Way                                                                                 | For                                                                           | Against                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A cover drawn by React                                                              | No native code                                                                | JavaScript may draw it too late for the picture, above all on Android                                                                                                                                       |
| `expo-screen-capture`                                                               | Ready-made                                                                    | On iPhone a blur, through which shapes can be seen, and it goes away before JavaScript can lock. On Android only `FLAG_SECURE`. Adds permissions for photos and for noticing screenshots **[read, 57.0.4]** |
| `FLAG_SECURE` on every Android phone                                                | Sure, also against recording and screen sharing                               | People can't take a picture of their own lab result for their doctor, nor show the app to someone who helps them from afar                                                                                  |
| **A small native cover of our own, and on Android the mildest switch that is sure** | Blocks only the picture in the list. Their own screenshots work on new phones | A little native code, for two systems                                                                                                                                                                       |

**Chosen: our own.**

- **Android 13 and later**: `setRecentsScreenshotEnabled(false)`. Android then makes no picture of the app for the list. Screenshots by the person still work.
- **Android 8 to 12** have no such switch, so there `FLAG_SECURE`, always. Setting it only while leaving is not reliable. The price, in plain words: on these older phones nobody can take a screenshot of the app. React Native gives the flag to its sheets too **[read]**.
- **The list while it is open.** Who opens that list from the app sees the app itself in it, still running, whatever the two switches above say: no picture was made, and Android hasn't paused the app. This was seen on an emulator with Android 17. All that the app hears is that its window lost the focus. So the cover comes then too. It goes by itself when the focus is back, unless the app has left meanwhile. It doesn't come for a sheet of our own, which takes the focus too, nor beside another app on a split screen. It does come below the drawer with the notifications and behind Android's own question for a finger.
- **Sheets and the large photo of an insurance card are windows of their own on Android**, above that of the app. So each window gets a cover. This needs Android 10. On 8 and 9 nobody can list those windows, and an open sheet stays uncovered while the app comes back; the list of recent apps has no picture there anyway (`FLAG_SECURE`). In the list that is opened from the app, the page is in sight for a fraction of a second, until the cover is there.
- **iPhone**: a view over the window as soon as the app is no longer in front (`willResignActive`), so it is also in the picture that iOS keeps.
- **Coming back.** The old page would be seen for a moment before JavaScript decides. So both phones get the cover when the app leaves, and **only JavaScript takes it away**, after the gate has drawn what belongs there. Android gets the view when the window pauses.
- **How it looks**: white with the sign of the app, the same as the splash screen. No words, so nothing to translate. iPhone uses the splash storyboard, Android its drawable.
- On the lock page there is nothing to hide, and the cover would flicker behind the question of Face ID. `setNeeded(false)` turns it off there. It is needed until JavaScript says otherwise, and `setNeeded(true)` comes **before** anything else is shown. If that happens while the app isn't in front, the cover comes at once, as the moment of leaving is over.
- Pictures of the phone's own assistant are **[check]**, and so is a sheet on an iPhone, which React Native draws in the same window.

### 3.10 The little native module

`modules/lock`, beside `modules/glance`, with the same way of building. It handles no secret. It has the cover, and the time since the phone was started.

```ts
// modules/lock/index.ts
export type Moment = {
  /** Another one after each start of the phone. Null if the phone doesn't say. */
  boot: string | null;
  /** Milliseconds since that start, also while the phone sleeps. */
  ms: number;
};
/** False in a build without the module. */
export const canCover: boolean;
export const now: () => Moment | null;
/** Whether the cover comes when the app leaves. It does until this is called with false. */
export const setNeeded: (isNeeded: boolean) => void;
/** Takes the cover away. Does nothing if none is there. */
export const lift: () => void;
```

|        | iPhone                                                                             | Android                                                                                         |
| ------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `ms`   | `mach_continuous_time()`                                                           | `SystemClock.elapsedRealtime()`                                                                 |
| `boot` | `sysctl` `kern.bootsessionuuid` **[check]**. Empty is null                         | `Settings.Global.BOOT_COUNT`                                                                    |
| cover  | `UIApplication.willResignActiveNotification`, a view as the last one in the window | `OnActivityEntersBackground`, and when the window loses the focus: a view on top of each window |
| always |                                                                                    | the two switches of 3.9, in `MainActivity.onCreate`, by `plugins/with-cover.js`                 |

The ID of the start stays on the phone and goes nowhere. Apple wants a reason for some functions that tell the time since the start. Whether this one is among them must be looked up before a build goes to the store **[check]**.

**Without the module**, such as in an older build, it is stricter and never looser: every "background" locks at once, errands too, and after a start of the app each wait begins again in full.

### 3.11 The number pad

|                      | Own pad                                  | Keyboard of the phone                                                           |
| -------------------- | ---------------------------------------- | ------------------------------------------------------------------------------- |
| Who sees the digits  | Only the app                             | On Android also whoever made the keyboard. It may offer to save it, or learn it |
| Looks                | Belongs to the page. Nothing jumps       | Comes from below, moves the page, and differs on each phone                     |
| Large text, one hand | Large keys in a known place              | Keys stay small                                                                 |
| Screen readers       | Each key is a button, slower than typing | People know theirs, and a password field hides what is typed                    |
| Keyboard at a cable  | Needs work of its own                    | Works                                                                           |

**Chosen: our own**, for the first row. Digits stand in their usual order. Mixing them would stop someone from reading the smears on the glass, but it makes each PIN slow, and very hard with a screen reader or with trouble remembering. An external keyboard can reach each key with Tab, and typing digits on it is not in this version.

### 3.12 While it is locked

| What                                          | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An upload or a save that runs                 | Goes on. It is not stopped and not sent again. Its answer lands in the draft of the form, which is in memory (`use-form.ts`), so after unlocking the form says failed or "We don't know if this was saved." If it was saved, the page that could say so is gone, so a notice does: "It's saved", and that they don't need to enter it again. It names nothing, and doesn't come for anybody else iOS may cut it off in the background, as today |
| Widgets, watch, Siri                          | The workers run on, with their own switches. So "Dose logged" works, and Siri still needs an unlocked phone. **The lock never opens because of any of them**                                                                                                                                                                                                                                                                                    |
| New numbers from the health app               | Not read. `BringInOnOpen` is on Home, so it runs after unlocking                                                                                                                                                                                                                                                                                                                                                                                |
| The question who is signed in                 | Goes on. If the account was closed or signed out elsewhere, the lock goes with it                                                                                                                                                                                                                                                                                                                                                               |
| Press on a widget, or Siri "Start a check-in" | The address waits in `open-from.ts`, as it does today for someone who has to sign in: 10 minutes, and only for the same person. After unlocking its page opens                                                                                                                                                                                                                                                                                  |
| `familia://card`                              | With a kept copy: that copy opens at once, without the PIN. Without one: it waits like the others                                                                                                                                                                                                                                                                                                                                               |
| Press on a reminder                           | The phone keeps the press (`getLastNotificationResponse`) until `OpensReminder` is there. So it opens Reminders after unlocking. Signing out throws it away, so it never opens for the next person. The reminder itself shows up as always, and never says what it is about                                                                                                                                                                     |
| Any other address or press                    | Opens the lock page and nothing else                                                                                                                                                                                                                                                                                                                                                                                                            |

After unlocking, the page from before comes back first, and the wanted one opens over it. Back then leads to the one from before.

A press never unlocks anything, and a press that waits is not named on the lock page: "Unlock to see your doses" would tell others that there are any.

### 3.13 Teen accounts

The same lock. A teen chooses a PIN of their own. No parent or guardian can see it, set it or learn that it was changed, and no message goes to them. A teen who forgets it signs in again, as everybody. Anything else would make the PIN a tool for someone else, and the teen accounts give parents no such right today. See question 6.

### 3.14 The website

**No PIN on the website in this version.** It is a browser. A PIN there would only be drawn by the page: whoever sits at the computer can read the cookie jar or the page itself, so it would promise more than it does. What it does today **[read]**: a session ends 30 days after it was last used, every device can be signed out from Devices, a page hides itself when someone else signs in, and risky changes ask for a new code.

Better for the website, later: sign out by itself after some time without use, and a choice "This is not my computer" when signing in. Nothing of the website changes now.

## 4. The code

### 4.1 `src/lib/lock`

```ts
// pin.ts: no phone, no storage
export const PIN_LENGTH = 6;
export type Weak = "same" | "run" | "repeat" | "common";
export function isPin(digits: string): boolean;
/** Null if it is good enough. */
export function whyWeak(pin: string): Weak | null;

// hash.ts
export type PinHash = { n: number; salt: string; hash: string }; // both hex
export const LEAST_N = 1024;
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean;
export function tuneCost(time?: () => number): Promise<number>;
export function makeHash(pin: string, n: number): Promise<PinHash>;
export function isSamePin(pin: string, kept: PinHash): Promise<boolean>;

// waits.ts: no phone, no storage
export const MOST_TRIES = 10;
export type Tries = { count: number; last: Moment | null };
/** In milliseconds. Anything that isn't a count from 0 to 9 waits for the longest time. */
export function waitAfter(count: number): number;
/** `isAnew`: the phone was started since, so the wait begins again, and `last` must be kept anew. */
export function waitLeft(
  tries: Tries,
  now: Moment | null,
): { ms: number; isAnew: boolean };

// away.ts
export const GRACES = [0, 60_000, 300_000] as const;
export type Grace = (typeof GRACES)[number];
export const USUAL_GRACE: Grace = 60_000;
export const ERRAND_MS = 300_000;
export function isTooLong(
  left: Moment | null,
  now: Moment | null,
  grace: Grace,
  isErrand: boolean,
): boolean;
export function errand<T>(job: () => Promise<T>): Promise<T>;
export function useErrand(isOn: boolean): void;
export function onErrand(): boolean;
/** They are back: what runs excuses no other absence. */
export function endErrands(): void;

// kept.ts: the five keys of 3.3, and nothing else reads or writes them
export type KeptPin = PinHash & { v: 1; owner: string; quick: string | null };

// quick.ts
export type QuickName = "faceId" | "touchId" | "android";
export type QuickAnswer = "yes" | "no" | "changed";
export function canQuick(): Promise<QuickName | null>;
/** Makes the secret, and gives its SHA-256. Fails if the person or the phone didn't agree. */
export function makeQuick(): Promise<string>;
/** Never fails. "no": still locked, for whatever reason. */
export function askQuick(sha: string): Promise<QuickAnswer>;
export function removeQuick(): Promise<void>;

// lock.ts: the one state, outside of React
export type LockView =
  | { is: "reading" }
  | { is: "cantRead" }
  | { is: "none" }
  | { is: "lost" }
  | { is: "locked"; quick: boolean; quickChanged: boolean; tries: Tries }
  | { is: "signingOut" }
  | { is: "open" };
export type PinAnswer =
  | { is: "right" }
  | { is: "wrong"; tries: Tries }
  | { is: "wait"; ms: number }
  | { is: "out" } // the tenth
  | { is: "cantCheck" };

export function useLock(): LockView;
/** What was tried wrong since the last right one, also for the pages in Me that ask for the PIN. */
export function useTries(): Tries;
/** For the part in Me. `setGrace` and `turnQuick` change them. */
export function useQuickOn(): boolean;
export function useGrace(): Grace;
/** How long they still have to wait now, in milliseconds. */
export function waitNow(tries: Tries): number;
export function readLock(owner: string): Promise<void>;
/** Only from "none". Fails if it can't be kept, and then nothing is left of it. */
export function makePin(owner: string, pin: string): Promise<void>;
/** Unlocks if it is right. */
export function tryPin(pin: string): Promise<PinAnswer>;
/** The same count and waits, but unlocks nothing: for Me. */
export function confirmPin(pin: string): Promise<PinAnswer>;
export function tryQuick(): Promise<QuickAnswer>;
/** Checks the old one itself once more, so that no page can leave it out. */
export function changePin(old: string, next: string): Promise<PinAnswer>;
export function turnQuick(
  isOn: true,
  pin: string,
): Promise<PinAnswer | { is: "refused" }>;
export function turnQuick(isOn: false): Promise<void>;
/** A longer one needs the PIN. Fails if it can't be kept, and then the old one stays. */
export function setGrace(grace: Grace, pin?: string): Promise<PinAnswer>;
/** Given to `atSignOut` once, at the end of this file. */
export function forgetLock(): Promise<void>;
/** Hears the phone, decides, and lifts the cover. Once, in `RootNavigator`, signed in or not. */
export function useLockWatch(): void;
```

Rules for the builder:

1. All changes go through one `oneByOne()` queue. Two presses of the sixth digit check once.
2. `tryPin` in this order: too many, then wait, then keep `count + 1` with `last`, then hash, then compare. Right: delete `tries`, then `open`.
3. Only `tryPin`, `tryQuick` and `makePin` can lead to `open`. Each asks at its end whether the same person is still signed in. The first two don't open while the app isn't in front (3.6).
4. Every error inside leads to a locked state. No `catch` leads to `open`.
5. At "background": keep `left = now()`. At "active": if `isTooLong`, `locked`, close the keyboard and clear notices. Then, in an effect after the gate has drawn, `lift()`. Also if nothing changed.
6. Without the module, lock at "background".
7. `grace` that can't be read counts as 0.
8. `forgetLock` also sets the state to `reading`, so that the next person begins anew.
9. `isTooLong` is true if one of the moments is null, if `boot` differs, or if the time went backwards.

### 4.2 Files

New:

| File                                                                                                                                                                                                                                                                                  | What                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile/src/lib/lock/{pin,hash,waits,away,kept,quick,lock}.ts`                                                                                                                                                                                                                   | 4.1                                                                                                                          |
| `apps/mobile/src/navigation/LockGate.tsx`                                                                                                                                                                                                                                             | `LockGate({ children })`                                                                                                     |
| `apps/mobile/src/navigation/when-unlocked.ts`                                                                                                                                                                                                                                         | When something can be read that couldn't be while the phone was locked                                                       |
| `apps/mobile/src/navigation/Workers.tsx`                                                                                                                                                                                                                                              | The workers, without a picture                                                                                               |
| `apps/mobile/src/screens/lock/LockScreen.tsx`                                                                                                                                                                                                                                         | 5.4 to 5.9                                                                                                                   |
| `apps/mobile/src/screens/lock/MakePinScreen.tsx`                                                                                                                                                                                                                                      | 5.1 to 5.3                                                                                                                   |
| `apps/mobile/src/screens/lock/{ChangePinScreen,QuickOpenScreen,AskLaterScreen}.tsx`                                                                                                                                                                                                   | 5.11, 5.10                                                                                                                   |
| `apps/mobile/src/screens/lock/OpeningTheApp.tsx`                                                                                                                                                                                                                                      | The part in Me, 5.10                                                                                                         |
| `apps/mobile/src/screens/lock/{AskPin,ChoosePin,ForgotPin,card-button}.tsx`, `quick-words.ts`                                                                                                                                                                                         | What the pages share: asking for the PIN, choosing one, the way out, the button for the card, and the names of the quick way |
| `apps/mobile/src/screens/named-sky.tsx`                                                                                                                                                                                                                                               | The sky with the name of the app, taken out of `SignInScreen.tsx`                                                            |
| `apps/mobile/src/screens/lock/{PinPad,Dots,LockFrame}.tsx`                                                                                                                                                                                                                            | The pad, the six dots, the frame with the sky                                                                                |
| `apps/mobile/modules/lock/{index.ts,expo-module.config.json}`, `ios/LockModule.swift`, `ios/Cover.swift`, `ios/FamiliaLock.podspec`, `android/build.gradle`, `android/src/main/AndroidManifest.xml`, `android/src/main/java/com/familia/lock/{LockModule,Cover}.kt`                   | 3.10                                                                                                                         |
| `apps/mobile/plugins/with-cover.js`                                                                                                                                                                                                                                                   | The two switches of Android, in `MainActivity`                                                                               |
| `packages/copy/src/features/phone-lock.ts`                                                                                                                                                                                                                                            | Section 6                                                                                                                    |
| `apps/mobile/tests/{lock-pin,lock-hash,lock-waits,lock-away,lock-quick,lock-gate,lock-screen,lock-me,lock-make}.test.tsx`, `tests/lock-kept.test.tsx`, `tests/lock-build.test.mjs`, `tests/lock-module.ts`, `tests/local-authentication.ts`, `tests/unlock.ts`, `tests/lock-page.tsx` | Section 8 and its stand-ins                                                                                                  |

Changed:

| File                                                                                                                                                              | What                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/navigation/RootNavigator.tsx`                                                                                                                                | 3.5                                                                                                                                                  |
| `src/lib/reminders/KeepReminders.tsx`                                                                                                                             | Split into `PlansReminders` and `OpensReminder`                                                                                                      |
| `src/screens/me/SecurityScreen.tsx`                                                                                                                               | `OpeningTheApp` at its top, and `useErrand` for setup and new codes                                                                                  |
| `src/features/me.ts`                                                                                                                                              | `security` gets `about: "phone.lock.me.about"`, and `more` gets `ChangePin`, `QuickOpen` and `AskLater`                                              |
| `src/features/areas.ts`                                                                                                                                           | `security` has its `about` on its row (`explains`)                                                                                                   |
| `src/lib/use-form.ts`, `src/lib/in-memory.ts`                                                                                                                     | The notice of 3.12, and nothing of a form for someone who signed out                                                                                 |
| `src/lib/me/fresh-auth.tsx`                                                                                                                                       | `useErrand` while it asks                                                                                                                            |
| `src/records/picked.ts`, `src/lib/reminders/phone.ts`, `src/lib/native-health.{ios,android}.ts`, `src/screens/me/EmergencyCodeScreen.tsx`                         | `errand(…)` around what opens something                                                                                                              |
| `src/screens/SignOutButton.tsx`                                                                                                                                   | Its asking becomes `useSignOut()`, which "Forgot your PIN?" uses too                                                                                 |
| `src/screens/me/EmergencyScreen.tsx`                                                                                                                              | One more line beside "Keep it on this phone" (5.12)                                                                                                  |
| `src/ui/Screen.tsx`                                                                                                                                               | `Foot` can be without its line above (`isPlain`). A page can end right above its foot (`endsAtFoot`), and say whether there is more below (`onMore`) |
| `src/screens/SignInScreen.tsx`                                                                                                                                    | Takes its sky from `named-sky.tsx`                                                                                                                   |
| `src/ui/Icon.tsx`                                                                                                                                                 | New signs: `face`, `finger`, `erase`. Lines of 1.75, as the others                                                                                   |
| `app.json`, `package.json`, `pnpm-lock.yaml`                                                                                                                      | The plugin, and `@noble/hashes` 1.8.0                                                                                                                |
| `packages/copy/src/en.ts`                                                                                                                                         | Takes in `phone-lock.ts`                                                                                                                             |
| `vitest.config.ts`, `tests/secure-store.ts`, `tests/crypto.ts`                                                                                                    | Stand-ins: options with `requireAuthentication`, `getRandomBytes`, `expo-local-authentication`                                                       |
| `tests/settings.test.mjs`, `tests/session.test.tsx`, `tests/screens.test.tsx`, `tests/open-from*.test.tsx`, `tests/glance-app.test.tsx`, `tests/account.test.tsx` | Tests that open the whole app first unlock it with the helper `unlock()`. What they check stays word for word                                        |
| `apps/mobile/README.md`, `docs/08_TRUST_AND_SAFETY.md` 2.7, `docs/03_TASK_FLOWS.md` (row 5 and "Error states")                                                    | Section 9                                                                                                                                            |

**Not changed**: `src/lib/api.ts`, `src/lib/at-sign-out.ts`, `src/lib/me/card-copy.ts`, `src/lib/me/follow-card.ts`, `src/navigation/open-from.ts`, `src/lib/glance/*`, everything in `targets` and `native`, the API and the website. `forgetLock` comes in by `atSignOut`, as every other feature. `RootNavigator` imports `lock.ts`, so it is known before the first `bootstrapSession`.

No file in `android/` or `ios/` of the app itself is ever committed.

## 5. The pages

**The frame** (`LockFrame`, built on `Screen is="alone" head="none"`, as signing in):

- On top the sky of this hour with the name of the app, as on the sign-in page. 200 dp, less if the page needs the room. Where less than 48 would be left there is none, and the name of the app stands in its place if there is room for that. With large text (`useLargeText`, 130 % or more) there is no sky, the name of the app stands in `label` and goes while there is something to say, the title grows to 150 % and no further, and the ways on move from below the pad to the end of the words that scroll, so that the pad has the room. **The emergency card is the exception**: its button then stands at the top of the page, above what scrolls, so that it is always in sight.
- With large text the page scrolls to a line that says what is wrong, how long they wait or what changed. While there is more to read below, the words fade out above an edge over the dots.
- White below. Title in `h1` with the role `header`, in the middle. One line in `textSoft` below it. Then the dots, then the pad.
- The line has the room of two lines from the start, so nothing jumps when it changes. Not with large text.
- The title and the line stand right above the dots, and what is free stands above the title: people look at the keys, and must see there what went wrong.
- **Dots**: six, 14 dp, 16 apart, ring 1.5 dp in `edge`. Entered: filled with `text`. They don't move, and nothing shakes when it is wrong.
- **Keys**: a grid of 3 by 4, each 64 dp high and at least 72 wide, 8 dp apart, pill, white, 1 dp `edge`. Digit in `display`. Pressed: `soft`, and the ripple on Android. The round shape is a view around the key: a view doesn't cut off its own ripple. Lower left: the quick way, if it is on, without an edge. Lower right: erase, without an edge. Long press on it erases all.
- After the sixth digit it checks by itself. There is no button to confirm.
- Ways on are `quiet` buttons below the pad, 16 dp from the lowest keys where the phone is high enough, and 8 on a small one.
- The one dark button of a page is not needed on the lock page. The pages that ask something else have one.
- Nothing on the lock page names the person: no name, no email, no picture.

Needed on 360 by 640 dp, without the bars of Android 568: sky 96, title 34, line 48, dots 16, pad 280, one way on 48, and 46 for the space between. It just fits. What doesn't fit scrolls, and the pad stays: it is the `foot` of the page.

### 5.1 Make a PIN

```
┌──────────────────────────────┐
│ ~~~~~~~~ sky of now ~~~~~~~~ │
│ {app}                        │
├──────────────────────────────┤
│         Make a PIN           │
│ You'll use it to open {app}. │
│                              │
│        ○ ○ ○ ○ ○ ○           │
│      1     2     3           │
│      4     5     6           │
│      7     8     9           │
│            0     ⌫           │
│      Emergency card          │  only with a kept copy
│          Sign out            │
└──────────────────────────────┘
```

- "Emergency card" stands here and in 5.2 too: nobody has to choose a good PIN and enter it twice while they need help.
- Hint below the line: "Six digits. Don't use your birthday."
- Too weak, in place of the line, in `alarm` with its sign, and the dots are empty: "Too easy to guess: all the same digit.", "Too easy to guess: digits in a row.", "Too easy to guess: it repeats.", "Too easy to guess: many people use it."
- It can't be kept: "This phone couldn't keep your PIN. Try again." It begins with the first step.

### 5.2 Enter it again

- Title "Enter it once more", no line. Way on: "Start again". Back on Android does the same.
- Different: back to 5.1 with "Those two were different. Choose a PIN again." in `alarm`.
- While it is kept (about a second): the dots stay full, the keys are off, the line says "Saving your PIN…".

### 5.3 Offer the quick way

Only if `canQuick()` has a name.

```
│  (face)                      │
│  Open with Face ID?          │
│  It's faster. Your PIN still │
│  works whenever you want.    │
│                              │
│  Anyone whose face is saved  │
│  on this phone can open      │
│  {app} with it.              │
│                              │
│  ( Use Face ID  )            │
│  Not now                     │
```

- Touch ID: "Open with Touch ID?" and "Anyone whose fingerprint is saved …". Android: "Open with your fingerprint or face?" and "Anyone whose fingerprint or face is saved …".
- It didn't work or was cancelled: "It isn't turned on. You can try again, or turn it on later in Me." Both buttons stay.
- With a kept copy of the card, one more line here or, without a quick way, as a page of its own with "Done": "Your emergency card opens without the PIN, because you keep a copy on this phone. You can change that on the page of the card."
- After that Home opens, or the page that was wanted.

### 5.4 Enter your PIN

```
┌──────────────────────────────┐
│ ~~~~~~~~ sky of now ~~~~~~~~ │
│ {app}                        │
├──────────────────────────────┤
│       Enter your PIN         │
│                              │
│        ● ● ○ ○ ○ ○           │
│      1     2     3           │
│      4     5     6           │
│      7     8     9           │
│    (face)  0     ⌫           │
│      Emergency card          │  only with a kept copy
│      Forgot your PIN?        │
└──────────────────────────────┘
```

- Checking: dots full, keys off, the line says "Checking…", at once. Waiting 300 ms before saying so isn't possible: the hash works in parts on the one thread that also draws.
- Right: the pages come at once. No tick and no words.
- "Emergency card" is a `second` button with the sign of the card, first among the ways on, so that help stands before everything else. Without a copy it isn't there, and nothing says that it could be.
- "Back" on Android leaves the app.

### 5.5 Wrong

- Dots empty. In place of the line, in `alarm` with its sign: "That's not your PIN. Try again."
- From the 3rd on a wait follows at once, so the line is that of 5.6, and "That's not your PIN." stands before it.
- No count is shown before the 7th: it would only tell a stranger how far they can go, and worry someone who mistyped.

### 5.6 Wait

```
│       Enter your PIN         │
│  (clock) Try again in        │
│  4 minutes.                  │
│        ○ ○ ○ ○ ○ ○           │
│   keys in `off`              │
```

- "Try again in 30 seconds.", "Try again in 1 minute.", "Try again in 4 minutes.", "Try again in 1 hour." Rounded up. Below a minute it counts each second.
- From the 7th on, one more line: "After 3 more wrong ones, you're signed out on this phone." It stays when the wait is over, until they have unlocked.
- When the wait is over the line says "You can try again now." until the next digit.
- Ink and not red: it is a fact and not a mistake. The quick way, the card and "Forgot your PIN?" still work.

### 5.7 The saved faces or fingerprints changed

The line says: "Face ID changed on this phone, so enter your PIN. You can turn it on again in Me." Touch ID and Android: "Touch ID changed on this phone, …", "Fingerprints or faces changed, …". All three fit in two lines. It stays until they have unlocked. No sign on the pad.

### 5.8 The phone can't read or keep

- Nothing to check against (`cantRead`): title "We can't check your PIN right now", line "This phone didn't give {app} what it keeps. Try again in a moment.", `main` "Try again", `quiet` "Forgot your PIN?". No pad. The emergency card stays, if it can be read.
- The try could not be counted: "We couldn't check that. Try again.", dots empty.

### 5.9 Forgot, ten tries, lost

"Forgot your PIN?" opens a sheet:

```
│  Sign out and start again?   │
│  We can't show you your PIN. │
│  Sign out here, sign in with │
│  a code from your email, and │
│  make a new one. You need a  │
│  connection and your email   │
│  for that. Your records are  │
│  safe.                       │
│  (the card, what waits)      │
│  What you typed and didn't   │
│  save is lost.               │
│  ( Sign out )                │
│  ( Keep trying )             │
```

- With a kept copy of the card: "The copy of your emergency card on this phone goes too. You can keep one again after signing in."
- If something from the watch or Siri waits, the lock page says only: "Something may not be saved yet. If you sign out now, it is lost." Anybody who holds the phone can press the button, and how much waits, and that it is about doses, is nobody else's business. On the pages in Me, behind the PIN, the sentences of `phone.out.signOut.*` stand there, except `phone.out.signOut.unread`.
- While signing out, for all three ways: "Signing out…" (`phone.signingOut`).
- Then the sign-in page. A notice says why, by `notice.show`: after ten tries title "You're signed out on this phone", text "There were 10 wrong PINs. Your records are safe. Sign in to make a new PIN." When it was lost: text "This phone doesn't have your PIN any more, such as after moving to a new phone. Sign in to make a new one."
- Notices are cleared when someone signs out, so these are shown after `signOut()` has finished, as `SignOutButton` does.

### 5.10 In Me

Me, "Sign-in security" is the right page, because it is the only one about getting in. Its row gets the note "Your PIN, and a second step for signing in". The part stands at the top of the page, above the second step. It asks no server, so it is also there without a connection. It is not there while the page shows codes or asks for one, and not while the page doesn't know how a change of the second step went: then it says only that. What became of a change, such as "The second step is on now", stands above both parts, or nobody would see it.

```
│  Opening {app}               │  h2
│  ┌──────────────────────────┐│
│  │ Change your PIN        › ││
│  │ Open with Face ID    (on)││
│  └──────────────────────────┘│
│  Anyone whose face is saved  │
│  on this phone can open      │
│  {app} with it.              │
│                              │
│  Ask again                   │  h3, OneChoice
│  ( At once ) (✓ After 1 min…)│
│  ( After 5 minutes )         │
│  When you come back to {app}.│
│  It always asks after it was │
│  closed.                     │
```

- Turning the quick way on leads to a page of its own, `QuickOpen`, with the pad first, "Enter your PIN", and then the phone asks. Off works at once.
- No quick way: no switch, but the line "To open {app} with your face or fingerprint, set that up in the settings of your phone, and allow {app} to use it."
- There is no row to turn the lock off, and the page doesn't explain that.
- A longer grace time leads to a page of its own, `AskLater`, which asks for the PIN (3.6). A shorter one counts at once. If it can't be kept, the old one stays chosen and the page says "We couldn't change this. Try again."

### 5.11 Change your PIN

A page of its own, `ChangePin`. Three steps in the frame without the sky: "Enter your PIN now", "Choose a new PIN", "Enter it once more". Same rules, same waits. At the end back to the page before, which says "Your PIN is changed." at its top (`sayNext`). The same PIN as before: "That's the PIN you have. Choose another one."

Ten wrong here sign out too. "Forgot your PIN?" is on the first step. The quick way stays as it was.

### 5.12 The emergency card

The kept copy opens as it does today without a connection: `KeptCardScreen`, with the number to call first. Closing it leads back to the lock page.

On the page of the card, beside "Keep it on this phone" and also where a copy is kept already, one more line: "The copy also opens without your PIN. Anyone who can unlock this phone can read it." This is new for people who keep a copy since before, so 5.3 tells them once too.

Nothing else of the card is there while it is locked: no change, no code, no sending.

**One step more for a helper.** If the quick way is on, the phone asks for a face or finger as soon as the lock page is there, over the button for the card. Someone who helps has to cancel that first. We leave it: without it, everybody who uses a face would press once more at each opening. Whether the cancel is easy to find is tried on real phones.

## 6. Words

New file `packages/copy/src/features/phone-lock.ts`, prefix `phone.lock.`. No key that exists is changed. `{app}` in the sketches is `APP_NAME`, put in when the file is read.

| Key                          | Text                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phone.lock.make`            | Make a PIN                                                                                                                                                                |
| `phone.lock.make.about`      | You'll use it to open {app}.                                                                                                                                              |
| `phone.lock.make.hint`       | Six digits. Don't use your birthday.                                                                                                                                      |
| `phone.lock.again`           | Enter it once more                                                                                                                                                        |
| `phone.lock.startAgain`      | Start again                                                                                                                                                               |
| `phone.lock.different`       | Those two were different. Choose a PIN again.                                                                                                                             |
| `phone.lock.saving`          | Saving your PIN…                                                                                                                                                          |
| `phone.lock.notKept`         | This phone couldn't keep your PIN. Try again.                                                                                                                             |
| `phone.lock.weak.same`       | Too easy to guess: all the same digit.                                                                                                                                    |
| `phone.lock.weak.run`        | Too easy to guess: digits in a row.                                                                                                                                       |
| `phone.lock.weak.repeat`     | Too easy to guess: it repeats.                                                                                                                                            |
| `phone.lock.weak.common`     | Too easy to guess: many people use it.                                                                                                                                    |
| `phone.lock.offer.faceId`    | Open with Face ID?                                                                                                                                                        |
| `phone.lock.offer.touchId`   | Open with Touch ID?                                                                                                                                                       |
| `phone.lock.offer.android`   | Open with your fingerprint or face?                                                                                                                                       |
| `phone.lock.offer.about`     | It's faster. Your PIN still works whenever you want.                                                                                                                      |
| `phone.lock.who.faceId`      | Anyone whose face is saved on this phone can open {app} with it.                                                                                                          |
| `phone.lock.who.touchId`     | Anyone whose fingerprint is saved on this phone can open {app} with it.                                                                                                   |
| `phone.lock.who.android`     | Anyone whose fingerprint or face is saved on this phone can open {app} with it.                                                                                           |
| `phone.lock.use.faceId`      | Use Face ID                                                                                                                                                               |
| `phone.lock.use.touchId`     | Use Touch ID                                                                                                                                                              |
| `phone.lock.use.android`     | Use fingerprint or face                                                                                                                                                   |
| `phone.lock.offer.failed`    | It isn't turned on. You can try again, or turn it on later in Me.                                                                                                         |
| `phone.lock.cardOpens`       | Your emergency card opens without the PIN, because you keep a copy on this phone. You can change that on the page of the card.                                            |
| `phone.lock.title`           | Enter your PIN                                                                                                                                                            |
| `phone.lock.prompt`          | Open {app}                                                                                                                                                                |
| `phone.lock.checking`        | Checking…                                                                                                                                                                 |
| `phone.lock.wrong`           | That's not your PIN. Try again.                                                                                                                                           |
| `phone.lock.wrong.only`      | That's not your PIN.                                                                                                                                                      |
| `phone.lock.left`            | After {count} more wrong ones, you're signed out on this phone.                                                                                                           |
| `phone.lock.left.one`        | After 1 more wrong one, you're signed out on this phone.                                                                                                                  |
| `phone.lock.wait.seconds`    | Try again in {count} seconds.                                                                                                                                             |
| `phone.lock.wait.second`     | Try again in 1 second.                                                                                                                                                    |
| `phone.lock.wait.minutes`    | Try again in {count} minutes.                                                                                                                                             |
| `phone.lock.wait.minute`     | Try again in 1 minute.                                                                                                                                                    |
| `phone.lock.wait.hour`       | Try again in 1 hour.                                                                                                                                                      |
| `phone.lock.wait.over`       | You can try again now.                                                                                                                                                    |
| `phone.lock.changed.faceId`  | Face ID changed on this phone, so enter your PIN. You can turn it on again in Me.                                                                                         |
| `phone.lock.changed.touchId` | Touch ID changed on this phone, so enter your PIN. You can turn it on again in Me.                                                                                        |
| `phone.lock.changed.android` | Fingerprints or faces changed, so enter your PIN. You can turn this on again in Me.                                                                                       |
| `phone.lock.cantRead`        | We can't check your PIN right now                                                                                                                                         |
| `phone.lock.cantRead.about`  | This phone didn't give {app} what it keeps. Try again in a moment.                                                                                                        |
| `phone.lock.cantCheck`       | We couldn't check that. Try again.                                                                                                                                        |
| `phone.lock.forgot`          | Forgot your PIN?                                                                                                                                                          |
| `phone.lock.forgot.title`    | Sign out and start again?                                                                                                                                                 |
| `phone.lock.forgot.about`    | We can't show you your PIN. Sign out here, sign in with a code from your email, and make a new one. You need a connection and your email for that. Your records are safe. |
| `phone.lock.forgot.card`     | The copy of your emergency card on this phone goes too. You can keep one again after signing in.                                                                          |
| `phone.lock.forgot.typed`    | What you typed and didn't save is lost.                                                                                                                                   |
| `phone.lock.forgot.unsaved`  | Something may not be saved yet. If you sign out now, it is lost.                                                                                                          |
| `phone.lock.forgot.no`       | Keep trying                                                                                                                                                               |
| `phone.lock.out`             | You're signed out on this phone                                                                                                                                           |
| `phone.lock.out.tries`       | There were 10 wrong PINs. Your records are safe. Sign in to make a new PIN.                                                                                               |
| `phone.lock.out.lost`        | This phone doesn't have your PIN any more, such as after moving to a new phone. Sign in to make a new one.                                                                |
| `phone.lock.erase`           | Erase                                                                                                                                                                     |
| `phone.lock.entered`         | {count} of 6 entered                                                                                                                                                      |
| `phone.lock.me.about`        | Your PIN, and a second step for signing in                                                                                                                                |
| `phone.lock.me.title`        | Opening {app}                                                                                                                                                             |
| `phone.lock.me.change`       | Change your PIN                                                                                                                                                           |
| `phone.lock.me.faceId`       | Open with Face ID                                                                                                                                                         |
| `phone.lock.me.touchId`      | Open with Touch ID                                                                                                                                                        |
| `phone.lock.me.android`      | Open with fingerprint or face                                                                                                                                             |
| `phone.lock.me.noQuick`      | To open {app} with your face or fingerprint, set that up in the settings of your phone, and allow {app} to use it.                                                        |
| `phone.lock.me.grace`        | Ask again                                                                                                                                                                 |
| `phone.lock.me.grace.now`    | At once                                                                                                                                                                   |
| `phone.lock.me.grace.one`    | After 1 minute                                                                                                                                                            |
| `phone.lock.me.grace.five`   | After 5 minutes                                                                                                                                                           |
| `phone.lock.me.grace.about`  | When you come back to {app}. It always asks after it was closed.                                                                                                          |
| `phone.lock.me.failed`       | We couldn't change this. Try again.                                                                                                                                       |
| `phone.lock.change.old`      | Enter your PIN now                                                                                                                                                        |
| `phone.lock.change.new`      | Choose a new PIN                                                                                                                                                          |
| `phone.lock.change.same`     | That's the PIN you have. Choose another one.                                                                                                                              |
| `phone.lock.change.done`     | Your PIN is changed.                                                                                                                                                      |
| `phone.lock.card.noPin`      | The copy also opens without your PIN. Anyone who can unlock this phone can read it.                                                                                       |

New in `en.ts`: `form.savedMeanwhile`, "It's saved", and `form.savedMeanwhile.about`, "What you sent before is saved now. You don't need to enter it again." (3.12).

Used as they are: `action.signOut`, `action.notNow`, `page.tryAgain`, `phone.signingOut`, `phone.home.emergency`, `phone.day.done`, `phone.out.signOut.lost`, `.unsure`, `.watch`, and `permission.faceId`, which already says "uses Face ID to unlock the app and protect your health data".

## 7. For everybody

- **Digits** are buttons with their digit as the name. Pressing one never says it again. The screen reader of the phone itself reads the key under the finger, as it does on the phone's own lock. We can't turn that off without making the pad useless. Headphones help, or the quick way.
- **Dots** are one element, "2 of 6 entered", a polite live region. It never says which digits, also not when one is erased. An iPhone doesn't notice that they change, so there the app announces it with each press. Android says it by itself, but not when they are emptied after an answer: that would talk over what was wrong.
- **Errors, waits, the end of a wait, and that the saved faces or fingerprints changed** are announced once. The seconds that count down are not.
- When a page of the lock takes the place of another one, the focus goes to its title.
- At 200 % text on 360 by 640 dp: no sky, title and line scroll, the pad and the button for the card stay in sight and each key can be pressed. Digits grow to 160 % and no further, because they must fit their key. That is an exception like the tab bar.
- All keys are at least 64 by 72 dp, all ways on 48.
- Nothing is told by colour alone: dots are empty or full, a problem has its sign, keys that are off are also said to be off.
- Nothing moves, so there is nothing for "reduce motion" to stop.
- No time limit for typing.
- Every state has a picture at 100, 130 and 200 %, by day and by night, before it is called done.

## 8. Tests, first

Written before the code, with vitest. The stand-in for the secure store learns options, a change of fingerprints, a cancel and "locked".

**`lock-pin`**: 000000, 999999, 123456, 654321, 890123, 210987, 121212, 123123, 112233 are refused with the right reason. 402817 and 135790 are not. Five digits, seven, letters and digits of other alphabets are no PIN.

**`lock-hash`**: the published scrypt values (RFC 7914) come out. Same PIN twice gives two salts and two hashes. Right is yes, one digit off is no. `sameBytes` with another length is no, and looks at every byte (counted with a proxy). `tuneCost` with a pretend clock takes the highest `N` within 600 ms, and never less than 1024. The PIN is nowhere in what is kept, also not as part of a longer text.

**`lock-waits`**: the whole table of 3.8. The wall clock set a day back and a day forward changes nothing. Closing the app changes nothing. A new start of the phone begins the wait again, once. Unknown `boot` the same. A count that makes no sense waits for the longest time.

**`lock-away`**: 59,999 ms stays open and 60,000 locks. 0 and 5 minutes the same. Time that went backwards, no module, another `boot`: lock. "Inactive" alone never locks. An errand of 4:59 stays open and 5:00 locks, also with "At once". An errand that fails ends.

**`lock-quick`**: cancelled, not recognized, locked out, and any other error: locked, still on, no try counted. `null` and a wrong secret: turned off, and the page says why. After a real yes: open, tries gone. It asks once by itself, and not again after the "active" of its own question. Turning it on without the PIN is not possible. A failure while turning it on leaves no secret.

**`lock-gate`**, with the whole app:

1. Cold start with a PIN: only the lock page. No health page was ever made: a counter in `MainNavigator`'s stand-in is 0, and not only "not seen".
2. Signed in without a PIN: `MakePinScreen`, and no health page before the end.
3. Back after 2 minutes: the pages are gone. After unlocking, the same page and what was typed are there again.
4. Each of the three addresses, by a widget, by Siri and as the address of the start: nothing opens before unlocking, then its page, once.
5. A press on a reminder: the same. For another person who signs in: never.
6. `familia://card` with a copy opens the copy, without one waits. The copy of someone else never opens.
7. "Emergency card" is on the lock page only with a copy. After "Remove it from this phone" it is gone.
8. While locked, the workers run: an action of the watch is sent, widgets are written, reminders are planned. Nothing is drawn.
9. A save that ends while locked is shown after unlocking, and not sent twice.
10. A notice that comes while locked waits.
11. `cantRead` never opens anything, never signs out, and goes on when the phone is unlocked.
12. `has` without `pin`: signed out, with its words.
13. The cover is lifted only after the gate has drawn, and `setNeeded(true)` comes before the pages.

**`lock-screen`**: each state of section 5 with its exact words. The tenth wrong one calls `signOut` once, and the widgets, watch, reminders, drafts and card are gone with it. Closed in the middle: the next start goes on. No free try: the count is kept before the hash begins. No label, text or announcement ever holds the PIN. At 200 % the pad is in sight.

**`lock-make`**, **`lock-me`**: both steps, different ones, weak ones. Changing needs the old PIN, and shares the waits. The part is there without a connection, and while codes are shown it is not.

**`session`**: signing out and a session that ended both remove all five keys.

**`lock-build`** (`.mjs`): prebuild twice gives one change in `MainActivity`, beside the one of `with-glance.js`. `FLAG_SECURE` only below Android 13. The plist has our words for Face ID. The list of permissions in `settings.test.mjs` is complete, with `USE_BIOMETRIC` and `USE_FINGERPRINT` and their reasons.

**By hand, on a real iPhone and two Android phones (one with 12 or older, one with 13 or newer)**: add a finger or a second face, then open. Cancel. Five wrong faces. Refuse Face ID for the app. The picture in the list of recent apps, also with an open sheet. Coming back after two minutes: no old page for an instant. Restart during a wait. Camera with "At once". Siri "Log a dose" while the app is locked. TalkBack and VoiceOver through each state. The time of the hash. Moving to a new iPhone with a backup.

**Added after three reviews**: a window that Android made anew; a PIN or a face that is right while the app is at the back; digits that were typed before they left; an errand that never ends; a longer grace time without the PIN; each errand by itself (the link of the card, the emailed code, new recovery codes); a grace time that can't be read; a build without the module (`lock-old-build`); another person signed in meanwhile; an unknown start of the phone after the app was closed; how each of the five keys is kept; the keyboard that closes; the focus on the title of a new step; the cover over the open card; and that the count is kept while the hash still runs.

No test here runs Swift or Kotlin. The cover is tried by hand.

## 9. Texts that describe the app

- **`apps/mobile/README.md`**: a new part "The lock" with 3.3, 3.5, the rule "only three functions can open it", how a new page that sends people away uses `errand`, and that the iPhone Simulator doesn't really ask for a face. The sentences about what signing out removes, and "The only health data that the app keeps", get the lock beside them. The PIN is no health data.
- **`docs/08_TRUST_AND_SAFETY.md` 2.7**: "on every open by default" becomes: at each cold start, and after 1 minute away, which the person can change.
- **`docs/03_TASK_FLOWS.md`**: row 5 says that the PIN is needed and the quick way is offered. The error line gets the waits of 3.8.
- **Privacy and help words**: looked for. No legal text says what the phone keeps. Only the words about the emergency card do, and they get the line of 5.12. The list of permissions for the stores gets Face ID and fingerprint: "To open the app. The face or fingerprint stays with the phone, and {app} never gets it."

## 10. Order of the work

1. `pin`, `hash`, `waits`, `away`, `kept`, with their tests. Only JavaScript.
2. `modules/lock` and `with-cover.js`. Builds for both phones.
3. `quick` and `lock`, with the stand-ins.
4. The gate, the workers, the split reminders. All old tests pass with `unlock()`.
5. Pages and words. Pictures of every state.
6. Me, changing the PIN, errands.
7. README and documents. Then the list by hand of section 8.

A version goes to people only with all seven. A gate without the cover, or a PIN without the waits, would promise too much.

## 11. What it protects against

| Someone who …                                                          | Protected?                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| gets the phone unlocked and opens the app, such as a child or a friend | Yes, unless it was used within the grace time                                   |
| looks through the recent apps                                          | Yes **[check]**                                                                 |
| knows the code of the phone                                            | Yes for the app itself. But see the first two lines of section 12               |
| tries PINs                                                             | Yes: 10 tries over nearly three hours, then nothing is left here                |
| changes the clock, closes the app, restarts the phone                  | Yes: no wait gets shorter                                                       |
| adds their own finger or face to the phone                             | Yes: the quick way goes off, and turning it on needs the PIN                    |
| presses a widget, a reminder, or uses Siri or a link                   | Yes: no page opens before the PIN. Only the kept card does, if it was turned on |
| restores a backup on another phone                                     | Yes: the PIN isn't in it, and the app signs out                                 |

## 12. What it does not protect against

Say none of this away, in the app or in a store.

1. **Someone with the unlocked phone who can open the email on it.** "Forgot your PIN?" and a code from the email lead in. The second step helps, from a week after it was turned on, and only if its codes are not on the same phone. And because the phone keeps its ID, no "new device" email is sent.
2. **Someone who has the phone unlocked and knows the PIN**, or whose face or finger is saved on it. Also someone who makes the person unlock it. There is no second PIN that shows an empty app.
3. **Someone who watches** the PIN being typed, or hears which keys a screen reader names.
4. **A phone that was broken open** (rooted or jailbroken), or has a harmful app with the rights of a helper. Such an app can read the screen, or make the lock say yes.
5. **The grace time**, and up to 5 minutes on an errand.
6. **What stands outside the app**: widgets, the watch, Siri, reminders and the emergency card keep their own switches. A document that was opened in the browser is a file there.
7. **The website**, on this phone or elsewhere.
8. **Screenshots** that the person took themselves, and a screen that they share. On Android 12 and older they can do neither.
9. **Our server and the account.** The lock is about this phone only. Signing out a lost phone from another device is still the right thing to do.
10. **Denial**: anyone who holds the unlocked phone can sign the person out, by 10 tries or by "Forgot your PIN?". It costs them a sign-in, what was typed and not saved, and doses from a watch that were not sent yet.

## 13. Not in this version

- Turning the lock off, a longer PIN, letters, or a pattern.
- A PIN for the website.
- "Lock now", and locking by itself while the app is open and nobody touches it. The phone does that.
- Asking for the PIN now and then from people who always use their face, so that they don't forget it.
- A second PIN for someone who is being forced ("duress mode" in `docs/08`).
- Mixed digits, and typing digits on a keyboard at a cable.
- Telling the person by email that there were 10 wrong tries.
- A lock for the watch app. It uses the code of the watch.
- Dark mode, as everywhere in the app.

## 14. Questions for the owner

Nothing waits for an answer. Each goes on with the default.

| #   | Question                                                                                                                                                                                                     | Default                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| 1   | **Email on the same phone**: whoever holds the unlocked phone can get in with a code from the email. Should the app recommend the second step right after the PIN is made? It needs a page more at the start | No page more. The second step stands directly below the PIN in Me. We do recommend looking at this soon |
| 2   | **Grace time**: 1 minute, although `docs/08` once said "on every open"?                                                                                                                                      | 1 minute, and everyone can choose "At once"                                                             |
| 3   | **Ten wrong tries sign out**. A child can cause that, in about three hours. Is it still right?                                                                                                               | Yes, 10                                                                                                 |
| 4   | **Android 12 and older**: no screenshots at all there, because nothing milder is sure. Or let those phones show the page in the recent apps?                                                                 | No screenshots there                                                                                    |
| 5   | **Emergency card**: people who keep a copy since before get it on the lock page without being asked again. They are told when they make the PIN. Should it be off until they say yes?                        | It is there. Help counts more, and they chose to keep it in reach                                       |
| 6   | **Teens**: a parent can't reset or see the PIN. Right?                                                                                                                                                       | Right                                                                                                   |
| 7   | **Face or fingerprint**: anyone saved on the phone can open the app. Offer it all the same?                                                                                                                  | Yes, with that sentence beside it, and off until they turn it on                                        |
| 8   | **"New device" email** after "Forgot your PIN?" or 10 tries: should the phone then count as a new one, so that the person hears of it? It needs a small change in `api.ts`                                   | Not in this version                                                                                     |

## 15. What was looked at, and what was not

Read here, in the installed versions: `expo-secure-store` 57 (Swift and Kotlin), `expo-local-authentication` 57 (both), `expo-crypto` 57 (its interface and its Swift), how React Native 0.86 says "background" on Android and how its sheets take `FLAG_SECURE`, and `expo-screen-capture` 57.0.4 from a downloaded package that is not in the project. The times of 3.1 were measured on a server.

Since then the app ran twice on an emulator with Android 17, in a release build, with a made-up account.

- **The first time** found three faults, now repaired: the app stopped as it started, because Android answers null to a native call without an answer; the list of recent apps showed the page; and the keys were square while they were pressed.
- **The second time**, after three reviews: with an open sheet, the list of recent apps shows the cover; the size of the text changed while the app was away for 62 seconds, and the lock page was there; a longer grace time asks for the PIN; at 200 % on 360 by 640 dp the card button, a wrong PIN and a wait are in sight; the card opens from there. The times of the hash are in 3.1.

**Not done, and to do before a version goes to people:**

- **Nothing ran on an iPhone or in the Simulator. The Swift code was never even compiled.** That includes the cover.
- Nothing ran on a real Android phone, nor on Android 8 to 16.
- A fingerprint or a face, ten wrong PINs and a press on a reminder were tried only in tests with a pretend phone. So was a PIN that is right just as the app goes to the back, and nobody listened to TalkBack or VoiceOver.
- The time of the hash on a cheap phone (3.1).
- The large photo of an insurance card was not opened on the emulator. It is the same kind of window as the sheet.

Apple's and Google's documents were not opened for this; what is said about their systems beyond the code above is from knowledge and has a **[check]** where the design leans on it. Pictures of most states were drawn in a browser with `react-native-web`: at 100 %, some at 130 and 200 %, some by night. Not every state has one in every size. Three reviews looked at the code; no person has reviewed this text.
