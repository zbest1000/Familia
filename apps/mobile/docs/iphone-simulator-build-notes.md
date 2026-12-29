# FAMILIA on the iOS Simulator (TestMu Embody Mac), first done 2026-12-29 at cdff2a3

## Machine (seen on a real lease)

- Templates for this account: macos-goldengate (iOS 27.0, 27.1), macos-tahoe (26.0), macos-sequoia (no iOS version listed), ios-simulator.
- `macos-tahoe` was the only one leased: **1 credit a minute**, ready in 1 s, macOS 26.4, arm64, 7 cores, 8 GB, 30 GB free,
  Xcode 26.2 (17C52), iOS 26.0 and 26.2, Ruby 2.6, git. **No Node, CocoaPods or Homebrew**, no sudo. 10 GB network a lease.
  The prices and Xcode of the other templates were not checked.
- At most 1800 s a lease on this account (`max_lease_seconds`); extending does not go past it. Nothing outlives a lease:
  the SDK has no cache or snapshot. Files go in and out with `lease.fs` (80 MB in about 5 s), so keep the product here.
- The SDK has no balance call. `mcp.mjs credits_balance` (the same service's MCP server) has it.

## Times of the first run (one lease, 22 credits)

upload 10 s, Ruby + CocoaPods 10 s, pod install 71 s, xcodebuild 6 min, simulator boot 75 s.

## Files here

- `m` / `m.mjs`: the Mac from the command line: up, sh, put, get, boot, install, launch, shot, tree, tap, type, slow, swipe, info, **down**.
- `tree.txz`: pruned workspace (pnpm --prod, isolated) with the made `ios/` folder. `js.tgz`: the bundle as Hermes bytecode.
- `node.gz` (Node 22.24 darwin-arm64), `mac-ruby.tgz` (Homebrew's portable Ruby 3.4.5 with CocoaPods 1.17), `build.sh`.
- `server.txz`: Node, Postgres 16, Redis, Prisma engines for darwin-arm64, the API, `start-mac.sh`, `account.mjs`.
- `familia-sim.zip`: the built app (Release, arm64 simulator, API at http://localhost:3000). `logs.tgz`: pod and Xcode logs, Podfile.lock.

## Only look at the built app: `./restore-and-run.sh` (put together from the steps below; not yet run as one script)

## Build again

    ./m up macos-tahoe; H=$(./m sh 'echo $HOME' | head -1); ./m sh 'mkdir -p ~/f/bin ~/f/tree ~/f/jsb'
    ./m put tree.txz $H/f/tree.txz; ./m put js.tgz $H/f/js.tgz; ./m put node.gz $H/f/node.gz; ./m put mac-ruby.tgz $H/f/ruby.tgz; ./m put build.sh $H/f/build.sh
    ./m sh 'cd ~/f; tar -xf tree.txz -C tree; tar xzf js.tgz -C jsb; gunzip -c node.gz > bin/node; chmod +x bin/node; tar xzf ruby.tgz' 200
    ./m sh 'cd ~/f; nohup bash build.sh >/dev/null 2>&1 &'      # look at ~/f/steps.log until "done"
    ./m get $H/f/app.zip familia-sim.zip

The restored Ruby archive itself was not tried on a second Mac. If it fails:
`curl -fsSL https://github.com/Homebrew/homebrew-portable-ruby/releases/download/3.4.5/portable-ruby-3.4.5.arm64_big_sur.bottle.tar.gz | tar xz -C ruby --strip-components=2`, then `gem install cocoapods -N` (8 s).

## A new commit: make tree.txz and js.tgz again (here, on Linux)

1. `git archive` of package.json, lockfile, workspace file, .npmrc, tsconfig.base.json, tools, apps/mobile and packages copy, domain, records, sdk,
   tokens, ui-mobile, tsconfig, eslint-config into `tree/`; add `dist` of copy, domain, records, sdk, tokens.
2. `pnpm install --frozen-lockfile --ignore-scripts --filter '@familia/mobile...'`
3. in apps/mobile: `EXPO_PUBLIC_ENV=development npx expo prebuild --platform ios --no-install`
4. `npx expo export:embed --platform ios --dev false --entry-file index.js --bundle-output X/main.jsbundle --assets-dest X --minify true`,
   then hermesc (linux64-bin of hermes-compiler) `-emit-binary -O -w -out main.hbc main.jsbundle`; ship it under the name main.jsbundle.
5. remove every node*modules, `pnpm install --prod …`, and tar without ReactAndroid, lightningcss-*, \_.map, tests, linux/win hermesc.
   If only JS changed, no Xcode is needed: replace main.jsbundle and assets in FAMILIA.app on the Mac and sign again with
   `codesign -f -s - --preserve-metadata=entitlements,flags` (build.sh does just that after the build).

## Traps

- `pod install` can't finish on this Linux machine: its network refuses cdn.jsdelivr.net and repo.reactnative.dev. On the Mac it works as it is.
- Keep signing on (`CODE_SIGN_IDENTITY=-`): HealthKit and the keychain need the entitlements.
- `simctl boot` of iOS 26.2 works, but the SDK drives only 26.0 on macos-tahoe, and only iPhones: boot with `./m boot`. iPad: `simctl io <udid> screenshot`.
- `./m type` is faster than a person and mixes up letters in this app. Use `./m slow` (about 0.37 s a key).
- Day sky: `SIMCTL_CHILD_TZ=Pacific/Honolulu xcrun simctl launch booted com.familia.app`. Large text: `simctl ui booted content_size accessibility-extra-large`.
- "Can't reach the server": `pkill -STOP -f dist/main.js`, and `-CONT` to go on.
- Sign-in code: `grep -F 'purpose=signin code=' ~/rig/log/api.log | tail -1`.
