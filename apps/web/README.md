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

`FAMILY_ENABLED` is read when the server starts, and is on unless it is 0. Pages for families go in `src/app/(app)/(gated)`, whose layout sends everyone home when it is off. Add their addresses to `FAMILY_PAGES` in `src/lib/family.ts` too, or the server answers 200 before the browser goes home. Elsewhere use `useSession().familyEnabled`. `/setup/family` leads on to the health questions instead. What someone agreed to while it was on is still there to read and to withdraw on `/me/privacy`: that page goes by the agreements the person has, not by the setting. `src/lib/api-proxy.ts` then forwards no route for families, blocks or notices either. While it is on, it forwards only those that are listed there, one by one.

- **Links.** A link to join is `/join#…`. What comes after the `#` is a secret: whoever has it can ask to join. `src/lib/link-token.ts` takes it out of the address and the history at once and keeps it in this tab's storage until it is used, skipped, someone signs out in any tab, or another person signs in. Never put it in an address, a title, a log or a request's header.
- **A teen's link** is `/guardian#…`, kept in the same way under its own name. `/setup/guardian` is where the teen makes it and waits, and `/me/guardian` is for both sides afterwards.
- **Pages.** `/join` and `/setup/family`, the fourth and last step of "Your account", are outside `(app)`: the first one works without an account, and only these two may use the camera (`next.config.mjs`). A browser keeps that rule from the page that it loaded, so go to and from them with `NewPageLink` or `location.assign`.
- **Scanning.** `src/lib/scan-code.tsx` reads the camera's pictures in the page, with `jsqr`, which loads only when someone scans. Browser tests let Chromium play a drawn code as its camera (`e2e/scan.spec.ts`). Safari on a phone has to be tried by hand.
- **Names.** One from before the rule on hidden characters could turn the text around it. `src/lib/names.ts` cleans the names in every answer about families, and keeps a name that is written from the right apart from the sentence. Give a field for a new name `isName` in `findProblem`.
- **New alerts.** The bar counts them with the notices, and Home and Family say "You have a new alert.", first in the list if one is an emergency. Never say there what it is about, who sent it, or that it is an emergency: someone else may see the screen. `src/lib/family-news.tsx` asks for the count, which leaves out the same alerts as the inbox does.
- **Tree.** `/family/[id]/tree` is a list in a list for each generation, and the lines beside it are decoration. `familyTree` in `@familia/domain` gives everyone their place, only by what this person said. It never says whose child someone is, because we don't know that.
- **Blocks.** Say only what is true: a warning that is missing tells nothing. The limits are in `packages/copy/src/legal.ts`, and `src/lib/block.tsx` shows them before a block.
- **Sharing.** `/family/sharing` is what someone shares, and `/family/shared` what others share with them, which a person's card on the page of a family has too. Both show records with `src/lib/sharing/shared-kinds.tsx`: read only, and each kind is asked for only when it is opened, because every read is in the owner's log. Never load one beforehand or keep it. Never say that someone has none of something: say that there is nothing to show. What nobody confirmed says so beside its name (`marks`). After a lost answer to a change, the page says that it doesn't know and loads the choices again, and no form opens from choices that may be old. The list of sensitive records to choose from (`sensitive-items.tsx`) follows the rule for the one on `/packet`.

## Testers

Production does not start while a legal text (`packages/copy/src/legal.ts`) is a draft, unless `TESTERS_ONLY=1`. Then every page has the banner of `src/lib/testers.tsx` at the top. Something that covers a whole page needs a `TestersBanner` of its own, as in `src/lib/session.tsx`. `global-error.tsx`, for when the root layout itself fails, can't read the setting: it shows the banner while any legal text is a draft. After that it has none, even with `TESTERS_ONLY=1`.

## API and sessions

- Pages call this site's own `/api`, and `src/app/api/[...path]/route.ts` forwards the routes listed in `src/lib/api-proxy.ts`. The browser never learns the API's address.
- `API_INTERNAL_URL`, `WEB_PROXY_SECRET` and `TRUSTED_PROXY_HOPS` are read when the server starts (and `SUPPORT_EMAIL`, and `API_STALL_SECONDS`, `FAMILY_ENABLED` and `TESTERS_ONLY`, which have defaults), so one build works everywhere. Production does not start if one is missing or wrong. See `.env.example`.
- One layout, `src/app/(app)/layout.tsx`, is around every page behind sign-in, with the bar of `src/lib/navigation.tsx`. Only the health questions after signing up (`/setup/health`, `/setup/done`) have no bar. They are inside it all the same, so that what was typed there is kept on the way to another page. A new page belongs to a place there: add its address to `has`, unless it begins with one that is there. A page starts with `<main>` and its `<h1>`, which gets the focus.
- Links to our own pages use `Link` from `next/link`, which keeps the layout and what someone typed. The linter refuses a plain `<a>`. Use `NewPageLink` where nothing of the page may be left.
- Each kind of record has one soft color and one icon, in `src/lib/record-looks.tsx`. Use them wherever that kind is shown, and never without its name. Colors come from `packages/tokens` (`ink` for everything else), not from Tailwind's own. The sky on Home (`src/lib/sky.tsx`) is only a picture: text stands below it, on a dark ground.
- What someone types about their health stays while they look at other pages: `useDraft` (`src/lib/drafts.tsx`) keeps it in memory. Never put it in browser storage or in an address. If another page can write the same draft, look at it again after every `await` (the fourth value of `useDraft`) before you replace or forget it.
- Saving a form that has a draft goes on when its page is left. `useSaving` (`src/lib/saving.tsx`) keeps the form disabled until the answer is there, gives the draft an ID by which the API knows a repeat (a new one is given once the form is empty again, and for other answers of a check-in more than an hour after the first try or on another day), and says above every page what became of it. That message must say nothing about health.
- Health records have one set of pages for six kinds, `src/app/(app)/records/[kind]`. What each form asks is in `src/lib/records/fields.tsx`, and what differs otherwise in `kinds.ts` next to it. A form that shows the "Sensitive" switch always sends `sensitivity`, and nothing else sends it.
- The name of a sensitive record or document is only on its own page and in its form. Never put it in a page title, an address, a link, a label or a message after saving. The two exceptions are the lists where the person chooses which of them go into the PDF for a doctor (`src/lib/packet/sensitive-items.tsx`) or are shown to someone in their family (`src/lib/sharing/sensitive-items.tsx`): each is closed until they open it, and nothing is chosen beforehand. Messages on that page say "Sensitive condition" and link to it.
- Every change of a record sends the version that the person looked at (`ifUpdatedAt`). If it was changed or removed elsewhere, nothing is saved, what was typed stays, and the form says so. Where both changed the same field, it shows both and they choose.
- If a new record was saved but its answer got lost, and the form says something else by now, the API refuses it (`already_saved`) and the form asks: change that one, or add another. If that one's own form has changes that aren't saved, it asks again before they are replaced. A check-in is refused like that only if the saved one was corrected on its own page, and the form shows it and asks which one to keep.
- After a lost answer, finding a record as it was says nothing: the request may still arrive. Say that we don't know, and offer to look again.
- Check `findHalfFilled` (`src/lib/field.tsx`) in every form with a browser's own date field: the browser reports half a date as empty. The dates and times of records have a field for each part instead, so that half of one is kept with what they typed.
- Write dates with `useDates` (`src/lib/dates.ts`): in words, as in the person's country. The time of a visit is shown as the clock showed it there (`src/lib/records/dates.ts`), with "local time there" if that differs from here.
- The session is an HttpOnly cookie. Keep nothing about it in browser storage. `RequireSession` guards every page under `(app)` and `(setup)` and handles sessions that end, so pages need no 401 handling. It also empties a page that the browser keeps for the Back button, and checks again when it comes back.
- `RequireSession` also asks for an account that is ready. Someone whose details or agreement are missing goes to `/setup/account` and comes back afterwards, and a teen without a guardian to `/setup/guardian` (but they can open `/me/privacy`, `/me/security` and `/me/sessions`). A closed account, or one whose agreement was withdrawn, gets a page that says so (`src/lib/account-closed.tsx`). The same happens after any request that the API refuses with `account_not_ready`.
- Signing up is `/signup`, `/signup/details` and `/signup/privacy`. What someone types there about themselves is only in the memory that these pages share (`src/app/(auth)/signup/sign-up.tsx`), so go from one to the other with the router. Never put it in an address, the history or browser storage. The history has only the ID of the code that `/signup` waits for. If there is no sign-up any more, the pages ask who is signed in before they say that it is over: it may just have worked.
- After that come `/setup/family`, if families are on, then the health questions, `/setup/health/1` to `/7`, and `/setup/done`. Whoever came by a link asks to join on the family step, so that the request is sent before the questions begin. That step looks up what was done there before, so a reload or Back never offers a second family to someone who has just created one. `src/lib/after-sign-up.ts` is the one place that says which page follows a new account. Nobody else is sent there: accounts from before find the card on Home and `/me/health`.
- `src/lib/health-screens.tsx` lists the seven screens, and what counts as answered. After signing up and in Me they are the same form, `src/lib/health/screen-form.tsx`, with other buttons. What stands in it, what is wrong and what is sent is in `form.ts` next to it.
- "Not answered", "I don't know" and "I'd rather not say" are three different answers, and nothing is chosen beforehand. Only what someone changed is sent, so two tabs don't undo each other, and a height from elsewhere is never saved again rounded. It goes with `since`, the dates of the answers that the page knew: if one was changed elsewhere, nothing is saved, and the page shows "Saved now" beside each of their changes to the same question, with a button for either (`clash.tsx`). Nothing that was saved elsewhere is replaced before they have chosen. Lists of cancers are joined. The one exception are the organs that fit the sex at birth: they are ticked on the screen, which says so, and are saved with Continue. That happens only while the person is choosing the sex at birth, and never once they have said something about organs. If they change the sex at birth later, the organs stay, and the page asks if they are still right. If the sex at birth was saved before and nothing is said about organs, a button offers those that fit, and ticks nothing by itself.
- Nothing that someone chose is dropped without a word. `src/lib/health/unsaved.ts` knows what is unsaved on all seven screens, also a form for a record that they began. Continue and Skip never pass such a screen, Skip asks about its own screen, and "Finish later" names them all and asks.
- "Yes, I'll add mine" on screens 2 to 4 opens the form and is never sent. Continue with nothing added says so.
- Titles, addresses and messages of these pages say which step it is, never what it asks or what someone answered. In Me, `sensitive` screens show nothing until the person asks for it, not even whether they were answered. Home only counts.
- A record can end the statement that there is none. Saving it returns `endedAnswers`, and the pages say so. If it came from elsewhere, the profile has them until the page sends `endedSeen`.
- Put `Settled` (`src/lib/settled.tsx`) around every box or button with which someone agrees or confirms something that can't be undone. Without it, the second tap of a double tap presses what the next step puts in the same place. Browser tests wait with `settled(page)` before they press there. In a form that grows with its answers, use `onlyFirst`.
- A page can ask for the newest legal texts at `/legal/newest`, in case one changed after it was opened. When a new version doesn't ask people to agree again, `src/lib/new-texts.tsx` says once that it changed.
- A signed-in page belongs to the person it was opened for (`src/lib/session.tsx`). All tabs share one cookie, so every request names that person in `X-Familia-Person`, and the API refuses it if the cookie is someone else's. Send every request through `api` (`src/lib/api.ts`), which adds the header. The page then empties itself, and so do the other tabs whenever someone signs in, up or out. Call `goOnSignedIn` after signing someone in, and `tellOtherTabs` after signing them out. After an `await` that can outlive the page, check that the page is still there before you give the person something, such as a file.
- For an action that the API guards with a fresh check, use `useFreshAuth` (`src/lib/fresh-auth.tsx`): it asks for a code and tries again.
- The authenticator secret and the recovery codes stay in the memory of the page that shows them. Never store them, log them or put them in an address. After a failed request the change may have been made. So the page says how things are only from an answer or from a status that it loaded afterwards. With neither, it says that it does not know, and to keep every code that may work.
- Buttons are disabled while they work, which drops the keyboard focus. Call `refocus` (`src/lib/refocus.ts`) afterwards.
- The cookie is `Secure`. Chrome and Firefox accept it on `http://localhost`, but Safari does not: use another browser for local work.

## Emergency card

- `/e` shows a card to whoever scans its code. The token is behind the "#", which browsers send to nobody. `/sos` shows the copy on this device and works without a network. Neither page asks who is signed in.
- The emergency numbers (`NUMBERS` in `@familia/domain`) each have an official page as their source. While `isReviewed` is false, only the test version shows a number, with its source and a line that no doctor has reviewed it. Elsewhere the page says that we don't know the number.
- `src/lib/emergency/wallet-cards.tsx` shows nothing unless the API offers a wallet. Its link to Google Wallet (pay.google.com) is **our one link to another site**, apart from addresses that people type in themselves, such as that of a patient portal. It is there only after the person asked for the card, and `e2e/privacy.spec.ts` checks that a site without the setting has none.
- The copy (`src/lib/emergency/device.ts`) is the one exception to "nothing about health in browser storage". A person asks for it on that device and is told what it means. It goes when they remove it, or as soon as someone else is signed in there, also before their account is finished (`usePagePerson` in `src/lib/session.tsx`). Signing out asks, on every page that has a button for it: use `LeaveCopy`. The browser may remove the copy by itself, so never promise that it stays. On an iPhone or iPad a page on the home screen has storage of its own, so we don't advise that there. Nobody has tried any of this on a real iPhone yet.
- `src/app/sos/worker` is our only service worker. Its scope is `/sos`. It keeps that page and its files, never a card. Don't widen it: a worker for other pages would keep what a person must not find after signing out.

## Visit shares

`/d` is for a doctor who has a link and its code. As on `/e`, nobody signs in and the token is behind the "#". The code and what the page shows are only in its memory, so loading it again asks for the code again. The records leave the page when the time is up, or when sending a note finds that the share is over; what the doctor typed stays. Its text comes from the API in words, without IDs. The person's side is `/me/doctor`: the link and the code are on the screen only until they close it, and never in an address or in storage. Say "not verified" wherever a doctor's name is shown.

## Timeline

`/records/timeline` loads the list of every kind and filters and searches it in the page, so what someone looks for is in no address, request or log. To put another kind on it, add one `source({ … })` to the list in `src/lib/timeline/sources.ts`. Of a sensitive record it takes only the kind and the day it was added: `source.ts` decides that for all kinds. Measurements and check-ins have no such setting, so `neverSensitive` lets their rows say what their own lists say. The order, the groups and the search are in `packages/domain/src/timeline.ts`.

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
