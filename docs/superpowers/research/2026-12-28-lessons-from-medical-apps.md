# Lessons from medical apps on Mobbin

Looked at on 2026-12-28: the [medical category](https://mobbin.com/explore/mobile/app-categories/medical). Without an account it shows ten screens, one each from ten apps, and no complete flows. So these are lessons from single screens. We take ideas, not pictures, icons or texts.

## What they do, and what we could do

| Seen in                                        | What works there                                                                                      | Familia today                                           | Proposal                                                                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| CVS Health, Plazo                              | Record types as rows: an icon, the name, an arrow. The whole row can be tapped                        | Underlined links with a count                           | **1. Rows with an icon, count and arrow** on Home, Records and Add                                                    |
| Apple Health "Medications"                     | A week of dots on top, what is due today, and what was already taken with its time                    | A list of medications, no taking                        | **2. Medication day view** in step 4                                                                                  |
| Flo "Today"                                    | Large buttons with a word and a small picture. Several can be chosen on one page, then saved together | Check-in with a form                                    | **3. Daily check-in with tap buttons** in step 4, with the 0 to 10 pain scale. Reminders are set up right beside them |
| Zocdoc                                         | The next appointment is on the first page, with the one thing still to do                             | Home shows only how many visits there are               | **4. Next visit on Home**, with "Print a summary for this visit"                                                      |
| Hers                                           | A line with four steps shows where a request is                                                       | A request to join a family is a sentence                | Not now. Ours has only two steps                                                                                      |
| Ada                                            | One sentence on a quiet page says why questions follow                                                | The reason is above the first questions, on a long page | **5. A short opening page** before the health questions, and one question at a time on phones                         |
| Superpower "Health Records"                    | Search and a filter above the documents                                                               | None                                                    | **6. Search in Records**, together with loading long lists in parts                                                   |
| GoodRx "0 prescriptions", CVS "0" free screens | Empty lists look finished or are hidden                                                               | "(0)" for never answered and for none                   | **7. Say "Not answered yet" or "None that I know of"** in place of (0)                                                |
| Plazo "Mi Historial médico"                    | Says on top who can add and change the record                                                         | Only in the health questions                            | **8. "Only you can see this"** at the top of Records                                                                  |
| Most of them                                   | One color of their own marks what can be tapped                                                       | Black, white and gray                                   | **9. One accent color**, chosen with the new name                                                                     |

## What we don't copy

- Advertising between health records (Hims, Hers, GoodRx).
- A color as the only sign that a dose was taken (Apple Health's dots). People who can't tell colors apart need a mark or a word too.
- Small gray text (Flo, Superpower).
- A row that names a sensitive condition on a screen others may see (Hims). Our lists keep those names closed.

## What we built from it (2026-12-28)

Proposals 1, 4, 7, 8 and 9, in a look of our own. The first try, colored folders with tabs, was too playful. The second is calm:

- Home opens on **a quiet landscape whose sky follows the day**: sunrise, daylight, dusk or the moon, by the clock where the person is. The daily check-in stands on its nearest hill. The front page has the evening sky.
- Everything below is white, with fine lines, one deep ink color, and round buttons.
- Each kind of record has its own icon in its own soft color, the same on Home, Records, Add, its list, its forms and its pages. The word is always there too, so nobody needs the color.
- Home says in words what is in each list: "2 now", "None that you know of" (only if they told us so) or "Nothing yet".
- Home shows the next visit, with a link to the summary for the doctor. Of a sensitive visit it says only that there is one.
- One font, Mona Sans, served by us, so no other company learns who reads a page.

The colors are in `packages/tokens`, the sky in `apps/web/src/lib/sky.tsx`, the kinds in `apps/web/src/lib/record-looks.tsx`. The phone app gets the same look when it is built.

## Still to do

5 changes the health questions. 2 and 3 belong to step 4, 6 to the work on long lists.
