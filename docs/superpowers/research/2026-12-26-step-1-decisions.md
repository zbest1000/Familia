# Step 1: decisions made while building, and small points left

Step 1 merged on 2026-12-26 (commit `c7f4800`). The approved designs left these choices open. Each can be changed; the last column says what a wrong choice costs.

## Decisions

| Decision                                                                                                                        | Why                                                                        | If it is wrong                                     |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------- |
| Sign-in codes have eight digits, and more after repeated wrong guesses. Nobody is ever locked out.                              | Six digits were too easy to guess across many accounts                     | People type two more digits                        |
| Turning the second step on needs a fresh check. The recovery codes are saved first. An email lets the owner undo it for 7 days. | One leaked email code could lock the owner out                             | A little more to do once                           |
| Two accounts whose emails differ only in letter case stop the migration.                                                        | Joining them could show one person's records to another                    | Someone sorts them out by hand                     |
| Unclear or contradictory health information asks the person. Half doses are refused.                                            | A wrong dose can harm                                                      | More questions during an import                    |
| The document reader stores no lab values.                                                                                       | Rules on scanned text kept yielding wrong ones                             | Lab values come later, with a screen to check them |
| The doctor PDF says what was left out, and shows old and unknown allergies, marked.                                             | "None" where something is missing is dangerous                             | The doctor learns that something was left out      |
| Two migrations clear blood-relation answers and check-in rhythms that people never gave.                                        | Defaults had been stored as if they were answers                           | Real answers are lost, if anyone has real data     |
| The activity log shows only entries about yourself.                                                                             | Anything else could tell about relatives                                   | One rule and one label change                      |
| Alerts that promise not to name the sender do not name them in the activity log either.                                         | The promise would be broken there                                          | None                                               |
| Light colours only.                                                                                                             | The dark ones were hard to read                                            | Dark mode is built later                           |
| Language files for reading documents are part of the image. No tool reports usage to its maker.                                 | No third party should learn anything, and the reader hung without internet | Larger image                                       |
| The web server opens a new connection to the API for each request.                                                              | No answer can ever reach the next visitor                                  | About 470 requests a second for each web server    |

## Small points left

None of them loses or exposes data. What must happen before launch is in the [roadmap](../plans/2026-12-26-personal-health-core-roadmap.md); what belongs to hospital import is in its [notes](2026-12-26-hospital-import-notes.md).

- A form with the same help text on two fields shows the same label twice. Show the field's name too.
- Close to the memory limit, a very large scan can be read once and not the next time. The app says when a page was not read.
- `POST /vault/documents` answers 500 instead of 400 to a request that is not a form.
- A document that waits for more than a day while the reader is down can be marked as not readable.
- Many waiting sign-in attempts hold connections to the database during an attack.
- Required test coverage is written in the settings, but not enforced.
- The production database must not use a Turkish locale, because emails are compared in lower case.
- Invites and downloads do not ask for a fresh check of who is there. Decide this in step 2 for family links, and in step 6 for downloads.
- Anonymous alerts to blood relatives still say "biological relative".
- `src/pdfjs.ts` in the document reader changes PDF.js while loading it. A pnpm patch would be the usual way.
