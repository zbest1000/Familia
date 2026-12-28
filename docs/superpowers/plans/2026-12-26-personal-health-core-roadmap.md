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

| What                                                                                                 | Needed before                     |
| ---------------------------------------------------------------------------------------------------- | --------------------------------- |
| Fix GitHub billing, so automated checks run                                                          | Step 1 is merged                  |
| Confirm no one else has a real account                                                               | Step 1 is deployed                |
| A doctor's answers to the [questions for a doctor](../research/2026-12-27-questions-for-a-doctor.md) | Nothing waits for it: a follow-up |
| Privacy lawyer: policies, consent wording, state laws, legal-demand policy                           | The end of the test version       |
| Apple developer account and Google Wallet issuer account, with Google's approval for health data     | Step 5 wallet cards (apply early) |
| Privacy review for each country outside the US                                                       | Opening the app in that country   |
| Verified sending domain for email                                                                    | Step 4 is released                |
| Independent security test                                                                            | The end of the test version       |

**Questions for a doctor are a follow-up** (owner, 2026-12-28). They stop nobody from signing up or using the app, and no step waits for them. Whoever builds something medical adds their questions to the list. The [part 1 design](../specs/2026-12-26-personal-health-core-design.md) (7.2) hides checkup rules in production until a clinician has reviewed them. The step 3 design settles with the owner how to show them before that.

## After part 1

Phone app, then hospital import (part 2, see the [notes from step 1](../research/2026-12-26-hospital-import-notes.md)), then cycle and pregnancy (part 3), including the flow calendar and daily pregnancy check-in on the step 4 journal.

**Weight over time** (owner, 2026-12-28): weights with their dates and a chart, on the step 4 journal, next to pain and mood. Until then the app keeps the latest height and weight, and works out the BMI from them, on the health page in Me and in the doctor PDF. The FHIR export has height and weight, and not yet the BMI.

**Results from a lab** (asked for by the owner; the fetching is built, no lab is registered): when a health system is connected under Records, laboratory results come in with the other records and wait to be checked by the person. It was tested only against a stand-in system. Until the owner registers as a developer with a company such as Labcorp, Quest or Epic, the app says that no system can be connected, and people type each result in. Still open, in this order:

1. The owner registers as a developer with the companies to connect, and the addresses go in the settings described in [connecting health systems](../../connecting-health-systems.md).
2. Try it with a real system, and compare what comes in with what the person typed, so nothing shows twice.
3. Read whole reports (`DiagnosticReport`), so a panel keeps its name, day and laboratory. Today only single results with a value come in, at most 500.
4. Import with `fromFhirLabResult`, `fromFhirLabReport` and `withReport`, and show what needs a second look. The unique key on `userId`, `sourceSystem` and `sourceRecordId` keeps the same result from coming in twice.

**Asking questions about your own health data** (owner, 2026-12-28; a later addition, not built): a chat on the phone where a person asks about their health and their records in their own words, answered by a small language model that runs on the phone itself. What is decided so far:

- The model runs on the device (Apple's and Google's built-in models, through a small native piece for each phone under one shared screen). The questions and the records it reads do not leave the phone.
- It may read everything the person keeps in the app: records, check-ins and journal notes, measurements, lab results, the period calendar, and also the app's own help texts, so that it can answer how to do something. Sensitive records are included, because nothing leaves the phone. This holds only while the model truly runs on the device: a model that sends text to a server would need the person's clear agreement first, and is not planned.
- It answers from the person's own records and says which record each statement comes from. When the records don't say, it says so.
- It follows the app's rule: it never diagnoses, never says someone is healthy and never calls a value good or bad. It can explain what a word means, find and add up what the person wrote down, and help prepare questions for a doctor.
- What a person can ask it (owner, 2026-12-28): about their tests ("what was my last cholesterol result, and what does that test measure?"), about their medications ("what is this medicine for, and when do I take it?"), for summaries ("sum up my last three months for my doctor"), and for basic general health advice of the kind a health website gives ("what helps with a cold?").
- General advice is the hard part. It is given as general information with its source named, the same for everyone, and never as a judgement about this person ("your result is fine", "you have", "stop taking"). For anything that sounds urgent it says to call the emergency number or a doctor. Where the general information comes from must be settled first: a small model's own memory is not a safe source, so it needs a set of reviewed texts kept on the phone that it answers from.
- Open before building: what it may say about medicines and symptoms (for a doctor and a lawyer), what to do on phones without a built-in model, and how to test that it does not make things up.

## Before launch

Found while building step 1. On 2026-12-28 the owner accepted that people use the test version with their own data before these are done. The [follow-up list](../research/2026-12-28-follow-ups.md) says which come first. All of them come before the app stops calling itself a test version.

- Alarm on unusual numbers of wrong sign-in codes across all accounts. With eight digits, an attack on 10,000 accounts has about a 0.3% chance a day of opening one of them.
- Alarm on the email sending quota, and a way to handle floods of code emails to one address without letting an attacker block its owner.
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
- The doctor PDF for names in Chinese, Arabic, Hebrew and Hindi letters. It leaves a line to write such a name by hand, and is refused for a medication or condition in them. The same goes for Japanese. A Chinese font is large, and the other three need letters that are joined or run from right to left.
- Back up the database before the first deployment of step 1, and confirm that nobody has a real account. Two of its migrations clear answers that people never gave themselves.
- A way to reach a person for somebody who is locked out of their account.
- Try the website once with a real screen reader, and the doctor PDF too.
- Limit how many records a list can have, or load it in parts. A list has no maximum today.
- One rule for how long internet addresses are kept: those of ended sessions, and those in the activity log of other people after an account was deleted. There is none yet.
- Remove the phone permissions that nothing uses (camera, storage, biometrics and Health Connect in `apps/mobile/app.json`), or build what they are for. Stores ask why an app needs them.
- Limit how many large uploads the API holds in memory at once, or stream them to storage.

## Carried over from step 2

- **Before a FHIR export leaves the app:** a clinician or a FHIR expert checks three codes: SNOMED CT 781382000 (cancer of colon or rectum) and 1003774007 (latex), and LOINC 67741-9 (years of smoking).
- **Before an import route:** an answer that has only a day shows the day before in the doctor PDF for people west of UTC (`saidOn` in `apps/api/src/exports/packet-dates.ts`). And decide what "confirmed" means after the person changes such a record: the PDF then leaves it out, and the export keeps it.
- Ask whether two cancers were found in the same relative. Two sisters are another risk than one with two. Until then, the PDF and the export say only that several lines can be about the same relative, and not that nobody asked.
- A new version of the text about sharing name and age does not ask again those who agreed to the old one (`apps/api/src/account/account-state.ts`). Build that before changing the text.
- Phone: when the answer to a renewal of the session is lost, the person has to sign in again.
- Phone, once it can make the doctor PDF: tell the person what was left out (`leftOut`), and that a name has to be written by hand (`nameByHand`).
- When co-managing a profile is designed, decide what happens to it when its owner deletes their account. Today a co-managed profile stays, but nobody can see it, and the records that the owner had added to it are gone.
