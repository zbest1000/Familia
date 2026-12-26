# Personal Health Core: Build Roadmap

Part 1 is six separately releasable steps. Each gets its own detailed plan, written when the step before it is finished, so it is based on real code. Step 1: [foundation plan](2026-12-26-step-1-foundation.md). Step 2: [design](../specs/2026-12-26-step-2-shell-profile-family-design.md) and [plan](2026-12-26-step-2-shell-profile-family.md), built after step 1 passes its final review.

Spec: [design](../specs/2026-12-26-personal-health-core-design.md). Rules: [research](../research/2026-12-26-health-information-sharing.md).

| Step                           | A person can now…                                                                                  | Main work                                                                                                                                                                                 | Spec                 | Finished when                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------- |
| **1. Foundation**              | Sign in and stay signed in safely; protect the account with a second step                          | Working checks, database isolation, clean logs, cookie sessions, second step, FHIR mapping, family visible                                                                                | 6, 8, 9              | User A cannot reach user B's data in any table, proven by tests             |
| **2. Shell and profile**       | Join on a phone, answer health questions, record allergies, vaccines and visits                    | New navigation, consent and separate health-data policy, onboarding, `HealthProfile`, family history, record screens, sensitive marking, country setting (emergency number, dates, units) | 7, 7.1, 8, 7.10      | Onboarding takes under five minutes at 375px                                |
| **3. Checkups**                | See what is due and why                                                                            | `packages/checkups` rules and schedule, checkup screens, opt-in sexual health section, clinician review status, no US recommendations shown as due outside the US                         | 7.2, 7.10            | Every rule has boundary tests; unreviewed rules cannot appear in production |
| **4. Daily life**              | Track medication and appointments; get reminders to walk, stand and drink water                    | Care team, appointments, dose schedules, wellness reminders, journal, web push, email                                                                                                     | 7.3, 7.4, 7.8, 7.9   | No duplicate or late sends across restarts and clock changes                |
| **5. Emergency and insurance** | Open the emergency card offline; show an insurance card                                            | Emergency card, device access, QR page, insurance plans, member ID encryption, Apple Wallet and Google Wallet cards, emergency number by country                                          | 7.5, 7.6, 7.10       | Card opens with the network off; a disabled QR stops working at once        |
| **6. Whole picture**           | See one timeline, accept scanned results, hand a doctor a clear summary, take or delete their data | Results review, timeline, final Home, doctor summary with optional journal summary, FHIR export, deletion, document languages, International Patient Summary                              | 7, 7.7, 7.8, 8, 7.10 | Export passes the HL7 validator; deletion leaves nothing behind             |

Steps run in order, except that 3 and 5 can run side by side after 2.

**Family** is visible from step 1 (owner, 2026-12-26). Creating and joining a family by link or QR code is part 2b of step 2. The family tree, sharing choices and teen accounts get their own design; the designer suggests right after part 1. See the [family requirements](../specs/2026-12-26-family-sharing-requirements.md).

## Needed from the owner

| What                                                                                             | Needed before                          |
| ------------------------------------------------------------------------------------------------ | -------------------------------------- |
| Fix GitHub billing, so automated checks run                                                      | Step 1 is merged                       |
| Confirm no one else has a real account                                                           | Step 1 is deployed                     |
| Clinician to approve checkup rules                                                               | Step 3 is released (start looking now) |
| Privacy lawyer: policies, consent wording, state laws, legal-demand policy                       | Any real user                          |
| Apple developer account and Google Wallet issuer account, with Google's approval for health data | Step 5 wallet cards (apply early)      |
| Privacy review for each country outside the US                                                   | Opening the app in that country        |
| Verified sending domain for email                                                                | Step 4 is released                     |
| Independent security test                                                                        | Any real user                          |

## After part 1

Phone app, then hospital import (part 2, see the [notes from step 1](../research/2026-12-26-hospital-import-notes.md)), then cycle and pregnancy (part 3), including the flow calendar and daily pregnancy check-in on the step 4 journal.

## Before launch

Found while building step 1. Each must be done or consciously accepted before real people use the app.

- Alarm on unusual numbers of wrong sign-in codes across all accounts. With eight digits, an attack on 10,000 accounts has about a 0.3% chance a day of opening one of them.
- Alarm on the email sending quota, and a way to handle floods of code emails to one address without letting an attacker block its owner.
- Clean-up job for old sign-in codes: the rows hold email and IP addresses.
- Confirm the load balancer passes real client addresses to the API. If it does not, everyone shares one rate limit.
- The production database must not use a Turkish locale, which lower-cases the letter I differently in email addresses.
- Read-only storage key for the document worker.
- Go through the first release and the upgrade in `deploy/k8s/README.md` once on a test cluster. The steps, the network policies, External Secrets and the scaling of the workers were never tried on a real one.
- Isolate the process that reads documents. A file that takes it over could read the worker's passwords and reach the network.
- Measure the memory of the API during several large uploads at once against its limit of 512Mi, and of the web server against its limit of 256Mi.
- Make one phone build with EAS and start it. None was made while building step 1, which upgraded Expo.
- Check the phone app's permission questions on a real device: that each text appears, is true, and is asked only when it is needed.
- Test the phone app on real devices after the Expo upgrade.
- Time limit for background jobs, and an alarm when a document scan or notification worker hangs. A worker that stops is restarted; one that hangs goes unnoticed today.
- Try one website sign-in in Firefox and Safari.
- API images built by hand before December 2026 could contain `apps/api/.env`. Replace any secret in that file if such an image was shared.
- Clear the lab values that older versions of the document reader stored: empty `data.analytes` of every `StagedExtraction`. They can have a wrong number, unit or flag, and nothing in the row says which.
- Since the commit that added this line, the document reader stores no lab values, because rules on scanned text kept yielding values that the document does not state. They come back only with their own design, and a screen where the person confirms each value beside the picture of the page. The earlier code is at commit `7dbde2a` (`services/ocr-pipeline/src/lab-values.ts`). Test cases for the design, which that code got wrong:
  - "Non-HDL" with a typographic hyphen or a dot, stored as HDL
  - "Glucose 2 hr 140", giving 2
  - "160-189 (high)" and "≥6.5 (diabetes)", taken for the normal range
  - "6. 7 %" and "3·4"
  - "Goals" and "LDL 100" on two lines, and "Urine" and "Glucose 100" on two lines
  - a date "12-26", taken for a range
- The doctor PDF for names in Chinese, Arabic, Hebrew and Hindi letters. It leaves a line to write such a name by hand, and is refused for a medication or condition in them. A Chinese font is large, and the other three need letters that are joined or run from right to left.
- Back up the database before the first deployment of step 1, and confirm that nobody has a real account. Two of its migrations clear answers that people never gave themselves.
- A way to reach a person for somebody who is locked out of their account.
- Keep people signed in on the phone. The app signs them out after about 15 minutes.
- Try the website once with a real screen reader.
- Limit how many large uploads the API holds in memory at once, or stream them to storage.
