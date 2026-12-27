# @familia/web

The website: Next.js 15 (App Router), React 19 and Tailwind. The main README lists what it can do.

## Trackers and other sites

- Every response has a Content-Security-Policy, made in `preload.mjs`: the browser loads, runs and contacts nothing outside this site. `e2e/privacy.spec.ts` opens every page and fails on any request to another site.
- Scripts need a nonce that is new for each request, so every page is rendered per request. `src/lib/page-policy.ts` stops a page whose response has lost its policy.
- `style` attributes and inline styles are refused: use classes. So is `eval()`: import `z` in `@familia/domain` from `./zod.js`, which turns off the part of Zod that uses it.
- Do not add a `middleware.ts`: with one, Next.js keeps a copy of every upload in memory. `preload.mjs` sets the policy as each request arrives instead.
- Start the server with `node --import ./preload.mjs`, as the scripts and the image do, so that the first answer already has a policy. In production it does not start without it.
- A document download is a link to the storage service, which the policy allows.
- `pnpm dev` allows `eval` and inline styles, because Next.js needs them there. It loads `preload.mjs?dev`. Nothing else does, whatever `NODE_ENV` is.

## Family features

`FAMILY_ENABLED` is read when the server starts, and is on unless it is 0. Pages for families go in `src/app/(gated)`, whose layout sends everyone home when it is off. Elsewhere use `useSession().familyEnabled`. `src/lib/api-proxy.ts` then does not forward `/family` either.

## Testers

Production does not start while a legal text (`packages/copy/src/legal.ts`) is a draft, unless `TESTERS_ONLY=1`. Then every page has the banner of `src/lib/testers.tsx` at the top. Something that covers a whole page needs a `TestersBanner` of its own, as in `src/lib/session.tsx`. `global-error.tsx`, for when the root layout itself fails, can't read the setting: it shows the banner while any legal text is a draft. After that it has none, even with `TESTERS_ONLY=1`.

## API and sessions

- Pages call this site's own `/api`, and `src/app/api/[...path]/route.ts` forwards the routes listed in `src/lib/api-proxy.ts`. The browser never learns the API's address.
- `API_INTERNAL_URL`, `WEB_PROXY_SECRET` and `TRUSTED_PROXY_HOPS` are read when the server starts (and `SUPPORT_EMAIL`, and `API_STALL_SECONDS`, `FAMILY_ENABLED` and `TESTERS_ONLY`, which have defaults), so one build works everywhere. Production does not start if one is missing or wrong. See `.env.example`.
- The session is an HttpOnly cookie. Keep nothing about it in browser storage. `RequireSession` guards every page under `(app)` and `(gated)` and handles sessions that end, so pages need no 401 handling. It also empties a page that the browser keeps for the Back button, and checks again when it comes back.
- A signed-in page belongs to the person it was opened for (`src/lib/session.tsx`). All tabs share one cookie, so every request names that person in `X-Familia-Person`, and the API refuses it if the cookie is someone else's. Send every request through `api` (`src/lib/api.ts`), which adds the header. The page then empties itself, and so do the other tabs whenever someone signs in, up or out. Call `goOnSignedIn` after signing someone in, and `tellOtherTabs` after signing them out. After an `await` that can outlive the page, check that the page is still there before you give the person something, such as a file.
- For an action that the API guards with a fresh check, use `useFreshAuth` (`src/lib/fresh-auth.tsx`): it asks for a code and tries again.
- The authenticator secret and the recovery codes stay in the memory of the page that shows them. Never store them, log them or put them in an address. After a failed request the change may have been made. So the page says how things are only from an answer or from a status that it loaded afterwards. With neither, it says that it does not know, and to keep every code that may work.
- Buttons are disabled while they work, which drops the keyboard focus. Call `refocus` (`src/lib/refocus.ts`) afterwards.
- The cookie is `Secure`. Chrome and Firefox accept it on `http://localhost`, but Safari does not: use another browser for local work.

## Browser tests

```bash
pnpm --filter @familia/web exec playwright install chromium   # once
pnpm turbo run build --filter=@familia/api --filter=@familia/web
pnpm --filter @familia/web test:e2e
```

They run the real API and the production build, and need Postgres and Redis. `E2E_FIRST_PORT` moves their ports, for a second copy at the same time.

## Local

```bash
cp .env.example .env.local
pnpm dev
```
