# Phone test rig

Shows the Familia phone app running behind sign-in on a leased Android emulator (TestMu Embody), with a
throwaway server that holds one made-up account. Nothing here is part of the product or its repo.

## In one command

```bash
./rig phone-run --commit <commit>     # default: the repo's HEAD
./rig server-down                     # ends whatever is left. Safe to repeat
```

It builds what is missing, leases one emulator, starts the API on it, installs the app, signs in with a
one-time code, and saves Home, Records, Add, Family and Me to `shots/`: a `.png`, and a `.txt` with the UI
tree. With everything built it takes about a minute and costs 1 or 2 credits.

## Needs

- Ubuntu 24.04 (x86-64) with Node 22.15 or later, pnpm 9.12, Java 17, the Android SDK with an NDK in
  `ANDROID_HOME` (default `/opt/android-sdk`), `zip`, `unzip`, `xz` and `curl`.
- For `server-up` only: `apt install postgresql-16 redis-server` (their files are copied, not started).
- The repo in `/home/user/Familia` (or `FAMILIA_REPO`), and the Embody SDK in
  `../embody/node_modules/@testmuai/embody-sdk` (or `EMBODY_SDK`: the package's folder).
- Embody credentials. On the machine this was made on, the proxy adds them. Elsewhere export
  `LT_USERNAME` and `LT_ACCESS_KEY`. The rig never prints or stores them.

The repo's own files are never touched: the rig builds in `src/`, a detached worktree of its own, which the
repo's `.git` lists. Its build cache is in `build/turbo`. One command at a time can use `src/`; a second one says so.

## Commands

| Command                                              | What it does                                                                                                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./rig app-build [--commit c] [--address https://…]` | Builds the APK of a commit once, then writes the server's address into a copy in 1 or 2 seconds: `build/familia.apk`                                                              |
| `./rig phone-run [--commit c] [--minutes 15]`        | See above                                                                                                                                                                         |
| any of them with `--patch my.patch`                  | The app with a change that is not committed (only `apps/mobile/src`, `tests`, `App.tsx`; what it changes in `apps/web` is not on the phone). For `app-build`, `phone-run`, `walk` |
| `./rig walk my-script.mjs [options]`                 | Runs a script of yours that uses `phone.mjs`. `example-walk.mjs` and `clock-walk.mjs` (Home by night and by day) are two                                                          |
| `./rig server-up [--commit c] [--minutes 30]`        | The server on an Ubuntu machine of its own, with a temporary public https address                                                                                                 |
| `./rig code`                                         | The newest sign-in code, while a server is up                                                                                                                                     |
| `./rig server-down`                                  | Ends every lease of the rig, the phone's too                                                                                                                                      |

`credits.jsonl` has what each lease cost.

## Where the server runs

**On the phone itself (default).** The account that this was made with may hold **one lease at a time**
(`CONCURRENCY_LIMIT_REACHED` otherwise), so a server on another machine and a phone can't be up together.
The emulator is a full arm64 Linux below Android, so `phone-run` starts Postgres 16, Redis and the API there
as the `shell` user, in `/data/local/tmp/rig`. The app reaches it at `http://127.0.0.2:3000`. That is the phone
itself: the app would turn `localhost` and `127.0.0.1` into the developer's computer (`src/lib/address.ts`).
The API, Postgres and Redis listen only on the phone's own
127.x addresses (`on-lease/loopback.cjs` sees to it for the API), so nothing is reachable from outside. `phone-tools.sh` packs the programs, and `on-lease/android-shim.c`
stands in for the two things that they miss on Android.

**On a machine of its own (`server-up`).** For an account with two or more parallel leases, and for testing the
API or an app on another device. It gets a Cloudflare quick tunnel: a random https name, no account, gone with
the machine. If such a server is up, `phone-run` and `open()` use it instead. **The two together have never been
run**, because of the limit above. Each half has.

## The account and its codes

- The account is new each time: "Rosa Testperson", `rosa.<random>@example.com`. It is made with the same three
  requests as the website's sign-up pages (`signUp` in `apps/web/e2e/people.ts`), so no website is needed and
  nothing is written into the database by hand.
- The API runs with `NODE_ENV=development` and the repo's own `DEV_PRINT_OTP=1`: it writes codes to its output
  instead of emailing them. The rig reads them there, with the lease's own access. In production the API refuses
  to start with that setting, and no code of the app or the API is changed for the rig.
- All passwords and keys are made on the leased machine and never leave it. `state.json` (0600) has the address,
  the lease and the test account.
- **Never enter real data.** Sign-in codes stand in the log of a throwaway machine.

## The address in the app

The app takes its addresses from one file in the APK, `assets/app.config`, which `app.config.js` fills at build
time. `app-build` replaces them in a copy, and signs it with Android's public debug key. The other ways are
worse: a setting in the app to change the server could end up in a real build and send someone's records
elsewhere, and a Gradle build for each address takes minutes. This one needs no change to the app, and can't
affect a real build: a changed APK no longer has the owner's signature.

It is a release build with `EXPO_PUBLIC_ENV=development`, so it runs as fast as the real one, and allows http.

## Writing a script

```js
import { open, signIn } from "./phone.mjs";

const phone = await open({ commit: "HEAD", minutes: 10 });
try {
  await signIn(phone); // up to Home
  await phone.tap("Records"); // a text or label, or a ref such as "@e7" from tree()
  await phone.waitFor("Medications"); // or a list: answers which one came
  await phone.tap("Sign out", { scroll: true });
  await phone.type("Penicillin", { field: 0 }); // the first text field on the screen
  await phone.hideKeyboard();
  await phone.back();
  await phone.screenshot("name"); // shots/name.png and name.txt
  console.log(await phone.tree(), await phone.log());
} finally {
  await phone.close(); // always: it costs 1 credit a minute
}
```

`phone.lease` is the SDK's own object, for the rest (rotate, record, long press). A failed `tap` or `waitFor`
saves `shots/failed.png`; it stays there until the next one that fails.

## Fixes for the app

Made for 288a86d. Apply them in the repo with `git apply app-fixes.patch app-config-fix.patch`. Pictures from
before and after are in `shots/before-fix` and `shots/after-fix`.

- `app-fixes.patch`: text of a tab ran through the clock; so did Home, where white signs also stood on white;
  the sign-in screen asked for the email after the code was sent; and Home said "1 now" of a record whose status
  nobody stated (now "1 on your list", on the website's Home too).
- `app-config-fix.patch`: a second `expo prebuild` without `--clean` added the same entries to the Android
  manifest again, and two tests failed wherever the Android project had been made. Not for `--patch`.
  Without it, two of the mobile tests fail in `src/`, for that reason alone.

An interrupted command can leave a `--patch` in `src/`. The next one takes it out before it does anything.

## Limits

- The first Android build takes about 7 minutes here, longer with empty caches. The next commit takes 1 or 2.
- A lease ends by its own time limit (at most 30 minutes) and after 10 minutes without a call, also if this
  computer dies. `Ctrl+C` releases it too.
- No website, document worker, notifier, email or S3. Links to the website open an address with no pages, and
  the text of uploaded documents is not read.
- arm64 only, Android 17 by default. Nothing here says how the app is on an iPhone.
- Costs: emulator 1 credit a minute, Ubuntu 0.2.

## If something fails

| What                               | Do                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `A phone may still be up`          | `./rig server-down`                                                                         |
| `CONCURRENCY_LIMIT_REACHED`        | Another lease of the account is running, maybe someone else's. The rig ends only its own    |
| `assets/app.config has no address` | The app keeps its address elsewhere now: change `addressed()` in `app-build.mjs`            |
| The API does not start             | Its last lines are in the error. A new setting it needs goes into both `on-lease/start*.sh` |
| `src has changes of its own`       | Someone edited the rig's worktree. Save or drop them there                                  |
