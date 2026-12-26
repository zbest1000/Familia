# @familia/web

The FAMILIA web app — Next.js 15 (App Router), React 19, Tailwind, Radix.

## Sprint-0 status

- App-router shell with three routes:
  - `/` — landing
  - `/(auth)/signin` — sign-in form (not wired)
  - `/(app)/home` — Today dashboard skeleton
- `@familia/ui-web` components in use (`Card`, `Heading`, `Text`)
- Tailwind tokens sourced from `@familia/tokens`
- Strict CSP-friendly headers in `next.config.mjs`
- Dark mode follows OS

## Resilience contract

- Static + SSG-friendly. No runtime dependency on the API for the marketing/landing pages.
- App pages degrade gracefully when API is unreachable: shells render, data sections show "we'll catch up" copy. (Implementation lands in Sprint 1.)
- All sensitive surfaces (sharing, alerts, audit) are server-component-friendly so we never leak data via client hydration of pre-fetched state.

## API and sessions

- Pages call this site's own `/api`, and `src/app/api/[...path]/route.ts` forwards the routes listed in `src/lib/api-proxy.ts`. The browser never learns the API's address.
- `API_INTERNAL_URL`, `WEB_PROXY_SECRET` and `TRUSTED_PROXY_HOPS` are read when the server starts (and `API_STALL_SECONDS`, which has a default), so one build works everywhere. Production does not start if one is missing or wrong. See `.env.example`.
- The session is an HttpOnly cookie. Keep nothing about it in browser storage. `RequireSession` guards every page under `(app)` and handles sessions that end, so pages need no 401 handling. It also empties a page that the browser keeps for the Back button, and checks again when it comes back.
- For an action that the API guards with a fresh check, use `useFreshAuth` (`src/lib/fresh-auth.tsx`): it asks for a code and tries again.
- The authenticator secret and the recovery codes stay in the memory of the page that shows them. Never store them, log them or put them in an address. After a failed request the change may have been made. So the page says how things are only from an answer or from a status that it loaded afterwards. With neither, it says that it does not know, and to keep every code that may work.
- Buttons are disabled while they work, which drops the keyboard focus. Call `refocus` (`src/lib/refocus.ts`) afterwards.
- The cookie is `Secure`. Chrome and Firefox accept it on `http://localhost`, but Safari does not: use another browser for local work.

## Browser tests

```bash
pnpm turbo run build --filter=@familia/api --filter=@familia/web
pnpm --filter @familia/web test:e2e
```

They run the real API and the production build, and need Postgres and Redis.

## Local

```bash
cp .env.example .env.local
pnpm dev
```
