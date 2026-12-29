# Personal Health Core (Part 1): Design

Status: **approved by the owner on 2026-12-26.** Sections 7.8 and 7.9 and the rules in section 8 marked "added after approval" came from the owner's message approving the design and the research it asked for. Items marked **[call]** were decided by the designer, not the owner.

## 1. Intent

The product is changing from a family health-sharing app to **one place for a person's whole health life**, replacing the many separate apps and websites people use now. Family sharing becomes a secondary, later feature.

Part 1 is the core for any adult. It should be useful to one person on day one, with no relatives, devices or hospital connections. It answers three questions: _What am I due for? What do I need to do today? Where is my information when I need it?_

### Whole-product order (agreed)

1. **Core (this document)**
2. Record import from hospital and clinic portals
3. Cycle, pregnancy and postpartum
4. Devices (Apple Health, Health Connect), mood and sleep
5. Labs and health age
6. Doctor access
7. Family tree, family sharing and children's records ([owner's requirements](2026-12-26-family-sharing-requirements.md))

**Changed by the owner on 2026-12-26:** family is a visible feature in its own right, not a hidden later one. Creating or joining a family is part of onboarding (step 2). The tree, sharing choices and children's records get their own design; its place in the order is open. The owner also asked for teen accounts connected to a parent or guardian. Until they are designed and legally reviewed, sign-up stays for people of 18 and over.

Platform order (owner's decision): **web first, then phone app, then name.**

- The web app must work well in phone browsers.
- **[call]** The phone app starts once part 1 is live on the web. Part 4 depends on it, because Apple Health can only be read by an iPhone app.
- "Familia" stays as the working name. The final name is needed before the first app store release, because the app's permanent ID cannot change after that.

## 2. Goals

- See overdue and upcoming checkups, today's medications and appointments, and a health summary on one screen.
- Keep conditions, medications, allergies, vaccines, visits, results, documents, care team and insurance in one account.
- See everything in one searchable timeline.
- Get reminded about medication, refills, appointments and checkups.
- Open emergency information quickly, including offline.
- Close the known security gaps before real health data is stored.
- Speak the hospital standard, HL7 FHIR, from the first release, so records can come in and go out without rebuilding the app. The owner has said this is very important.

## 3. Non-goals for part 1

- Everything in parts 2 to 7, and the native phone app. The existing mobile code is left alone but must keep compiling and signing in.
- Drug interaction warnings. They need a licensed drug database; choose one before adding them.
- Vaccine schedules. Vaccines can be recorded, but are not recommended yet.
- Live insurance eligibility, claims or benefit lookups.
- Lab trend charts and health age.
- Video visits, booking, pharmacy ordering, and any AI-generated content.
- Users under 18. App text in languages other than English. Checkup recommendations and hospital connections outside the US (see 7.10 for what does work worldwide).

## 4. Anti-goals

The product has failed, even if everything works, if it:

- diagnoses, or tells someone they are healthy or do not need care;
- shows a recommendation without its source, or one no clinician has reviewed;
- exposes sensitive information in a notification, email, log, URL or emergency card;
- sends health data to insurers, advertisers or data brokers;
- puts in front of users a feature that looks finished but does nothing.

## 5. Approaches considered

| Approach                                                        | Trade-off                                                                                                                                                                                                |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phone app first, extending the existing backend                 | Best reminders and emergency access; needs store releases and a final name early                                                                                                                         |
| **Web first, extending the existing backend (chosen by owner)** | Reaches every device from one codebase, no store approval or final name needed. No Apple Health, weaker lock-screen access, and iPhone notifications only work once the site is added to the home screen |
| Web and phone together                                          | Available everywhere at once; close to double the screen work                                                                                                                                            |
| Records stored only on the device                               | Strongest privacy; discards most of the backend and makes import, doctor access and sharing much harder                                                                                                  |

One idea is kept from the last option: the emergency card is also stored on the device.

## 6. Starting point

| Exists and is reused                                                                                | Exists in the database only          | Missing or broken                                                                                           |
| --------------------------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Email-code sign-in, conditions, medications, check-ins, document upload, OCR, doctor PDF, audit log | Allergies, immunizations, encounters | Checkup schedule, reminders, care team, insurance, emergency card, timeline, saved results, profile editing |

Defects part 1 must fix:

- Sign-in codes and full email bodies are written to logs, including in production and when sending fails.
- Per-user database rules (row-level security) set the user ID in a different transaction from the query they are meant to protect.
- Web sign-in is lost when the tab closes, because tokens are in `sessionStorage`.
- Accepting an OCR result creates no records.
- A new database cannot be created: two migrations run in the wrong order.
- The activity log stores condition and medication names.
- The project's own lint, format, type and test checks fail on a clean checkout, apart from the GitHub billing block.
- The notifier logs messages and does not send them.
- Family sharing always denies access.

## 7. What the user sees

The layout is designed at 375px wide first, then expanded. On phones, navigation is a bottom bar; on wide screens, a sidebar.

```
 Good morning, Ada                  [ SOS ]
 ------------------------------------------
 DUE NEXT
  ! Eye exam            overdue 3 months
  • Cervical screening  due in March
 TODAY
  [ ] Levothyroxine 50 mcg       8:00 am
  Appointment: Dr. Osei          2:30 pm
 MY HEALTH
  2 conditions · 1 medication · 1 allergy
 ------------------------------------------
 Home   Timeline   [ + ]   Records   Me
```

- **Home:** due next (top 3, overdue first), today, summary counts, latest check-in. Empty sections offer the action that fills them.
- **Timeline:** newest first; visits, results, medication starts and stops, conditions, vaccines, documents, checkups and check-ins. Filter by type and date; search by text. Sensitive items show a generic label until tapped.
- **+ :** add a visit, appointment, medication, condition, allergy, vaccine, result, document or check-in.
- **Records:** health lists, documents, checkups, care team, insurance, doctor PDF.
- **Me:** profile, emergency card, notifications, active sessions, activity log, download my data, delete account.

### 7.1 Onboarding

Required: email code, first name, date of birth (18 or over), and acceptance of the privacy promise, terms and "not medical advice" notice (version and time are stored).

Then a skippable health setup: sex at birth, organs relevant to screening (prefilled from sex at birth, editable), smoking history, height and weight, personal history of cancer, a known high-risk gene result (such as BRCA or Lynch), family history of breast, ovarian or colorectal cancer in a parent, sibling or child, conditions, medications and allergies. Each question says why it is asked. Skipping never blocks the app; affected checkups show "Answer one question to see if this applies".

Existing accounts without a date of birth are asked for it at next sign-in. If the answer is under 18, the account can only download its data or be deleted.

### 7.2 Checkups

The schedule is a pure, deterministic function: profile answers + checkup history + rules + today's date → list of checkups. No AI is involved.

Each rule is versioned data containing: ID, plain name, who it applies to, interval, source organization, source link, source date, wording, clinician reviewer and review date. **In production, rules without a clinician review are not shown.** Development and staging show them labelled "not reviewed".

Starting list. The builder must check each entry against the current source, and the reviewing clinician decides the final values:

| Checkup                 | Starting rule (average risk)                                           | Source                            |
| ----------------------- | ---------------------------------------------------------------------- | --------------------------------- |
| Blood pressure          | 18+; every 3–5 years at 18–39, yearly from 40                          | USPSTF                            |
| Cervical screening      | Has a cervix, 21–65; interval depends on age and test type             | USPSTF                            |
| Mammogram               | Has breasts and female at birth, 40–74, every 2 years                  | USPSTF                            |
| Colorectal screening    | 45–75; interval depends on test type                                   | USPSTF                            |
| Lung screening          | 50–80, 20+ pack-years, smokes or quit within 15 years, yearly          | USPSTF                            |
| Prostate discussion     | Has a prostate, 55–69; "talk to your doctor", never "due"              | USPSTF                            |
| Diabetes screening      | 35–70 with BMI 25+, every 3 years                                      | USPSTF                            |
| Bone density            | Female at birth, 65+                                                   | USPSTF                            |
| Aortic aneurysm         | Male at birth, 65–75, ever smoked, once                                | USPSTF                            |
| HIV                     | 15–65, at least once                                                   | USPSTF                            |
| Hepatitis C             | 18–79, at least once                                                   | USPSTF                            |
| Chlamydia and gonorrhea | Sexually active women 24 and under, yearly; older if at increased risk | USPSTF / CDC                      |
| Syphilis and repeat HIV | If at increased risk                                                   | USPSTF / CDC                      |
| Eye exam                | Interval by age                                                        | American Academy of Ophthalmology |
| Dental checkup          | Interval set by dentist; default yearly prompt                         | American Dental Association       |

Statuses: `overdue`, `due` (within 60 days), `upcoming`, `up_to_date`, `discuss`, `needs_info`, `not_applicable`.

- With no history, an applicable checkup is `due` with "We don't have a date for your last one", never `overdue`.
- The user can record a past checkup, schedule it, set the interval their doctor gave them (this overrides the rule and is labelled as theirs), hide it with an optional reason, or create a custom checkup. Skin checks and others without a general recommendation are available only as custom ones.
- Three explicit profile answers change the relevant item to `discuss`: personal history of that cancer, a known high-risk gene result, or any parent, sibling or child with it. The app never infers this from free text **[call]**. The wording is: "Your history may mean a different schedule. Ask your doctor."
- "Increased risk" for sexual health is decided by a short set of questions written with the clinician, or the user can simply choose to include those checkups.
- Rules are released one by one as they are reviewed. If a checkup type is not yet available, the app lists it as "coming soon" and never implies the list is complete.
- An abnormal result is never interpreted. The user is asked what follow-up date their doctor gave.
- Every item has "Why am I seeing this?" with the matching answers and the source.
- **Sexual health is opt-in.** STI checkups appear only if the user turns on that section and answers its questions. One-time HIV and hepatitis C items are also in this section. All of it is sensitive (section 8).

### 7.3 Medications and reminders

- Existing medication records gain a schedule: chosen times on chosen days, every N hours, or "as needed" (no reminders).
- A dose can be marked taken or skipped, with undo. Unmarked doses become "not recorded", never "missed". No adherence score.
- Refill reminders: optional quantity on hand, warned 7 days before it runs out, or a fixed date.
- Times follow the user's current timezone and keep the same local clock time across daylight saving changes.
- Changing or stopping a medication affects future doses only.

### 7.4 Appointments and care team

- A care team member has a name, role or specialty, practice, phone, address, portal link and notes. One can be marked as primary care.
- An appointment is a planned visit linked to a care team member and optionally to a checkup. It has a time, place, questions to ask and preparation notes.
- After its time passes, Home asks "How did it go?" to add notes, mark it cancelled, or mark the linked checkup done. Nothing is marked done automatically.

### 7.5 Insurance

- Several plans are allowed: medical, dental, vision, pharmacy, other. One per type is primary.
- Each holds front and back card photos, insurer, plan name, policy holder and the user's relationship to them, member ID, group number, pharmacy numbers (BIN, PCN), phone numbers, dates, and optional user-entered benefits: deductible, out-of-pocket maximum and copays, plus attached plan documents.
- Card details are typed by the user; no automatic reading in part 1.
- The member ID is masked in lists, with tap to reveal. Cards can be shown full-screen.
- Benefits are labelled "Entered by you. Check with your insurer."

### 7.6 Emergency card

The user chooses each item. Suggested on by default: name, date of birth, blood type, severe allergies, active medications, emergency contacts. Conditions are chosen individually. Sensitive items are always off by default and require a confirmation.

Three ways to reach it:

1. **SOS** in the app, including offline.
2. **On this device without signing in**, if the user turns it on for that device. The app explains that anyone holding the unlocked device can open it.
3. **A QR code** to print or save as a wallpaper. It opens a read-only web page with no sign-in. It is off by default, uses a random token of at least 128 bits, can be replaced or switched off at any time, is rate limited, is never indexed, and notifies the owner when opened. If the network is unavailable, the printed card still shows name, allergies and contacts, if the user chose to print them.

The page shows when it was last updated and "Entered by the patient, not verified". SOS also offers a button to call the emergency number of the user's chosen country (911 in the US); it never calls automatically. The number can be changed on the spot for travel. If no country is set, the user picks one; the app never guesses. The app does not promise to alert or locate anyone.

**Apple Wallet and Google Wallet card (added after approval, owner's request).** A fourth way to reach the card, without opening our app.

- Off by default. The user chooses its items separately from the QR page and sees a preview first. Sensitive items follow the same rule as above.
- Before adding it, the app explains that a copy leaves our app, that Apple or Google handles it under their own terms, and that it may be readable by someone holding the phone, depending on phone settings.
- It shows "Entered by the patient, not verified" and the date it was last updated. It includes the QR code only if the QR page is on.
- When the emergency card changes, we update the wallet card. Switching it off marks it as no longer valid, but **we cannot guarantee removal from a phone**, and the app says so.
- It adds to the printed card and the phone's own Medical ID and does not replace them. The app suggests setting up Medical ID too, because emergency crews are more likely to know it.
- **Decided later, for privacy:** the wallet card carries nothing about health. It has the words "Emergency information", the QR code and link of the person's code, and their first name if they want it. So no items are chosen for it, it is never updated, and switching the code off empties it. This replaces the points above that say otherwise. See `docs/wallet-cards.md`.
- Needs an Apple developer account and a Google Wallet issuer account. Google's documentation says passes with health data need its permission and must use its [private pass type](https://developers.google.com/wallet/generic-private-pass). If one company refuses, the other still ships.

### 7.7 Results and documents

- Results can be typed in: name, value, unit, date, reference range from the report.
- After OCR, the user reviews each found value beside the document and can edit, accept or reject it. Only accepted values become results, linked to the document. Accepting twice does not create duplicates.
- The app shows the report's own range. It does not judge a value itself.

### 7.8 Two layers: health record and daily journal (added after approval)

The app holds far more than a doctor needs. Every record type belongs to exactly one layer:

| Layer             | Contains                                                                                                                                           | Who sees it                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Health record** | Conditions, medications, allergies, vaccines, visits, results, documents, checkups; later, pregnancy facts such as due date and confirmed readings | The user, and the doctor summary, except sensitive items unless chosen |
| **Daily journal** | Check-ins, moods, pains, symptoms, habits, water, dose marks; later, the flow calendar and daily pregnancy check-ins                               | The user only, unless they add it                                      |

- The journal never goes to a doctor by default. The user can add a **journal summary** for a chosen period, such as "Pain recorded on 6 of 14 days, highest 7 of 10", and can add single entries as "tell my doctor".
- A summary counts and quotes. It never interprets.
- Pain is recorded from 0 ("No pain") to 10 ("Worst pain imaginable"), with both ends labelled wherever it is asked. 0 is an answer, and is kept apart from "Not answered" (owner, 2026-12-26).
- "Download my data" includes both layers, clearly separated.

Part 3 builds the flow calendar and the daily pregnancy check-in (how you feel, pains, symptoms) on this journal. Answers matching a clinician-approved list of urgent warning signs show clear advice to contact a provider or emergency services straight away. That list and its wording need clinical and regulatory review.

### 7.9 Wellness reminders (added after approval)

- Ready-made reminders to walk, stand, stretch and drink water, plus custom ones. All are off until the user turns them on.
- Each has days, a start and end time, and either fixed times or an interval of at least 30 minutes, with quiet hours (default 9 pm to 8 am) and a pause for today.
- A tap records it in the journal. Water can count glasses against a goal the user sets; the app does not prescribe an amount.
- No streaks, scores or guilt wording. If a reminder is ignored for 7 days, the app asks once whether to keep it.
- They use the same reminder system as medication but are always lower priority. They are never sent by email.

### 7.10 Using the app outside the US (added after approval)

People anywhere can keep one record by adding their own documents, even where no hospital connection exists.

| Works worldwide                                                    | US only for now                      |
| ------------------------------------------------------------------ | ------------------------------------ |
| Uploading or photographing documents, then reviewing what was read | Direct hospital import (part 2)      |
| Typing in every record type; timeline, reminders, journal          | Checkup recommendations              |
| Emergency card, with the right local emergency number              | Insurance fields such as BIN and PCN |
| Doctor summary, export and deletion                                |                                      |

- **Country** is asked at onboarding and can be changed. It sets the emergency number, date format, usual units and which guidance applies.
- **Checkups:** outside the US, the app does not show US recommendations as "due". It says guidance for that country is not available yet and offers the user's own checkups and reminders. A country is added only with its own official source and clinician review.
- **Documents:** the original is always kept, even if it cannot be read. The app lists which document languages it can read and never presents a poor reading as a result. Values keep the units on the report; nothing is converted silently.
- **Adding a document:** upload or camera on the web. Sharing a file straight from another app comes with the phone app, since iPhone websites cannot receive shared files.
- **Insurance:** fields that do not apply are optional or hidden. National health numbers are treated as sensitive, like member IDs.
- **FHIR:** US Core rules apply to US records. Other records use base FHIR R4, and the export adds the International Patient Summary, made for sharing across borders.
- **Opening a country is a launch decision, not only code.** Each needs a privacy review first. The EU and UK treat health data as specially protected and usually require explicit consent, a formal risk assessment, and often a local representative. The app launches country by country from an allowed list, starting with the US.
- **Honest wording:** we say "keep records from anywhere by adding your documents". We do not say the app collects all of someone's records automatically.

## 8. Privacy and security

**Sensitive categories:** sexual health, reproductive, mental health, substance use. Users can mark any record sensitive. When adding a condition, medication, visit, result or document, a small built-in word list turns the sensitive setting **on** for likely matches (for example HIV, depression, sertraline), visibly, and the user can change it **[call]**. The list is a helper and will miss things, so the setting is always shown. Sensitive records are hidden behind a generic label in Home and Timeline, and excluded by default from the emergency card and doctor PDF.

**Notifications and email** never name a medication, condition, test or provider: "You have a reminder" or "You have a checkup to review". Users can opt in to medication names in notifications on a given device; sensitive ones are still generic.

Required work, completed before any other part 1 feature is released:

1. **Logs:** no sign-in codes, tokens, email bodies or health content in any environment except local development, where a code may be printed behind an explicit setting that production refuses to start with. A failed production email returns an error the user can retry.
2. **Database isolation:** the user ID and the query run in the same transaction; the API connects as a restricted, non-owner role; missing context fails closed. Sign-in, background workers and the public emergency page use separate, narrow paths. Every new user-owned table has a rule. Automated tests against real Postgres using the restricted role prove that user A cannot read or change user B's data in every table.
3. **Web sessions:** tokens move to secure, HTTP-only, same-site cookies with cross-site request protection. Sessions last 30 days from last use and can be revoked from **Me**. The mobile app keeps bearer tokens.
4. **Encryption:** encrypted in transit and at rest. Insurance member IDs and emergency tokens get additional application-level protection (tokens stored so that they can be looked up but not read from the database; the QR is re-created by issuing a new token).
5. **Offline data:** only the emergency card is stored on the device. Sign-out removes it, unless the user has kept option 2 on, in which case sign-out asks.
6. **Download and delete:** an export in the FHIR format (section 9) plus documents. Deletion starts a 30-day recovery period. During it, reminders and the emergency QR page stop at once, all sessions end, and signing in offers only "restore" or "download". Afterwards records, files, queued jobs and the user's audit entries are permanently removed. Backups expire within 35 days more. A minimal record that a deletion happened is kept without identity. Counsel confirms the periods **[call]**.
7. **Account protection [call]:** an optional second step at sign-in (passkey or authenticator app, with recovery codes), offered during onboarding; an email when a new device signs in; and a fresh check (code or second step) within 5 minutes before export, deletion, changing email, or turning on emergency access without sign-in. This replaces the mandatory multi-factor rule in `docs/08_TRUST_AND_SAFETY.md` for part 1.
8. **Vendors [call]:** any service that touches health data (database, queue, storage, email, monitoring) must be one that offers a HIPAA business associate agreement, even though a consumer app may not be legally covered by HIPAA. This avoids moving hosts when hospital import and doctor access arrive.

9. **Consent (added after approval):** a separate health-data privacy policy linked from the homepage; versioned, timestamped consent before health data is collected; a separate, specific consent before anything is shared outside the app; withdrawal as easy as giving it.
10. **No trackers (added after approval):** no advertising, analytics or session-recording code from other companies on any page. The browser is told to block connections to anything but our own services, and a test enforces it.
11. **Honest claims (added after approval):** the app explains that HIPAA generally does not cover data once a user brings it into an app, and that a court can order data to be handed over.

The existing audit log covers every new create, change, delete, export and emergency page view. Audit entries hold IDs, not health content.

**Launch gates, not code:** clinician sign-off on rules and wording; US privacy counsel review (including the FTC Health Breach Notification Rule and state health data laws such as Washington's My Health My Data Act); an external security test.

## 9. Data and components

Build on the existing NestJS API, Postgres, worker and Next.js structure.

New or changed data:

- `HealthProfile`: screening answers, one per profile. Unanswered is stored separately from "no".
- `CheckupPreference`: override interval, hidden, custom definition.
- `CheckupRecord`: a completed checkup, test type, date, optional linked visit and document.
- `MedicationSchedule`, `DoseEvent`.
- `CareTeamMember`; `Encounter` gains planned, completed and cancelled states and a care team link.
- `InsurancePlan`.
- `EmergencyCard`, `EmergencyContact`, `EmergencyLink`.
- `LabResult`.
- `NotificationPreference`, `PushSubscription`, `Reminder`.
- `sensitivity`, standard code, source and external record ID on every clinical record type that lacks them.

All belong to a user and profile, as existing records do, so children's records can use them later.

New shared package `packages/checkups`: rules and the schedule function, with no database or network access, like the existing consent engine.

### Health data standard: HL7 FHIR

The owner pointed to [HL7 FHIR](https://hl7.org/fhir/), the standard hospitals use to exchange health records. Part 1 keeps its own Postgres tables and does not run a FHIR server **[call]**: the app needs things FHIR does not aim to cover simply, such as reminders and screening answers. Instead, FHIR shapes the records from step 1: no clinical record type is finished until it converts to valid FHIR and back with everything the user entered intact.

- **Version [call]:** FHIR R4 with the US Core profiles. R5 is the newest FHIR release, but US Core (9.0.0 is current) is still based on R4, and US certification rules for [patient-access connections](https://healthit.gov/test-method/standardized-api-patient-and-population-services) reference US Core 6.1.0. Hospitals will be on different US Core versions, so import must accept more than one. The mapping lives in one shared package so a later version can be added beside it.
- **Every clinical record stores:** an optional standard code and its code system (SNOMED CT or ICD-10 for conditions, RxNorm for medications, LOINC for results, CVX for vaccines), where it came from, the source system's record ID, and when it was last updated there. In part 1 users type plain names and codes stay empty unless known. No licensed code set is needed.
- **Imported and user-entered data stay distinguishable**, and an import in part 2 never silently overwrites what the user typed.
- **Imported records keep their original FHIR copy** beside our version, because hospitals send more detail than the app displays. Nothing is discarded.
- **Export** is a FHIR R4 bundle, checked in automated tests with a FHIR validator. It follows the [International Patient Summary](https://hl7.org/fhir/uv/ips/) where the data allows, a FHIR format made for giving one person's key health information to any clinician.
- **Sharing by QR:** the part 1 emergency QR opens a normal web page, because an emergency responder may have nothing but a phone camera. Part 6 (doctor access) adds [SMART Health Links](https://hl7.org/fhir/uv/smart-health-cards-and-links/), the FHIR standard for sharing records by QR or link with clinical systems **[call]**.

**Gaps found by checking the current records against FHIR R4 and US Core, all fixed in part 1:**

| Record             | What must be added                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------- |
| Condition          | Whether it was confirmed by a clinician or reported by the user; date recorded               |
| Allergy            | Active or resolved status; confirmed or user-reported                                        |
| Vaccine            | Status (given or not given); an explicit "date unknown"                                      |
| Medication         | Marked as user-reported; our `paused` maps to FHIR `on-hold`                                 |
| Visit              | Status and setting (clinic, emergency, hospital, virtual)                                    |
| Result             | Status (preliminary, final, corrected); standard units (UCUM) beside the text the user typed |
| Insurance          | Policy holder and the user's relationship to them (self, spouse, child, other)               |
| Family history     | Stored per relative, with relationship and condition, not as one yes/no answer               |
| Smoking            | Status with the date it was answered                                                         |
| Pregnancy (part 3) | FHIR already defines pregnancy status and intent records; part 3 uses them                   |

Every FHIR status field with a fixed list of allowed values has a tested mapping. An unknown value is kept as unknown and never guessed.

**Record import (part 2) direction.** Not a part 1 dependency. The owner supplied the candidates; their claims below are not yet verified.

**Epic is one way in, never the only one** (owner, 2026-12-26). A record can come from any hospital system, an aggregator, a health plan, Apple Health or Google's Health Connect, or a document that the person uploads, which works in any country. All of them end in the same record, with its source shown, the same check of whose record it is, and the same confirmation by the person. Nothing outside the Epic connector may depend on Epic: not the tables, the screens or the wording. "Epic first" is only the building order, and the part 2 design must include at least one route besides it.

| Route                             | Candidates                                  | Fit                                                                                                                                                                                                                               |
| --------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aggregator with patient consent   | Fasten Connect, Flexpa                      | Second [call]. One connection covers many hospitals. Flexpa also lists health plans, which could later fill in insurance and claims                                                                                               |
| Network lookup by patient details | Particle Health, GetPatientRecords          | Second choice. Confirm that a consumer app may use them; GetPatientRecords returns CDA, CCD and PDF, not FHIR                                                                                                                     |
| Direct to each records vendor     | Epic, Oracle Health, athenahealth, Veradigm | **Start here, Epic first [call]** (changed 2026-12-26 after the owner's research): no connection fee for Epic, one connector on the open SMART standard. See the [research](../research/2026-12-26-health-information-sharing.md) |

Import sits behind one internal interface so the provider can change without touching the rest of the app. The part 2 design compares price, coverage, agreements, data use, retention and deletion, using a developer sandbox. Fasten's separate open-source app is GPL-3.0, cannot connect to hospitals itself, and must not be copied into this product without a licence review.

| Our record                     | FHIR resource                                                  |
| ------------------------------ | -------------------------------------------------------------- |
| User and profile               | Patient                                                        |
| Condition                      | Condition                                                      |
| Medication                     | MedicationStatement (hospitals usually send MedicationRequest) |
| Allergy                        | AllergyIntolerance                                             |
| Vaccine                        | Immunization                                                   |
| Visit                          | Encounter                                                      |
| Planned visit                  | Appointment                                                    |
| Result                         | Observation, grouped by DiagnosticReport                       |
| Document                       | DocumentReference                                              |
| Family history                 | FamilyMemberHistory                                            |
| Smoking, height, weight        | Observation                                                    |
| Where a record came from       | Provenance                                                     |
| Completed checkup              | Procedure or Observation, depending on type                    |
| Care team member               | Practitioner, Organization and CareTeam                        |
| Insurance plan                 | Coverage                                                       |
| Emergency contact              | Patient contact                                                |
| Check-in and screening answers | QuestionnaireResponse                                          |

**Timeline [call]:** built by querying the source tables with a cursor, not by a separate copy of the data. Revisit if it becomes slow.

**Reminders:** the database is the source of truth. A repeating worker finds due reminders and sends them through the queue. Each has a unique key so retries and restarts do not send twice. A medication reminder more than 60 minutes late is not sent.

**Channels:** web push and email. Medication reminders use push, with email as an opt-in; appointments and checkups use either. On iPhone the app explains that it must be added to the home screen first. The app states that reminders can fail and should not be the only safeguard for critical medication.

**Checkup reminder frequency [call]:** one when due, one 30 days later, then none until something changes. Appointments: one day and two hours before, adjustable.

**Working name:** the public name is read from one place in the shared copy package. Internal package names stay `@familia/*`.

**Family** (changed by the owner on 2026-12-26): shown by default, as its own part of the app. One setting can still turn it off; the app then says "Sharing is not available yet" on invite links.

## 10. Errors and edge cases

- Offline: the emergency card works; everything else says it needs a connection and does not lose text already typed in an open form.
- Dates may be partial (year, or month and year). A checkup calculated from a partial date uses the earliest possible date and says it is approximate.
- If OCR is down, the document is still saved and viewable.
- If the schedule cannot be calculated, Home says so. It never shows an empty "all caught up" state in its place.
- "You're up to date" always reads "Based on what you've added".
- Changing date of birth or screening answers recalculates the schedule immediately and keeps history.

## 11. Quality

- **Checkup rules:** tests for every age boundary, interval, override, missing answer and high-risk exception.
- **FHIR:** each record type converts to FHIR and back without losing data; the export passes validation.
- **API:** integration tests against real Postgres for every endpoint, covering access by another user.
- **Reminders:** timezone, daylight saving, retry and duplicate tests.
- **Browser tests:** onboarding, add medication and mark a dose, record a checkup, open the emergency card offline, disable a QR link, delete an account.
- **Accessibility:** WCAG 2.2 AA; usable at 375px and at 200% text size.
- **Speed:** Home usable within 2.5 seconds on a mid-range phone on 4G.

## 12. Delivery order

1. Security, sessions, account protection, FHIR mapping and test foundation; family visible, without sharing
2. New layout, onboarding, health profile, allergies, vaccines
3. Checkups
4. Care team, appointments, medication schedules, wellness reminders
5. Emergency card, wallet cards and insurance
6. Results review, timeline, final Home, export and deletion

Each step is releasable to testers with synthetic data. No real health data before step 1 is complete and the launch gates in section 8 are met.

## 13. Done when

- A new adult can complete onboarding on a phone browser and see a sourced checkup list in under five minutes.
- Every item in section 7 works on phone and desktop browsers.
- The defects in section 6 are fixed. Family is visible and promises no sharing until sharing works.
- All tests in section 11 pass in CI.

## 14. Open for the owner

1. **Clinical reviewer.** Is there a doctor or nurse practitioner who can approve the checkup rules? Building can start without one, but checkups cannot launch. The minimum launch set is blood pressure, cervical, mammogram, colorectal, diabetes, eye and dental.
2. **Live data.** Does anyone other than the owner have a real account today? This design assumes no. If yes, step 1 also needs log cleanup, forced sign-out and a careful data migration.

## 15. Left to the builder

Library choices, API paths, exact table columns, visual styling within the existing design tokens, icon set, queue details, and exact form wording that follows `docs/04_VOICE_AND_TONE.md`.

Where this document conflicts with the older `docs/` pack, this document wins for part 1.
