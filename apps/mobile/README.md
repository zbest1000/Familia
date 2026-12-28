# @familia/mobile

The phone app: React Native through Expo (SDK 57), TypeScript and React Navigation. It has no analytics or crash reporting package.

- Works: signing in, with the second step for people who turned it on on the website, and the home screen, which names up to five current medications, only counts the sensitive ones and the rest, and asks again when the app comes back to the front. Not built: health records, check-ins (the screen exists, but nothing opens it), insights, settings (so also turning the second step on or off), documents, Apple Health and Health Connect.
- Accounts are made and finished on the website. "New here? Create an account" opens its sign-up in the browser. Someone whose account is not ready, or not any more, gets a screen that says what to do in place of the tabs (`src/lib/account.ts`). The app asks for the state of the account when it starts, when it comes back to the front, and when the API answers `account_not_ready`.
- The Family tab shows only if the API says `familyEnabled` (`GET /users/me`).
- The app's name and the texts of the permission questions come from `@familia/copy`, through `app.config.js`. Everything else is in `app.json`. Build the packages before you run any `expo` or `eas` command.
- The API's address is `EXPO_PUBLIC_API_BASE_URL`, or else `extra.apiBaseUrl` in `app.json`. That is `http://localhost:3000`, which only the iOS simulator can reach. An Android emulator needs `http://10.0.2.2:3000`, and a real phone the address of your computer in the same network.
- The website's address is `EXPO_PUBLIC_WEB_BASE_URL`, and the one for help is `EXPO_PUBLIC_SUPPORT_EMAIL`. In development they default to `extra` in `app.json`. For anything else both must be set, and the website's must be https. `EXPO_PUBLIC_ENV` says which it is: `development`, `preview` or `production`. Only `pnpm start` works without it.
- An access token that is too old is renewed by `src/lib/api.ts`, which then sends the request again. A screen never has to.
- Never show what a sensitive record says (`isSensitive` in `@familia/domain`): someone else may see the screen.
- Tokens for signing in are kept with `expo-secure-store`. If some of them can't be removed after signing out, the next start does not use them, and removes them before it shows anything. Colors and spacing come from `@familia/tokens`.

## Local

```bash
pnpm --filter "@familia/mobile^..." build
pnpm start
# Then press i (iOS sim) or a (Android emulator)
```
