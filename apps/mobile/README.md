# @familia/mobile

The phone app: React Native through Expo (SDK 57), TypeScript and React Navigation. It has no analytics or crash reporting package.

- Works: signing up and in, with the second step for people who turned it on on the website, and the home screen, which lists current medications. Not built: health records, check-ins (the screen exists, but nothing opens it), insights, settings (so also turning the second step on or off), documents, Apple Health and Health Connect.
- The Family tab shows only if the API says `familyEnabled` (`GET /users/me`).
- The app's name and the texts of the permission questions come from `@familia/copy`, through `app.config.js`. Everything else is in `app.json`. Build the packages before you run any `expo` or `eas` command.
- The API's address is `EXPO_PUBLIC_API_BASE_URL`, or else `extra.apiBaseUrl` in `app.json`. That is `http://localhost:3000`, which only the iOS simulator can reach. An Android emulator needs `http://10.0.2.2:3000`, and a real phone the address of your computer in the same network.
- Tokens for signing in are kept with `expo-secure-store`. Colors and spacing come from `@familia/tokens`.

## Local

```bash
pnpm --filter "@familia/mobile^..." build
pnpm start
# Then press i (iOS sim) or a (Android emulator)
```
