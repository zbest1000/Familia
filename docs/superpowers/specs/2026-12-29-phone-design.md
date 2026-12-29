# The phone app: design

Date: 2026-12-29. For `apps/mobile` (Expo SDK 57, React Native 0.86), Android and iPhone from one code base.
Names of pictures that begin with `web/` are of the website. All others, such as `040-home-day.png`, are of the phone app. `100-*` means all that begin so. They show both as they were before this work, and are in the folders `web/` and `before/` of the design work, not in the repository. They were taken with invented people.

## 1. Intent

The phone app is a quiet page about today. You open it, see the sky of this hour, and read the day from morning to night. What you came for is one press away. Everything else is a white page in deep ink with one clear thing at the top.

Someone who knows the website feels at home: the same sky, the same ink, the same letters, the same plain words. The phone adds what a phone is good for: now, one hand, and a counter or a doctor's room.

The one thing to remember it by: **the sun is where you are.** A small sun disc marks now in your day, today in the calendar, and this week in a pregnancy. It is used for nothing else.

## 2. Approaches

Three directions were drawn up and weighed.

|                       | A. The hour on the hill                                                     | B. Where the sun is                                                           | C. The line ends at your number                          |
| --------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| Idea                  | The landscape goes through the whole app, in three strengths                | Home is the day, written morning to night. The sun marks now                  | Records as a well set page: one lead, values in a column |
| Beauty, own character | Strongest first look. The pale tint on every page soon looks like wallpaper | Quiet, and its own: one sign that means something                             | Elegant with much data, bare with little                 |
| Fit with the website  | Tinted heads leave the approved white pages                                 | Same sky, same white pages, same rows                                         | Gives up the white cards of the website                  |
| Useful every day      | Little: a picture more                                                      | Most: it answers "what now?"                                                  | Best for reading one record or number                    |
| Risk and effort       | High: every head at every hour, contrast of each tint                       | Middle: Home is new, the rest are parts we have                               | Middle: many record pages to set                         |
| Accessibility         | Text on changing colours                                                    | Order of reading is the order of the day. The sun always has a word beside it | Good, columns must stack with large text                 |

**Chosen: B as the base.** It is the only one that makes the app more useful each day and not only nicer, and it needs the least that the website does not have already.

Taken from A: the sky itself, better drawn, but only where the hour matters: Home, signing in, and "saved" after a check-in. Answers in neutral cells, and serious pages without any picture.

Taken from C: one lead on each page, values in a column at the right, a quiet closing line that says where a record comes from, and charts whose line ends at your newest number.

Left out: tinted heads, coloured page grounds, filled or smoothed charts, and names of medicines or conditions on Home.

## 3. Goals, non-goals, anti-goals

**Goals**

1. Home says what today holds, and the next thing to do can be pressed without scrolling.
2. Every page has one lead and at most one full, dark button.
3. A form shows what it needs first. Saving is always in reach, and a mistake is shown where it is.
4. The app looks like the website's sister: letters, ink, sky, tiles, white cards.
5. Everything works at 200 % text size, on a screen 360 dp wide, with TalkBack and VoiceOver, and without telling colours apart.
6. Nobody looking over a shoulder learns more than they can today.

**Not now**: dark mode (colours get names, so that it can follow), haptics, native date pickers, swiping a chart or the calendar, a wide layout for tablets beyond a limit on width, setting dose times and refills in the app, photos of insurance cards in the app, a browser inside the app.

**Never**: streaks, praise, scores or confetti. Red for a missed dose or a high value. A word or colour that says what a lab value means. A picture of a baby or its size. Illustrations of people. Moving pictures. A second typeface. More than one sun disc on a screen, besides the sun in the sky. A sheet for anything but a question that can't be undone.

## 4. Tokens

New values go into `packages/tokens/src/index.ts` when the website has or gets them too, and into `apps/mobile/src/ui/looks.ts` when only the phone uses them. No screen writes a hex colour, a font size or a weight itself. No existing token is deleted: other code reads them.

### 4.1 Colours

Slate greys (`color.light.*`) are not used on the phone any more. `packages/ui-mobile` changes to ink.

| Name in `looks.ts` | Value                              | For                                                   | Contrast                        |
| ------------------ | ---------------------------------- | ----------------------------------------------------- | ------------------------------- |
| `colors.page`      | #FFFFFF                            | Every page, card and row                              |                                 |
| `colors.soft`      | `ink[50]` #F5F8F8                  | Folded groups, a quiet block, a pressed row on iPhone |                                 |
| `colors.text`      | `ink[900]` #0F2A33                 | Titles, body, values                                  | 15.0 on white                   |
| `colors.textSoft`  | `ink[600]` #4B646D                 | Notes, labels, hints                                  | 6.3 on white, 5.9 on soft       |
| `colors.textFaint` | `ink[500]` #566D75                 | Closing lines, axis numbers                           | 5.5 on white, 5.1 on soft       |
| `colors.hairline`  | `ink[200]` #DAE2E4                 | Edges of cards, lines between rows. Only decoration   |                                 |
| `colors.edge`      | #6F858D                            | Edges of fields, choices, second buttons              | 3.9 on white                    |
| `colors.act`       | `ink[900]`, with white             | The main button                                       | 15.0                            |
| `colors.chosen`    | #D9EAEA, with `chosenEdge` #17474F | A chosen answer, with a tick                          | text 8.3, edge 10.2 on white    |
| `colors.sun`       | #FFD98A, ring `ink[900]` 2 dp      | Now, today, this week. Never without a word           | ring 15.0 on white, 11.1 on sun |
| `colors.alarm`     | #B91C1C                            | Emergency call, deleting, what is wrong in a form     | 6.5 on white                    |
| `colors.off`       | `ink[200]` with `ink[600]`         | A button that can't be pressed                        | 4.8                             |

Tags. The word is always there, the colour only helps.

| Tag    | Ground             | Text               | Contrast | Used for                                     |
| ------ | ------------------ | ------------------ | -------- | -------------------------------------------- |
| done   | #DFF2E8            | #1F6B4B            | 5.5      | Taken, done, saved                           |
| soon   | #FCEBD6            | #8F4E0B            | 5.5      | Due, overdue, refill soon                    |
| severe | #FBE6E4            | #A03A4A            | 5.5      | Severity of an allergy only                  |
| quiet  | `ink[100]` #ECF1F2 | `ink[700]` #34505A | 7.6      | Skipped, planned, ended, and everything else |

Kinds. The seven in `kind` stay. These join them in `packages/tokens`, so that the calendar, measurements and people stop borrowing the colour of something else:

| Kind                                          | Ground     | Icon       | Contrast |
| --------------------------------------------- | ---------- | ---------- | -------- |
| `measurements`                                | #E3EAF1    | #3F5870    | 6.1      |
| `checkIns`                                    | #FFE7D6    | #8C4526    | 5.9      |
| `careTeam`                                    | #E6EEDC    | #41602F    | 6.0      |
| `period` (also Week by week)                  | #F8E4EC    | #8A3A5C    | 6.1      |
| `insurance`                                   | #D9EAEA    | #17474F    | 8.3      |
| `account` (profile, security, devices, other) | `ink[100]` | `ink[700]` | 7.6      |

The website keeps its own mapping until its owner decides (see section 13).

### 4.2 Letters

**Mona Sans**, as on the website. Three static files, unchanged, from `@expo-google-fonts/mona-sans` (0.4.1, 400, 500 and 600), copied to `apps/mobile/src/assets/fonts/` with its licence (OFL). They are built into the app with the `expo-font` config plugin, so there is no moment without them. That needs a new native build, and `expo-font` as a direct dependency.

- One family name for each weight, the PostScript name: `MonaSans-Regular`, `MonaSans-Medium`, `MonaSans-SemiBold`. **Never write `fontWeight` together with them**: Android would draw a false bold. So every `fontWeight` in a screen becomes a variant or a prop of `Text`.
- They are set in `Text`, in `TextInput`, in the header and in the tab bar. Nothing else draws words.
- Numbers in columns, times and big values have `fontVariant: ["tabular-nums"]`.
- Check on a real Android phone and an iPhone that all three weights are really used.

`Text` of `packages/ui-mobile` keeps its variant names. Sizes in sp:

| Variant        | Size / line | Weight          | For                                              |
| -------------- | ----------- | --------------- | ------------------------------------------------ |
| `display`      | 30 / 37     | Medium          | The greeting on Home and the title of signing in |
| `h1`           | 27 / 34     | Medium          | The title of a page                              |
| `h2`           | 20 / 27     | Medium          | A part of a page                                 |
| `h3`           | 17 / 24     | SemiBold        | A name in a card, a question in a form           |
| `body`         | 16 / 24     | Regular         | Text                                             |
| `bodySmall`    | 14 / 21     | Regular         | Notes, hints                                     |
| `label`        | 13 / 18     | Medium          | Tags, tabs, axis numbers                         |
| `legal`        | 13 / 19     | Regular         | Sources                                          |
| `number` (new) | 36 / 42     | Medium, tabular | The newest value                                 |
| `value` (new)  | 16 / 24     | Medium, tabular | A value in a column, a time                      |

New prop `strong`: the same size in SemiBold. Letter spacing 0. Lines of text are at most 600 dp long. Text grows with the phone's setting, without a limit, except the tab bar (1.5).

### 4.3 Space, corners, depth

- Side margin of a page `s4` (16). Between parts `s7` (32). Inside a part `s3` (12). Inside a card `s4`. Title to first content `s5` (20).
- Things that belong together stand closer than things that don't. Never one gap for everything, which is what makes today's pages look like a list of boxes.
- Corners by meaning. **Pill**: something to press that acts. **12** (`radius.lg`): something to answer or type in, and icon tiles. **16** (`radius.xl`): a card or a group of rows. **24**: the lower edge of the sky and the top of a sheet.
- Depth: none. White cards have a hairline of 1 dp. Only three things float, and have `boxShadow: "0px 8px 24px rgba(15,42,51,0.12)"`: the tab bar, a sheet, and the insurance card. A part with `overflow: "hidden"` puts the shadow on a view around it.
- Content is at most 640 dp wide, in the middle.
- Touch: 48 dp. `MIN_TARGET` becomes 48. Only the days of the calendar and the cells of a scale may be 44. Different targets are at least 8 dp apart.

### 4.4 Motion

Little, and never needed to understand something. `motion.default` (200 ms, ease-out) for folding open, for a row that changes to "Taken", and for the line under the header. `motion.sensitive` (300 ms) for a sheet. `motion.emergency` (150 ms) at most on emergency pages, better none. With "reduce motion" all are 0. Nothing moves by itself, and no animation library is added: `Animated` of React Native is enough.

## 5. Shared parts

All in `apps/mobile/src/ui`, exported from `ui/index.ts`. **Old props go on working** (`look="main" | "second" | "light" | "quiet"`, `Screen intro`, `Rows`, `Empty text`), so that screens that no group has reached yet still run and look right.

### 5.1 Screen and header

- The header of the native stack stays, because swiping back and Android's Back depend on it. It is white, without a line, without a visible title, with the back arrow in ink. The route keeps its `title`, for the back button and for screen readers.
- The page draws its title once: `h1`, `accessibilityRole="header"`. Options of `Screen`:
  - `head="page"` (standard): title, below it `intro` in `textSoft`. With `kind` a 44 dp tile stands above the title.
  - `head="compact"`: for forms. Title without a tile, 12 dp above the first question.
  - `head="own"`: the screen writes its own `h1` (one record, one document, one day). Without this prop such a page would have two titles.
  - `head="none"`: Home and signing in.
- When the title has scrolled away, it appears small in the header (17, Medium) with a hairline. This is a second step. If it costs more than half a day, only the hairline is built. **The name of a sensitive record never appears there**, and is taken out again when it is covered.
- `action`: one thing at the right end of the title line, with a word, such as "+ Add". It is there from the start, so nothing moves when the list arrives.
- `foot`: a fixed place below the scrolling part and above the keyboard (see SaveFoot).
- `resetOn`: a value. When it changes, the page scrolls to the top and the title gets the focus of the screen reader. For steps inside one screen.
- `refresh`: optional, pull to load again. Only with `useLoad().refresh`, which keeps the old data while it runs and if it fails.
- On a place with the tab bar the page has room below: bar, 24 dp, and the safe area.
- `keyboardDismissMode="on-drag"` on Android and `"interactive"` on iPhone. `keyboardShouldPersistTaps="handled"`.

### 5.2 Tab bar

As the website's bar on a phone (`web/03-home.png`): a white pill that floats 12 dp from the sides and 8 dp above the safe area, 64 dp high, at most 480 dp wide, hairline and shadow.

- Five places, four without families. Icon 24, word below it (`label`).
- The place you are in: icon and word in ink 900, SemiBold, with an ink 100 pill behind the icon (56 by 32). The others in `textSoft`. So it is told by shape and weight too.
- With text of 130 % or more, or a height below 480 dp, it is a flat bar over the whole width that may grow.
- It hides while the keyboard is open. It is not on pages behind a place, as today.
- Role `tab`, with `selected`.

### 5.3 Rows

White, corners 16, hairline around the group and between rows. At least 64 dp high, 16 dp inside.

- Left: tile 44 if the rows are of different kinds. No tile if all are of one kind: the page has said it already.
- Middle: name (`body`, strong), note below (`bodySmall`, soft). At most two lines of note.
- Right: a value or a tag, if there is one, then a chevron in ink 400. With `opensWebsite` an arrow out of a box in place of the chevron, and the words "On the website" as today.
- `value`: right-aligned, tabular. With text of 130 % or more, or if name and value don't fit, the value goes below the name.
- Pressed: ripple on Android, ground `soft` on iPhone.
- `Row` may have one sibling at the right, such as a switch or a round call button, **beside** the pressable part and never inside it.
- A covered sensitive record: lock tile, its kind, and the day it was added. Nothing else.

### 5.4 Card

White, corners 16, hairline, 16 dp inside. For an object (a visit, an insurance card, an emergency card) or a question. **Not for a paragraph and not around a whole part of a page.** `tone="soft"` has the ground `soft` and no hairline. Cards are never inside cards.

### 5.5 Lead and Facts

- `Lead`: the one thing a page is about. A line in `textSoft`, the value in `number` or a name in `h1`, and one line below it. Not in a card.
- `Facts`: names and values without a box. Name at the left in `textSoft`, value at the right in `value`, hairline between them, 48 dp. A text that is longer than about 24 characters, or large text, puts the value below the name, left. Can be selected if `copies`.
- `Closing`: the last line of a record, `textFaint`: "You added this on 3 March 2025." It replaces two rows, never a warning.

### 5.6 Button

| Look                  | How it looks                                                         | When                                 |
| --------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| `main`                | Ink 900 pill, white, 52 dp, as wide as the page (at most 640)        | What this page is for. At most one   |
| `main` with `compact` | The same, 48 dp, as wide as its words                                | In a card or a row                   |
| `second`              | White pill, 1.5 dp `edge`, 48 dp                                     | Beside or below it                   |
| `quiet`               | Underlined words, 48 dp high                                         | Ways on, "Clear", "Show older"       |
| `light`               | White pill, ink words                                                | On the sky                           |
| `danger`              | `alarm`, white                                                       | In a sheet, for what can't be undone |
| `call`                | `alarm`, white, 64 dp, over the whole width, `h2`, with a phone icon | The emergency number only            |

- Off: `off` colours, no opacity. If it is off for a reason, the reason stands above it in words.
- Busy: words stay or change to "Saving…", a spinner stands before them, the width stays.
- Pressed: ink 800, or `soft` on a white one, and the ripple on Android.
- Long words wrap to two lines. Two buttons that don't fit go below each other, the main one first.
- `Add` as the head's `action` is `second`, compact, with a plus **and** a word. Its spoken name is the full one, "Add a medication".

### 5.7 Fields

- Question above the field (`h3` in a form, `body` strong in a card), hint below it in `textSoft`, then the field, then the problem.
- 52 dp high, corners 12, 1 dp `edge`, white. With focus 2 dp ink 900, and 1 dp less inside, so that nothing jumps. Wrong: 2 dp `alarm` and a line with a small sign in front, in `alarm`.
- `cursorColor` ink 900 on Android, `selectionColor` by phone. Ink as Android's accent colour through a small config plugin, if it is easy.
- Return goes to the next field (`returnKeyType="next"`), and in the last one closes the keyboard.
- Several lines: grows from 3 to 8.

### 5.8 Choices

- `OneChoice` and `ManyChoices`: corners 12, 48 dp, 1 dp `edge`, words in ink. Chosen: ground `chosen`, 2 dp `chosenEdge`, a tick in front. **Not dark any more**, so that an answer never looks like the button that saves.
- They wrap, 8 dp apart. Up to five long ones stand below each other over the whole width.
- Nothing is chosen for anyone. Roles `radio` and `checkbox` as today. A chosen one can be taken back unless it is needed.
- `Filters`: one line that scrolls sideways, pills, the last one cut off so that it is clear there is more. Only for what a list shows.
- `Scale` (new, for pain, mood, energy, and the same questions in the period day and Week by week): **two even lines**, 0 to 5 and 6 to 10, or 1 to 5 and 6 to 10. Cells share the width, at least 44 wide and 48 high, 4 to 6 dp apart, white and neutral. Below: what the ends mean, at the left and at the right, in `bodySmall`. Only the chosen cell is marked, as in the other choices. The line of the question shows "7 of 10" at the right with "Clear". The colours never go from green to red. Each cell is a radio with its full spoken name, as today. No sliding. With text of 160 % or more, as many lines as it needs.
- `Switch` (new, from `cycle/parts/Switch`, `pregnancy/Toggle` and `reminders/OnOff`): the switch of the phone with ink 900 when on. Its name is the thing it turns on. No "On" beside it.

### 5.9 Dates

- Typed in three boxes, as today: the year alone is an answer, and a wheel can't say that. The order follows the locale. Year 88 dp wide, month and day 64.
- It goes on to the next box by itself after two digits, only in an empty date and only without a screen reader.
- As soon as it is a date, one line says it in words: "Monday, 3 March 2025". It replaces "This says …".
- `quick`: "Today" and "Yesterday" as two choices above the boxes, where that is likely: measurement, period day, checkup, "When did you stop taking it?".
- "I don't know" stays, below, as a checkbox.
- `useDayInWords` (new, in `lib/dates.ts`): Today, Tomorrow, Yesterday, else day and month, with the year if it is another one. By the phone's time zone. For Home, doses, measurements and check-ins. Records, the emergency card and legal pages always say the full date.

### 5.10 SaveFoot and what is wrong

Today a person who presses Save at the end of a long form learns that something is wrong in a place they can't see (`400-condition-form-error.png`), and in insurance and care team nothing is said at all (`435-insurance-form-error.png`, `445-care-team-form-error.png`).

- `SaveFoot` stands in `Screen foot`: white, hairline above, the main button, and above it at most two lines when something is wrong.
- It says which field: `phone.records.fix`, "{field}: {problem}". On pressing Save the page scrolls to that field, 24 dp below the header. A typed field gets the focus. A choice gets the focus of the screen reader. It is said once, not twice.
- `useForm` gives back `wrong: { name, label, problem } | null`, and `useRecordForm` the same. Fields say their `name`, and `Screen` finds them.
- A failure of the connection or the server has no field: the words stand in the foot, and what was typed is still there.
- What needs an answer stays in the page and not in the foot: "The first one is saved already", "changed somewhere else", "Throw away what I typed". Then the foot is away until it is answered. There is also no foot while a sensitive form is covered.

### 5.11 Fold, Sheet, Tag, Said, SettledLine

- `Fold`: a row with a title, a summary at the right, and a chevron that turns. Role button with `expanded`. Opens by itself if something inside has a value from a draft, a problem or a clash. `isOpen` can be set from outside.
- `Sheet`: the question before something can't be undone. RN `Modal`, ground #0F2A33 at 45 %, white, corners 24 at the top. Title `h2`, one or two sentences, `danger` button first, then "Keep it" as `second`. Pressing beside it or Back keeps the thing. While it works, nothing closes it. If we don't know whether it worked, it stays, says so, and offers "Look again", as today. For a sensitive thing the title doesn't name it.
- `Tag`: 26 dp, pill, `label`, the four looks above.
- `Said`: one line that says what became of something, read aloud once. Never the only place for something a person must know.

### 5.12 Loading, nothing, failed, saved

- **Loading**: nothing for 300 ms, then still grey shapes (`ink[100]`) as high as what comes: a head and three rows, or a number and a chart. They don't shimmer. A screen reader hears "Loading" once.
- **Nothing**: a 64 dp tile, one sentence, one main button. At the left, not in the middle, and no picture. The three sentences for allergies, medications and "no known" stay word for word: "This doesn't mean that you have none." matters. Inside a part it is only the sentence.
- **Failed**: looks different from "nothing" at once: a sign for no connection, what could not be loaded, "Try again" as `second`. If something older is there, it stays below and the line says that it may be old. It never says "None" or "Nothing left" when we don't know.
- **Saved**: in place, wherever possible: the list with the new row. After a form a calm page: tile with a tick, one sentence, what one may do next. Facts such as "has ended" stay on the page and are not only shown for a moment.

### 5.13 Charts

One `LineChart` for `measurements/Chart.tsx` and `me/TrendChart.tsx`.

- Above it the lead: newest value in `number`, unit, day in words.
- The line is straight between points, 2 dp, ink 900, no ground below it. Points 5 dp, the newest 9 dp at the right end, with a thin line down to its day. Three quiet lines across with their numbers at the left in `textFaint`.
- Blood pressure: upper number solid with filled points, lower one dashed with hollow points, both named at their right end or below.
- No colour, no band and no word says what is good. "We don't say what it means" stays.
- 200 dp high, 240 with large text. One picture for a screen reader, which says the newest, the lowest and the highest with their days. "Show as a table" stays, always.
- One value: no chart, only the lead.

### 5.14 Calendar

`330-period-month.png`, `501-large-text-period-calendar.png`.

- Month and year in `h2` in a line that stays in one place, arrows of 48 dp at both ends with an edge, "Go to today" on a line whose room is always there. Always six weeks high, so that the arrows never move.
- Days are at least 44 dp. The page has 8 dp at the sides here, and `fitsGrid` counts with that.
- Period you entered: solid #A03A4A, white number, days beside each other join to one band. Estimated: dashed edge 1.5 dp in the same red, number in ink. Days you may be able to get pregnant: ground #DFF2E8 with a solid thin edge #1F6B4B. You wrote something: a small dot below the number, white on red, and there only if there is more than bleeding. Today: a sun disc of 30 dp behind the number with an ink ring. On a red day the ring is white outside and the disc stays.
- Below: what the signs mean, only those in this month.
- Pressing a day opens its page. Nothing is saved by that press.
- If seven days don't fit, the list of today stays.

### 5.15 The sky

- `View` (Home, signing in): 200 dp and the bar of the phone above it. The three hills stay as drawn. The two hard circles around the sun become one soft glow (`RadialGradient`). Stars at night: at most seven, still, 1 to 2 dp. Text stands on the nearest hill in white: 11.9 in the morning, 10.2 by day, 14.9 in the evening, 16.7 at night.
- `Strip`: 96 dp, without words, corners 16. Only above "Your check-in is saved".
- The hour is read again when the app comes back to the front and when Home is opened again.
- It says nothing by itself and is hidden from screen readers.

### 5.16 Changed after the first look at the built app

Where this differs from what stands above, this counts.

- **Header (5.1)**: it says the title that the page gives to `Screen`, not the short one of the route, as soon as half of the first line of the title is gone. A page with `head="own"` gives it a `title` that says nothing sensitive: a day, or the name of a record, a document or a person. One that is sensitive only says its kind, such as "Lab result", also while it is shown. A long name is cut with dots. On Android its letters grow only to 135 %, or long titles would be cut.
- **Going to a field (5.10)**: the page follows for 1.5 seconds, until the keyboard, the foot and what opens are there, and never stops at half of a title. The foot leaves out the name of the field if the message has it already. In a date only the part that is wrong is red.
- **Where the page stops (5.10)**: 12 dp above the field, so that no piece of what is above is seen. What opens or is saved in place stands in a `Whole` with its name, and the page stops at that name if both have room.
- **Where they type (5.10)**: the field, what is wrong with it and what was found stay in sight when the keyboard or the foot comes or grows. If there is no room for all of it, its lower end counts more, also when Save has just led to it. A date with a time is one question: the page stops at its name if the time has room below it.
- **Wrong, in the foot (5.10)**: only the button while the lower end of that field is in sight, because the field says it there. Else the foot says it, also while the keyboard is there. With large text only "Look at: Weight", because a sentence would be cut. "We don't know if this was saved." is never red.
- **Switch (5.8)**: on an iPhone the one of the phone. On Android our own of the same size, because the one that React Native gives has a pale knob that can't be seen on white.
- **Scale (5.8)**: with text of 130 % or more the ends are two lines, "0: No pain", and "7 of 10" with "Clear" stands below. From 160 % there are four cells of the same width in a line.
- **Nothing (5.12)**: without its tile if the head of the page has the same one, and the head has no "+ Add" while there is a button here.
- **Old data (5.12)**: one line with the sign for no connection and "Try again". "Try again" stands below only if both have no room beside each other. Records says so too when the numbers never came. One press loads again all that failed on the page.
- **What was just done (5.11, 5.12)**: the page that they come back to says it at its top, with a tick, until they leave it: `sayNext`.
- **Windows of the phone**: none. `notice.show` shows a soft card at the lower edge, below the page and never over it, until it is closed. It is no sheet: those are only for questions (3, 5.11).
- **Calendar (5.14)**: what the signs mean shows only the ring of today, because there is one sun on a page (3). With large text "Go to today" stands below the days. What the signs mean stands close below the last week, and the room that is left of the six weeks comes after it. The page opens with the week of today in sight, and so it does when it says what was just done: if there is no room, the head goes, never half of it, and what the signs mean is in sight too if it fits then. If that is not enough, the page begins at the estimate or at the name of the month, and never in the middle of a part. It never moves past what was just saved or past a day that isn't saved yet: then it stays at its top, also if the week of today is not in sight. Where the number of today is wider than its disc, as with very large text on an iPhone, that number is a little smaller. The sun of today keeps 3 dp to the edge of a period.
- **Sky (5.15)**: on Home, 200 dp only where all of the day still fits: the height of the phone without its bars, less 640 dp, but at least 120 dp. So "Open today's medications" is seen above the bar with up to five times on a phone that has 760 dp between its bars, and with fewer times on a lower one. When signing in it is always 200 dp. The signs of the clock turn white only when the pale hill is above them.
- **Edges of the phone**: what scrolls fades out below the clock (not in the dark of the sky while its lower edge passes there), and on pages without a bar or a foot above the line for going back. That is so on every page without a header; one with a header has its line there. The dark ground behind the clock ends with the round lower end of the sky, and never stands beside it on the white page. On Home the emergency button stays in its corner, 8 dp below the clock, while the page moves under it: help is always in reach. Once the page has moved, its ground is all ink 900 with a thin white edge, so that nothing shines through it by day or by night.
- **Rows (5.6)**: a name beside a value keeps at least 124 dp, times the size of the text, and else the value goes below. A phone number, and a time with its AM or PM, are never on two lines if one has room. The tile and the arrow stand at the first line when there are many lines and no tag, and always from 160 % text on. From 145 % on, a phone number stands on a line of its own above "Call": `CallPhone`.
- **Dates and times (5.9)**: with large text the boxes only grow as far as their digits and names need, so that year, month and day stand beside each other on a phone 360 dp wide at 200 %.
- **Large text on Android**: from Android 14 on, large letters grow less than small ones. What has to be as high as a line, such as the sign of "Saved.", counts with that: `useGrown`.
- **Another size of text or display**: Android draws the app anew then. The page that was open and what was typed in a form are kept in memory for that, never in the storage of the phone, and are gone once they sign out. Both belong to one person: nobody else ever gets them.
- **Checkups (8.6)**: a tag with a whole date stays on one line. If the name would have less than 124 dp beside it, it stands below the name.
- **Fold (5.11)**: from 160 % text on, one among `Rows` has their narrower sides. One in a frame of its own keeps 16 dp, as a card does.
- **A busy button (5.6)**: keeps its width. A `quiet` one shows the spinner in the place of its words.
- **A word about an answer (5.8)**: an answer that stands on a line of its own can have a `tag`, such as "New".
- **Tab bar (5.2)**: a white fade from behind the bar to the edge of the phone, so that no words are seen below it.
- **Home (6.1)**: "You need a refill soon." stands below the button and not above it. While the doses load, grey lines keep their place. The period calendar says "may start around", as its own page does.
- **Back (5.1)**: where the whole page became another one, such as the form of the profile, the arrow in the header, the swipe of an iPhone and Back of Android all lead to the one before. If something was typed in the profile form, they leave the page as anywhere else, and what was typed is kept.
- **Removing (5.6, 5.11)**: the same on every page: "Remove" as `quiet`, below the button that changes it, then a sheet. If no answer came, the sheet puts "Look again" first and says "Not now" in place of "Keep it", because nobody can keep what may be gone. Its title is then "Is it gone?", and the sentence about deleting comes back only once they looked and it is still there. The two questions about the code of the emergency card have no "Look again", but they say "Not now" too, and that nobody knows is not red.
- **A line of several things**: a dot between them, which stays with the part before it when the line breaks. A saved check-in has commas, because its parts have commas and "of 10" in them already. The rows of past check-ins, the card "Saved now" and the check-ins in the timeline have them too, with what hurts on a line of its own.
- **Timeline**: the sentence about sensitive records stands below the search and the filters, so that they don't move when the list comes.
- **Fields that are wrong together (5.7)**: if the two numbers of a blood pressure don't fit, both are red and one line stands below them.
- **One record (8.1)**: the tile in the head is white, because the head has the colour of its kind. States are words in the line below the name, not tags. In the list of conditions the first ones stand below "Now or in remission" if one of them is in remission. Where a label of a form is too long to read as a fact, the page of the record has a shorter one. A unit is only shown behind a value that has a number in it.
- **One person of the care team (8.5)**: has the head of a record, in the colour of its kind, and "Change" as `main` as there.
- **Past check-ins (8.2)**: rows with a short line, and the whole check-in on its own page. The form has a link to them.
- **Past doses (8.2)**: don't say how much was taken. Only the amount of today is saved, and on that day it may have been another one.
- **Measurements (8.3)**: have a day and no time, because no time is saved: see 13. "Added by you" is left out of the timeline too.
- **A day of the calendar (8.4)**: has no note, because none is saved for a day. The button is called "Add something for today" and stands in the foot. A day that was chosen and not saved yet has a hollow dot.
- **Week by week (8.4)**: a check-in that isn't saved is a row above the main button, as an unsaved day of the calendar is. Of an ended pregnancy, the days are closed rows inside the fold, one below the other and without a frame.
- **The preview of the emergency card (8.5)**: has no button to call, neither the emergency number nor a person, because whoever only checks the card must not call by mistake. It says in words what the page has.
- **Sign-in security and the activity log (8.7)**: the page keeps its name, "Sign-in security", as the title. "The second step is off" or "on", with "Since {date}", stands below it as `h2` and is no lead. The filters of the activity log are called "Everything" and "What I did".
- **Signing in, with the keyboard (8.7)**: the low sky and the name stay on phones from 700 dp on, and 240 dp more at 200 % text. On lower ones the page moves up to the field. The sun and the moon are always at least 8 dp below the clock or the Dynamic Island.
- **The keyboard on Android (5.1)**: the foot goes up and down with it, in 200 ms, and at once for who wants less motion.
- **Fields (5.7)**: names of medicines, people and places are not corrected and get no red line.
- **Tablet (4)**: no layout of its own. The column of 640 dp stands in the middle, and fields, main buttons and the words on the sky are as wide as it.
- **Looking for a country in the profile (8.7)**: "Save" is not there while they type, because on a small phone what was found would have no room. It is back once a country is chosen or kept, or the keyboard is gone.
- **The kept emergency card (8.7)**: opens as a page over the sign-in and while the account loads, and stays open when that ends. It has the emergency number. If the account takes more than three seconds, the page says so and offers the card.

## 6. Home

Pictures: `web/03-home-full.png`, `040-home-day.png`, `041-home-evening.png`, `042-home-night.png`, `043-home-early.png`, `010-home-empty-account.png`, `214-home-with-pregnancy.png`, `500-large-text-home.png`, `web/03-home.png`.

The rule of today stays: **others can see this screen, so it names no medicine, no condition and no doctor.**

### 6.1 For a person with data

From top to bottom:

1. **Sky.** At the right in the top corner a round button of 48 dp, white icon on ink 900 at 55 %, "Emergency card", which stays there while the page moves (5.16). On the hill: the day ("Tuesday, 29 December") in `bodySmall`, "Hello, Ana" in `display`, "How are you today?" and the `light` button "Start a check-in". The words "A check-in takes about 30 seconds." go away.
2. **Today** (`h2`), at the right "1 of 4 marked". Then the day as a line from morning to night, without a card:
   - Each time is a line of at least 48 dp: time at the left, how many at the right, "8:00 AM" and "2 marked", "1:00 PM" and "1 to mark", "9:00 PM" and "1 later". No names.
   - A thin upright line joins them. Past times have a small filled point if all is marked, and an empty one if not. No red and no "missed".
   - **Now** stands between them: the sun disc (14 dp, ink ring), the word "Now" and the time, and a hairline to the right. It moves each minute while the screen is open, and never with an animation.
   - A visit today is a line too: its time and "Visit". A sensitive one is not in the line.
   - A skipped dose counts as marked. Doses taken as needed are not counted.
   - More than five times: the past ones fold into "3 earlier times".
   - The whole part is one way to "Today's medications" (`second`, compact button below it). **Nothing is marked from Home**: with no name one could mark the wrong one.
   - "You need a refill soon." as a `soon` tag below the line.
   - No doses today, but medicines: "No dose times today." No medicines and no visit: the part is not there.
3. **Your next visit**, a card, if there is one and it is not today: "Tomorrow at 9:30 AM", "Open the visit". A sensitive one: the sentence of `home.nextVisit.sensitive`, without a day. Comes from `nextVisit` in `packages/domain`, as on the website.
4. **Period calendar** and **Week by week**, only if they were turned on for Home: one row each, with the sentence that is there today. An estimate always has its line "Estimates can be wrong. Don't use them as birth control." The week has no sun here: on Home the sun marks only now.
5. **My health** (`h2`): the six kinds in two columns, each a white cell with a 36 dp tile, name and count ("4 now"). One column of rows with text of 130 % or more. Same words as today.
6. **Family**, a row, if families are on. **Finish setting up**, a row with "{count} of 7", while it is not done.
7. The sentence about who can see what (`home.intro`, or that for teens or without families), in `bodySmall`, `textSoft`. It is not shortened.

"Sign out" is only in Me.

### 6.2 For a new person

As long as every list has loaded, all are empty, and nothing is said about allergies or medicines:

1. The sky, the same. The check-in is still the main thing to do.
2. **A good start** (`h2`), three rows with tiles: "Add a medication", "Add an allergy", "Make your emergency card". Below the title: "Add what you know. You can stop at any time." No ticks, no "0 of 3", no progress bar. The part goes away with the first record.
3. "Finish setting up", as a row.
4. Family, if on. Then the sentence about who can see what.

No row of zeros: "My health" comes with the first record.

### 6.3 If something fails

Each part loads for itself, and the sky is there at once. If the doses can't be loaded: "We couldn't load today's medications." with "Try again" in their place, never "Nothing left to mark today." If the lists can't be loaded, the same for "My health". The calendar and Week by week say nothing if they fail: an error would tell that they are on. `BringInOnOpen` stays mounted, whatever is shown.

## 7. The other places

- **Records** (`web/04-records-full.png`, `050-records.png`, `web/04-records.png`): title, then three groups with `h2`: "Health records" (conditions, medications, allergies, vaccines, visits, lab results, documents), "Every day" (today's medications, check-ins, measurements, period calendar, Week by week) and "People and papers" (care team, insurance, timeline, and the rest). Rows with tile, name, count at the right where Home knows it. No sentence below every name: only below those whose name doesn't say it (Timeline, Week by week, Doctor packet). What opens on the website stands at the end of its group.
- **Add** (`web/07-add-full.png`, `060-add.png`, `web/07-add.png`): first a dark ink block "Check-in", as on the website, then two columns of cells with tile and name, then "Measurement". The long sentences go away here, except one below "Medication": "What you take, also without a prescription". One column with large text.
- **Me** (`web/10-me-full.png`, `080-me.png`, `web/10-me.png`): name in `h1`, email below. The emergency card is first, as a card of its own with "Open". Then groups: "Your health" (questions, checkups, reminders, health apps), "Account" (profile, security, devices, privacy, activity), and at the end "Sign out" as `second`.
- **Family** (`070-family.png`, `web/28-family.png`): a real page. Tile, "Family", `family.intro`, main button "Open on the website" with its hint. It is only there if families are on.

## 8. The screens of each group

### 8.1 Records and documents

Pictures: `web/05-list-medications.png`, `100-*`, `101-*`, `102-*`, `105-*`, `110-*`, `115-*`, `120-*`, `125-lab-results-one*`, `126-*`, `127-*`, `130-*` to `132-*`, `400-*` to `425-*`, `440-*`, `450-*` to `455-*`, `460-*`, `011-*` to `015-*`, `019-*`, `504-*`, `600-*`, `601-*`, `605-*`, `610-*`.

- **Lists**: "+ Add" in the head. Current ones first without a title of their own if there are no others. Row: name, note, at the right one tag at most: "Severe" or "Life-threatening" for allergies, "Planned" for visits. "added by you" is left out in lists: it is true for nearly all. Every other mark stays: from a hospital, by a clinician, not checked, confirmed, ruled out.
- **One record**: soft head in the ground colour of its kind, from edge to edge below the header, with tile, name in `h1` and one line, such as dose and how often. For an allergy the severity as a tag. Marks below. Then `Facts`, then "Before you changed it" with the value it belongs to, never folded. Then care team card with its call button, if there is one. Then "Change" as `main`, compact, "Mark as completed" as `second`, "Remove" as `quiet`, which opens a sheet. Last the closing line.
- **One lab result**: `Lead` with the value exactly as typed and its unit, or its words. Below it the lab's range and the lab's mark, in ink, as they are. Then the chart, then the rest.
- **Covered** (`101-sensitive-covered.png`): lock tile, the kind, the day it was added, "Show" as the only button. No name, no tags, no "Change". Shown: "Hide" stands in the head and stays in reach.
- **Mark as completed** (`105-medications-complete.png`): opens in place and scrolls into view.
- **Forms**: first group without a title: what is needed and what nearly everyone knows. The others are folds with a title and a summary of what is in them.

  | Kind       | Open                                            | Folded                           |
  | ---------- | ----------------------------------------------- | -------------------------------- |
  | Condition  | name, do you have it now, since when            | details, notes                   |
  | Medication | name, dose, how often, do you take it now       | since when, why and who, notes   |
  | Allergy    | name, reaction, severity                        | since when, notes                |
  | Vaccine    | name, when                                      | which dose, where, notes         |
  | Visit      | kind, when, has it taken place                  | where and who, reason, notes     |
  | Lab result | name, result, unit, range, the lab's mark, when | where, group, is it final, notes |

  "This is sensitive" is always open at the end. An end date that is saved is never inside a closed fold without its summary. Labels are those of the website.

- **Documents**: camera, photos and files as three rows with icons. A document opens with its kind, title and date, and "Open" as main button, with the sentence about the copy beside it.

### 8.2 The day: check-ins and doses

Pictures: `web/09-check-in.png`, `web/14-doses.png`, `300-*` to `308-*`, `310-*` to `312-*`, `018-*`, `023-*`, `024-*`, `503-*`.

- **Check-in**: compact head "How are you today?", one line "Leave out what you don't want to answer." Three scales, symptoms as choices, the note. SaveFoot. After saving: the strip of the sky, "Your check-in is saved.", what they answered in one line, "Done" as `main`, "Correct it" and "Past check-ins" as `quiet`. No praise and no judgement.
- **Past check-ins**: summary first as plain numbers without a colour, then days as rows. Dates as `Filters`, own dates in a fold.
- **Today's medications**: title, the day in words, "1 of 4 marked". Doses in groups by time, time as `h3`, the sun and "Now" before the first one that is still to come. A dose: name, dose below it, then two buttons, "I took it" (`main`, compact) and "I skipped it" (`second`). Marked: one line with a tick and "Taken" or "Skipped" as a tag, and "Undo" at the right, always, as long as the page is there. Not marked in the past: "Not recorded", in `quiet`, with the same two buttons. The buttons go below the name if there is no room.
- "As needed" has one button, "I took it now". Then "Refill soon". Then "Your current medications" with their times, as a fold that is open if one has no dose times.
- No dose times at all: a card on top, "Set dose times and refills", that opens the website.
- `Said` stays beside the dose it is about. The words for "we don't know if this was saved" stay.
- **Past doses**: days as folds, the newest open. The same rows, the same way to mark and to undo.

### 8.3 Numbers and history

Pictures: `web/12-measurements.png`, `web/15-lab-results.png`, `web/16-lab-result-trend.png`, `web/17-timeline.png`, `320-*` to `324-*`, `430-*`, `125-lab-results-list*`, `145-*` to `147-*`, `016-*`, `017-*`, `022-*`, `502-*`, `611-*`, `612-*`.

- **Measurements**: "+ Add" in the head. Kinds as `Filters`. Lead with the newest value, the chart, then the values as rows: day at the left, value at the right. "From a health app" as a note where it is so. Table and chart can be switched.
- **Add a measurement**: kind first, then one big field (`number`) with its unit at the right, blood pressure as two fields side by side with their names above, then day with "Today" and "Yesterday", then time. SaveFoot. The hint of what is wrong names the field.
- **Lab results**: results of the same test in the same unit are one row by the same rule as the chart (`trendOf`): name, newest value and unit at the right, the lab's mark after it as it is ("High", in ink), day and "3 results" below. A result in words is not set as a number. Sensitive ones are never in a group and stay covered. The sentence that we don't say what it means stands above the list.
- **Timeline**: search field with a visible label, `Filters` in one line, months as `h2`, rows that can be pressed all over. No "Open" button in every row. "Found in" and the marks stay. The sentence about sensitive ones stays next to the search. Nothing found: says for what, and "Clear".

### 8.4 Period calendar and Week by week

Pictures: `web/11-period-calendar.png`, `web/25-pregnancy.png`, `web/11-period-calendar.png`, `200-*` to `213-*`, `330-*` to `338-*`, `027-*`, `501-*`, `613-*`.

- **Calendar**: section 5.14. Above it one lead: "Your next period may start around 12 January", with "Estimates can be wrong. Don't use them as birth control." directly below, never in a fold. Below it "Write something for today" as `main`, then "Your cycles" and "Settings" as rows. "Delete everything" is in Settings and opens a sheet.
- **A day**: title is the day in words. Bleeding as choices, pain as a scale, how you feel, note. SaveFoot. Next to the title arrows to the day before and after are **not** added: they would lose what was typed.
- **Your cycles**: two leads side by side, usual cycle and usual period, then the past ones as rows with the length at the right. The reasons why one doesn't count stay.
- **Week by week**: lead "Week 24", the due date below, "This is an estimate". Then a flat hill line with 40 small marks, the sun at this week, "Week 1" and "Week 40" at the ends. After week 40 the sun stays at the end and the words say the week. Ended: no line and no sun. Then "How are you today?" as `main`. Then the signs that need care now, all of them, open, with an `alarm` bar of 4 dp at the left, not folded and without a call button of our own. Then visits and tests as folds, with source and "Not yet reviewed by a doctor." in each open part.
- No baby, no fruit, no size, no congratulations.

### 8.5 Help: emergency card, insurance, care team

Pictures: `web/13-emergency-card.png`, `web/18-insurance.png`, `web/19-care-team.png`, `028-*`, `020-*`, `021-*`, `135-*` to `144-*`, `360-*` to `369-*`, `435-*`, `445-*`, `456-*`, `457-*`, `614-*`, `621-*`.

- **Emergency card**: the first thing below the title is the `call` button with the number, then in this order the country, "Not yet reviewed by a doctor.", "This page tells nobody that you need help. Only a call does that.", and "Another country" as `quiet`. The source in `legal`. No sky, no motion. Without a number that we know: the sentence of today in `h3`, and the choice of a country open.
- The card itself: white card, ink edge of 2 dp, name in `h1`, then allergies (first), medicines, conditions, blood type, people to call with a button each. "Entered by the patient, not verified." and "may be missing" stay readable, in `body`. "Change", "Code for your card" and "On this phone" follow.
- **Offline** (`621-emergency-card-offline.png`): the same part, with the time of the copy above it.
- **Making it**: choices as rows with checkboxes in folds. "See the card" leads to a step that **starts at its top** (`resetOn`), with the title "Check your card". Today it opens at the end (`365-emergency-preview.png`).
- **Code**: the code on white with 24 dp around it, at least 240 dp wide, whatever the text size.
- **Insurance** (`140-insurance.png`): each plan is a card like the one in a purse: ground #17474F, white, corners 16, shadow, at least 1.6 to 1, growing with its text. Kind, insurer, plan. The member ID stays covered and is asked for with a round 48 dp button with an eye, "Show my card" opens it large. Ended plans are white and quiet. The words in Add change to "Your plan and member ID", because photos are only on the website.
- **A photo** (`144-insurance-photo-full.png`): full screen on ink 900, turn and close as 48 dp buttons.
- **Care team**: rows with name, role, and a round 48 dp call button beside the row. Its spoken name says the number, and the number is visible on the person's page as a full `second` button. Sheet for removing.
- **Forms** of both: SaveFoot that says which field is wrong. Insurance opens with kind and insurer, then folds. Care team with name and role, then phone, then the rest.

### 8.6 Care: health questions, checkups, reminders, health apps

Pictures: `web/20-checkups.png`, `web/21-reminders.png`, `web/22-your-health.png`, `025-*`, `026-*`, `029-*`, `030-*`, `345-*` to `357-*`, `370-*` to `378-*`.

- **Your health**: seven parts as rows with what was answered as a note, "Not answered" if nothing. One opens at a time in place. Relatives as rows with "+ Add". Sexual health and cancer stay covered until asked for.
- **Checkups**: at the top the sentence that these are suggestions and "Not yet reviewed by a doctor.". Then "If something feels wrong, don't wait. Call your doctor.". Then three groups: due, later, and "Not suggested for you" folded. Each checkup is a fold: name, tag ("Overdue", "Due", both in `soon` and never red; a date in `quiet`). Open: what it is, why, source, the review sentence again, "I had this done". That form opens in place with "Today" and scrolls into view.
- **Reminders**: if the phone doesn't allow them, that stands on top with its button. Rows with the time as `value`, the text, the next time, and a `Switch` beside the row. "Don't rely on it alone for an important medication." stays visible, not in a fold. Days of the week as seven choices with full spoken names that wrap. Time through one field with the phone's 12 or 24 hours.
- **Health apps**: one `Switch` for each kind. It is on only after the phone has allowed it, shows a spinner meanwhile, and says "Allow again" if we need to ask. On an iPhone it never says that something is allowed, because we can't know.

### 8.7 Signing in and the account

Pictures: `web/01-sign-in.png`, `web/02-sign-in-code.png`, `001-*` to `008-*`, `web/23-profile.png`, `web/24-security.png`, `340-*` to `343-*`, `380-*` to `389-*`, `620-*`, `630-*`, `631-*`.

- **Signing in**: sky at the top with the name of the app, 200 dp, 96 with the keyboard open. White below. Title "Welcome back", email, "Send code". Second step: "Enter the code", to which address, one wide field with `number` and wide letter spacing, "Verify and sign in", "Send a new code" and "Use another email" as `quiet`. A code has 8 digits **or** 12 letters and digits, so the keyboard has letters, `textContentType="oneTimeCode"` and `autoComplete` are set, and only a code filled in by the phone is sent by itself. What is wrong stands at the field and not in a window of the phone (`002-*`, `005-*`). "New code sent." is a line that is read aloud. "New here? Create an account" at the end with its sentence about the website.
- **Not ready accounts** (`630-*`, `631-*`): plain head without a sky, what happened, what to do, "Sign out". The kept emergency card stays in reach. The title says what it is about and not "Home".
- **App start failed** (`620-*`): "We couldn't check your account.", "Try again", and the kept emergency card.
- **Profile**: Facts with a "Change" for the page, form with SaveFoot. "You haven't changed anything." in `textSoft` and not in red.
- **Security**: lead "The second step is off" or "on", one button. The key to copy in groups of four and as `copies`.
- **Devices**: this phone first with a `done` tag "This phone". The sentence that one can sign out others from here is wrong on the phone and gets its own words. Seconds in the times stay, they are meant.
- **Privacy**, **Activity**: Facts and rows in groups by day. Activity shows many lines that say the same: rows of the same kind in the same hour become one with a count, with all of them inside. Nothing is left out.

## 9. What must not get lost

1. Sensitive records show nothing before "Show", also not in a title, a chip, a summary of a fold, a sheet, a spoken name or the header. They cover again when the app is left.
2. No text says what a value means. Lab values, ranges and marks are shown exactly as typed.
3. "Not yet reviewed by a doctor." and the source stand where they stand today, in builds that show such content.
4. The words for "we don't know if it was saved" stay different from "it failed".
5. What was typed is never thrown away without asking.
6. The keys of the website's texts are not changed by the phone's work. Where the phone needs other words, it gets a key of its own.
7. A name of the app is only written with `APP_NAME`.

## 10. Accessibility checks for every screen

- 360 dp wide at 100, 130 and 200 %: nothing is cut, nothing overlaps, values stack, buttons wrap (`500-*` to `504-*`).
- One `header` role for the title, one for each part, none for decoration.
- Order when read aloud is the order seen. A fold says open or closed. A chosen thing says so. Tags are read with their row.
- No meaning by colour alone: check each screen in grey.
- Targets 48 dp, calendar and scales 44.
- After an action the focus is somewhere sensible: the new title, the field that is wrong, or the row that changed.
- "Reduce motion" and "bold text" of the phone work.

## 11. Words

New keys only. Each group has its own file in `packages/copy/src/features/`, made by the foundation. All words from the lists before that are not here stay. Builders may add a key under their own prefix if a screen needs it, by the rules of `docs/04_VOICE_AND_TONE.md`, plain, short, no dashes as punctuation, nothing in capitals, and list it in their report.

**Foundation, `phone-ui.ts`, prefixes `phone.ui.` and `phone.home.`**

| Key                           | Text                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `phone.ui.add`                | Add                                                                                             |
| `phone.ui.now`                | Now                                                                                             |
| `phone.ui.loading`            | Loading                                                                                         |
| `phone.ui.maybeOld`           | This may be out of date.                                                                        |
| `phone.ui.close`              | Close                                                                                           |
| `phone.ui.today`              | Today                                                                                           |
| `phone.ui.tomorrow`           | Tomorrow                                                                                        |
| `phone.ui.yesterday`          | Yesterday                                                                                       |
| `phone.ui.ofTen`              | {score} of 10                                                                                   |
| `phone.ui.chart.said`         | Newest: {newest}, {newestDay}. Lowest: {lowest}, {lowestDay}. Highest: {highest}, {highestDay}. |
| `phone.home.emergency`        | Emergency card                                                                                  |
| `phone.home.today`            | Today                                                                                           |
| `phone.home.marked`           | {count} of {all} marked                                                                         |
| `phone.home.time.marked`      | {count} marked                                                                                  |
| `phone.home.time.toMark`      | {count} to mark                                                                                 |
| `phone.home.time.later`       | {count} later                                                                                   |
| `phone.home.earlier`          | {count} earlier times                                                                           |
| `phone.home.visit`            | Visit                                                                                           |
| `phone.home.noTimes`          | No dose times today.                                                                            |
| `phone.home.dosesFailed`      | We couldn't load today's medications.                                                           |
| `phone.home.start`            | A good start                                                                                    |
| `phone.home.start.about`      | Add what you know. You can stop at any time.                                                    |
| `phone.home.start.medication` | Add a medication                                                                                |
| `phone.home.start.allergy`    | Add an allergy                                                                                  |
| `phone.home.start.card`       | Make your emergency card                                                                        |
| `phone.home.setUp`            | {count} of 7 answered                                                                           |
| `phone.home.group.records`    | Health records                                                                                  |
| `phone.home.group.daily`      | Every day                                                                                       |
| `phone.home.group.people`     | People and papers                                                                               |
| `phone.home.group.health`     | Your health                                                                                     |
| `phone.home.group.account`    | Account                                                                                         |
| `phone.home.insurance.add`    | Your plan and member ID                                                                         |
| `phone.home.family.open`      | Open on the website                                                                             |

**Records, `phone-rec.ts`, prefix `phone.rec.`**

| Key                    | Text                      |
| ---------------------- | ------------------------- |
| `phone.rec.addedByYou` | You added this on {date}. |
| `phone.rec.more`       | More details              |
| `phone.rec.since`      | Since when                |
| `phone.rec.who`        | Why and who               |
| `phone.rec.where`      | Where and who             |
| `phone.rec.notes`      | Notes                     |
| `phone.rec.filled`     | {count} filled in         |
| `phone.rec.call`       | Call {phone}              |

**The day, `phone-day.ts`, prefix `phone.day.`**

| Key                    | Text                                     |
| ---------------------- | ---------------------------------------- |
| `phone.day.leaveOut`   | Leave out what you don't want to answer. |
| `phone.day.done`       | Done                                     |
| `phone.day.correct`    | Correct it                               |
| `phone.day.took`       | I took it                                |
| `phone.day.took.label` | I took it: {name}, {time}                |
| `phone.day.skip`       | I skipped it                             |
| `phone.day.skip.label` | I skipped it: {name}, {time}             |
| `phone.day.marked`     | {count} of {all} marked                  |
| `phone.day.noTimes`    | Your medications have no dose times yet. |
| `phone.day.ownDates`   | Choose the dates                         |

**Numbers, `phone-num.ts`, prefix `phone.num.`**

| Key                | Text             |
| ------------------ | ---------------- |
| `phone.num.newest` | Newest           |
| `phone.num.values` | All values       |
| `phone.num.count`  | {count} results  |
| `phone.num.clear`  | Clear the search |

**Calendar and weeks, `phone-body.ts`, prefix `phone.body.`**

| Key                   | Text                                     |
| --------------------- | ---------------------------------------- |
| `phone.body.next`     | Your next period may start around {date} |
| `phone.body.goToday`  | Go to today                              |
| `phone.body.week`     | Week {week}                              |
| `phone.body.weekSaid` | You are in week {week} of about 40.      |

**Help, `phone-help.ts`, prefix `phone.help.`**

| Key                       | Text                                                |
| ------------------------- | --------------------------------------------------- |
| `phone.help.otherCountry` | Another country                                     |
| `phone.help.check`        | Check your card                                     |
| `phone.help.check.about`  | A stranger sees exactly this. Nothing is saved yet. |
| `phone.help.showId`       | Show the member ID                                  |
| `phone.help.hideId`       | Hide the member ID                                  |
| `phone.help.turn`         | Turn the photo                                      |
| `phone.help.call`         | Call {name}, {phone}                                |

**Care, `phone-care.ts`, prefix `phone.care.`**

| Key                     | Text                                                    |
| ----------------------- | ------------------------------------------------------- |
| `phone.care.due`        | Due                                                     |
| `phone.care.overdue`    | Overdue                                                 |
| `phone.care.later`      | Later                                                   |
| `phone.care.feelsWrong` | If something feels wrong, don't wait. Call your doctor. |
| `phone.care.allowAgain` | Allow again                                             |

If a text with the same meaning exists already (`checkups.*`, `cycle.*`, `healthApps.*`), use that one and leave the new key out.

**Account, `phone-acct.ts`, prefix `phone.acct.`**

| Key                          | Text                                         |
| ---------------------------- | -------------------------------------------- |
| `phone.acct.code.title`      | Enter the code                               |
| `phone.acct.code.sentTo`     | We sent it to                                |
| `phone.acct.code.new`        | Send a new code                              |
| `phone.acct.code.newSent`    | New code sent.                               |
| `phone.acct.code.otherEmail` | Use another email                            |
| `phone.acct.title`           | Your account                                 |
| `phone.acct.devices`         | These devices are signed in to your account. |
| `phone.acct.thisPhone`       | This phone                                   |
| `phone.acct.again`           | {count} times in that hour                   |

## 12. Left to the builder

- Exact curves of the glow, the hill line of the weeks, and new icons in the style of `Icon.tsx` (24 dp, lines of 1.75, round ends).
- How `Screen` finds a field (measuring it or a list of places), as long as 5.10 is true.
- Which fields go into which fold beyond the table in 8.1, if a real form reads better.
- Wording of spoken names that are not in a table.
- Whether the small title in the header is built now, and pulling to load again.
- If a part of this can't be done well on one of the two phones: the simpler way, and one line in the report.

Not left to the builder: the colours, the sizes, where the sun is used, what Home names, and section 9.

## 13. Questions for the owner

1. Home shows at what times medicines are due, never their names. Today it says only how many. We go on with the times. If you prefer only the number, one constant (`SHOW_TIMES_ON_HOME`) turns the times off, and Home then says "3 still to mark today."
2. Should the website follow later: answers that are light with a tick and not dark like a button, and the new colours for measurements, check-ins, care team, period and insurance?
3. In sentences the app's name is written in capitals, as everywhere now. The name is still open, so nothing is changed here.
4. Should a measurement have a time? It needs a new field in the database, the API, the website and the phone. Until then the form has none, and the hint of the note says that one can write it there.

## 14. The work

The foundation lands first, alone. Then the seven groups, in any order or side by side. They touch different files. Paths below are under `apps/mobile/src` if nothing else is said.

**Rules for every group**

- Change only files in your list. Something missing in a shared part goes into your report, or you build it inside your folder. Don't change `ui`, `navigation`, `features`, `packages/*` (except your copy file) or another group's tests.
- Never change or delete an existing copy key. Use a new one in your file. What nobody uses any more is taken out at the end, by whoever puts it together.
- Tests that check old words or labels are changed on purpose, in the same commit, one by one. No test of privacy, of sensitive records, of drafts or of "we don't know if it was saved" is made weaker.
- Done means: `pnpm --filter @familia/mobile typecheck`, `lint` and `test`, and the tests of `@familia/copy` pass, and prettier has nothing to say. New pictures of each of your screens with data, empty, with a mistake, failed, and at 200 % text size on 360 dp stand beside the old ones, and section 10 is checked.
- Files that no list names, such as `lib/api.ts`, `lib/drafts.tsx`, `lib/at-sign-out.ts` and `lib/health-*.ts`, are not changed: they are not about looks.
- A line for `apps/mobile/README.md` goes into the report. The foundation owns that file.

### 14.0 Foundation

Owns: `packages/tokens/**`, `packages/ui-mobile/**`, `packages/copy/src/en.ts`, `packages/copy/src/features/phone-ui.ts` and the seven empty files of the groups, `apps/mobile/{app.json,app.config.js,package.json,App.tsx,README.md,BUILD.md,plugins/**}`, the lock file, `assets/fonts/**`, `ui/**`, `navigation/**`, `features/**`, `lib/use-form.ts`, `lib/use-load.ts`, `lib/use-back.ts`, `lib/dates.ts` (new), `lib/my-health.ts`, `lib/signed-in.tsx`, `lib/website.ts`, `lib/me/dates.ts`, `lib/me/fields.ts`, `lib/me/versions.ts`, `lib/me/fresh-auth.tsx`, `screens/HomeScreen.tsx`, `screens/PlaceScreens.tsx`, `screens/FamilyScreen.tsx`, `screens/SignOutButton.tsx`, `screens/doses/DosesCard.tsx`, `screens/cycle/CycleHomeCard.tsx`, `screens/pregnancy/PregnancyHomeCard.tsx`, `screens/daily/**`, `screens/me/parts.tsx`, and in `apps/mobile/tests`: the stand-ins and helpers, `ui`, `features`, `screens`, `shared-screen` and `settings`.

Also:

- `screens/me/parts.tsx` and `screens/daily/Removal.tsx` become thin parts over `ui`, with the same names and props, so that all groups can go on importing them.
- The stand-ins get what the groups will need: `Animated`, `Switch`, `Modal`, `RefreshControl`, `Dimensions`, `useWindowDimensions` with a text size, `AccessibilityInfo.isReduceMotionEnabled`, `RadialGradient`, and measuring.
- `tests/me-records.test.tsx` is split, without changing what it checks, into `me-results.test.tsx`, `me-timeline.test.tsx`, `me-insurance.test.tsx` and `me-care-team.test.tsx`, so that two groups don't meet in one file.
- `DosesCard` is Home's "Today". It gets its data from `useToday`, whose name and result in `doses/TodayScreen.tsx` stay as they are.
- `Trend` keeps `{ id }`, `CardView` keeps `{ card }`, `CallNumber` keeps `{ country }`, `KeptCard` keeps its props: other groups use them.

Pictures: those of sections 6 and 7, and `web/03-home.png`, `web/04-records.png`, `web/07-add.png`, `web/10-me.png`, `web/28-family.png`.

Checks: all three weights of Mona Sans are drawn on Android and on an iPhone, also in fields, tabs and the header. No `fontWeight` in `ui`. Home with data, new, failed, with the four hours of the day, with families on and off, at 200 %. No name of a record on Home, proven by a test. A wrong field scrolls into view and gets the focus, proven by a test. Swiping back and Android's Back work on every page. All screens that nobody has reached yet still open.

### 14.1 `rec`: records and documents

Owns: `records/**`, `screens/RecordScreens.tsx`, `screens/DocumentScreens.tsx`, `packages/copy/src/features/phone-rec.ts`, tests `records`, `documents`, `clean-image`.

Checks: a form with a mistake says which field and shows it. A covered record shows only kind and day, also in the header and to a screen reader. A lab value is letter for letter what was typed. "Before you changed it" is visible without opening anything. Removing asks in a sheet and handles "we don't know".

### 14.2 `day`: check-ins and doses

Owns: `screens/check-ins/**`, `screens/doses/**` without `DosesCard.tsx`, `packages/copy/src/features/phone-day.ts`, tests `check-ins`, `doses`.

Checks: at 360 dp all eleven cells of pain are at least 44 wide. Nothing is chosen before a press. A marked dose can always be undone, also under Past doses. A sensitive medicine is never named. The button and the state never have the same word.

### 14.3 `num`: numbers and history

Owns: `screens/measurements/**`, `screens/me/ResultsScreens.tsx`, `screens/me/Trend.tsx`, `screens/me/TrendChart.tsx`, `screens/me/TimelineScreen.tsx`, `lib/me/timeline.ts`, `lib/me/records.ts`, `packages/copy/src/features/phone-num.ts`, tests `measurements`, `me-results`, `me-timeline`.

Checks: both charts are the one `LineChart`. No colour or word says what is good. The lab's mark is in the list. Results are only grouped by the rule of the chart, sensitive ones never. The older ones of a group can be reached. The table has every value.

### 14.4 `body`: period calendar and Week by week

Owns: `screens/cycle/**` without `CycleHomeCard.tsx`, `screens/pregnancy/**` without `PregnancyHomeCard.tsx`, `packages/copy/src/features/phone-body.ts`, tests `cycle`, `pregnancy`.

Checks: every sign of the calendar can be told in grey and is spoken. The arrows don't move from month to month. The sentence about birth control stands next to every estimate. All signs that need care are visible without opening anything. Week 41, an ended one and the first days look right. Questions before deleting are in a sheet and seen at once (`334-*`, `338-*`, `213-*`).

### 14.5 `help`: emergency card, insurance, care team

Owns: `screens/me/EmergencyScreen.tsx`, `EmergencyEditScreen.tsx`, `EmergencyCodeScreen.tsx`, `CardView.tsx`, `CallNumber.tsx`, `KeptCard.tsx`, `QrCode.tsx`, `CareTeamScreens.tsx`, `InsuranceScreens.tsx`, `lib/me/{call,card-copy,follow-card,countries,plan-form,test-version}.ts`, `packages/copy/src/features/phone-help.ts`, tests `me-emergency`, `me-insurance`, `me-care-team`.

Checks: the number can be called without scrolling at 200 % on 360 by 640 dp. The preview opens at its top. The kept card opens without a connection and looks the same. Saving a wrong insurance or care team form says what is wrong. The member ID is only loaded when asked for.

### 14.6 `care`: health questions, checkups, reminders, health apps

Owns: `screens/me/HealthScreen.tsx`, `CheckupsScreen.tsx`, `CheckupForms.tsx`, `lib/me/health.ts`, `lib/me/checkups.ts`, `screens/reminders/**`, `lib/reminders/**`, `screens/health-apps/**`, `packages/copy/src/features/phone-care.ts`, tests `me-checkups`, `reminders`, `reminder-phone`, `reminder-rules`, `health-apps`, `health-days`, `native-health`.

Checks: nothing about when reminders are planned or what health apps send is changed. The review sentence and the source are in each open checkup. No red for overdue. A switch is only on when it is true. Sensitive answers and their dates stay covered. `BringInOnOpen` still shows nothing.

### 14.7 `acct`: signing in and the account

Owns: `screens/SignInScreen.tsx`, `screens/AccountScreen.tsx`, `screens/me/ProfileScreen.tsx`, `SecurityScreen.tsx`, `PrivacyScreen.tsx`, `DevicesScreen.tsx`, `ActivityScreen.tsx`, `lib/account.ts`, `packages/copy/src/features/phone-acct.ts`, tests `sign-in`, `account`, `me-account`, `session`.

Checks: a code of 8 digits and one of 12 letters and digits both work, and so do the second step's codes. No window of the phone for what is wrong. The button is above the open keyboard on 360 by 640 dp. The app never says whether an email has an account. The kept emergency card is in reach from every page for an account that is not ready.
