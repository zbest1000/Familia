# @familia/web

The website: Next.js 15 (App Router), React 19 and Tailwind. The main README lists what it can do.

## Trackers and other sites

- Every response has a Content-Security-Policy, made in `src/lib/page-policy.ts`: the browser loads, runs and contacts nothing outside this site. `e2e/privacy.spec.ts` opens every page and fails on any request to another site.
- Scripts need a nonce that is new for each request, so every page is rendered per request. The root layout stops a page that has no policy.
- `style` attributes and inline styles are refused: use classes. So is `eval()`: import `z` in `@familia/domain` from `./zod.js`, which turns off the part of Zod that uses it.
- Do not add a `middleware.ts`: with one, Next.js keeps a copy of every upload in memory. The policy is set as each request arrives instead.
- A document download is a link to the storage service, which the policy allows.
- `next dev` allows `eval` and inline styles, because Next.js needs them there.

## Family features

`FAMILY_ENABLED` is read when the server starts, and is off by default. Pages for families go in `src/app/(family)`, whose layout sends everyone home when it is off. Elsewhere use `useSession().familyEnabled`. `src/lib/api-proxy.ts` then does not forward `/family` either.

## API and sessions

- Pages call this site's own `/api`, and `src/app/api/[...path]/route.ts` forwards the routes listed in `src/lib/api-proxy.ts`. The browser never learns the API's address.
- `API_INTERNAL_URL`, `WEB_PROXY_SECRET` and `TRUSTED_PROXY_HOPS` are read when the server starts (and `API_STALL_SECONDS` and `FAMILY_ENABLED`, which have defaults), so one build works everywhere. Production does not start if one is missing or wrong. See `.env.example`.
- The session is an HttpOnly cookie. Keep nothing about it in browser storage. `RequireSession` guards every page under `(app)` and `(family)` and handles sessions that end, so pages need no 401 handling.
- The cookie is `Secure`. Chrome and Firefox accept it on `http://localhost`, but Safari does not: use another browser for local work.

## Browser tests

```bash
pnpm turbo run build --filter=@familia/api --filter=@familia/web
pnpm --filter @familia/web test:e2e
```

They run the real API and the production build, and need Postgres and Redis. `E2E_FIRST_PORT` moves their ports, for a second copy at the same time.

## Local

```bash
cp .env.example .env.local
pnpm dev
```
