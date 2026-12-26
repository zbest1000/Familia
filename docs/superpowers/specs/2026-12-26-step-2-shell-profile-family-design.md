# Step 2: Layout, sign-up, families and health profile

Status: **waiting for the owner's approval.** Builds on the approved [part 1 design](2026-12-26-personal-health-core-design.md) (sections 7, 7.1, 7.10, 8) and the [family requirements](2026-12-26-family-sharing-requirements.md). Where this document is more specific, it wins for step 2. Items marked **[call]** were decided by the designer, not the owner.

## 1. Intent

After step 2, a new adult can join on a phone browser, create or join a family, answer the health questions, and keep a correct list of conditions, medications, allergies, vaccines and visits. This is the first step where the app feels like one place, and the first where family is a real part of it.

## 2. Goals, non-goals, anti-goals

**Goals**

- One guided sign-up: account, family, then health questions, each skippable. Under five minutes at 375px for someone with a few answers.
- Families that people create and join with a link or QR code, by the owner's approved rules.
- Every record can be added, corrected and removed on the website.
- Sensitive records are marked and kept off Home and out of the doctor PDF by default.

**Non-goals:** checkup recommendations (step 3), appointments, reminders and care team (step 4), emergency card (step 5), timeline, export and account deletion (step 6). The family tree, sharing health records and teen accounts (own design). New screens in the phone app. Changing the email address. Dark mode **[call]**.

**Anti-goals:** the step has failed if it

- shows anyone's name or age to a person they did not agree to share it with;
- lets a family link reach a log, another website or a search engine;
- records an answer the person did not give, or turns a skipped question into "no";
- suggests that family members can see health records, which they cannot yet;
- loses typed answers when someone goes back a screen.

## 3. Approaches

| Approach                                  | Trade-off                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Short start, health questions on Home     | Fastest useful start; fewer complete profiles. The designer's suggestion                       |
| **One guided flow (chosen by the owner)** | A full profile on day one and a better checkup list in step 3; longer, so leaving must be easy |
| Straight to Home                          | Fastest; family is easy to miss                                                                |

The cost of the chosen approach is people giving up partway. So every answer is saved at once, "Finish later" is on every screen after the account exists, and Home offers to continue where the person stopped.

## 4. Layout

```
 Phone                                Desktop
 ------------------------------       -----------------------------------
 Good morning, Ada                    Home      | Good morning, Ada
 FINISH SETTING UP   4 of 7  >        Records   | Finish setting up  4 of 7
 HOW ARE YOU TODAY?  [Check in]       Family  1 | ...
 MY HEALTH                            Me        |
  2 conditions · 1 medication         ----------|
  No known allergies                  [+ Add]   |
 FAMILY
  Someone asked to join  [Review]
 ------------------------------
 Home  Records  [+]  Family  Me
```

- **Five places on phones:** Home, Records, +, Family, Me. A sidebar with the same names on wide screens.
- **Timeline [call]:** the approved sketch had Timeline in the bar. It is built in step 6, and an empty tab would be a feature that does nothing. Family takes the place. In step 6 the timeline becomes a view inside Records.
- **+** opens a list: check-in, condition, medication, allergy, vaccine, visit, document.
- **Records:** the five health lists, documents, and the doctor PDF. **Family:** families, requests, alerts and their inbox. **Me:** profile, country and units, health questions, privacy choices, sign-in security, devices, activity log, sign out.
- Home lists counts and links to the full lists, so nothing is cut off at five without saying so. Sections for later steps are not shown.
- Old addresses keep working.

## 5. Sign-up

Two stages with visible progress: **Your account** (steps 1 to 4) and **Your health** (1 of 7 to 7 of 7), then a last screen.

### 5.1 Your account

1. **Email**, then the 8-digit code.
2. **About you:** first name, last name (optional), date of birth, country.
3. **Your privacy:** what we promise, the terms, "not medical advice", and a separate agreement to keep health data, with links to the full texts. Two separate boxes, neither ticked in advance.
4. **Your family:** Create a family, Join a family, Not now.

- The account is created when step 3 is accepted, not before **[call]**. Until then only the confirmed email exists, and it expires after 30 minutes. Leaving earlier leaves nothing behind.
- **Under 18:** the app says that it is for adults for now, and saves nothing. The date cannot be changed within the same sign-up. The question is neutral: it does not hint at the age needed.
- **Country:** the full list. Only countries on the allowed list can sign up, starting with the US. For others the app says it is not open there yet, and saves nothing. It is prefilled from nothing; the person chooses.
- **Country later:** can be changed in Me to any country, because people move and travel **[call]**. It sets date format and usual units, and replaces the fixed `us` region in the FHIR mapping. Units can be changed separately. Stored values are never converted. The allowed list is checked once, when the account is completed: someone who moves later keeps their records.
- **Consent** is stored per kind with its version and time. Each new version is marked as needing agreement again or not. If it does, the API says so at once and the website shows that step on the next request, without signing the person out; the phone app sends them to the website. Other changes only show a notice. Texts are marked as drafts until a privacy lawyer has approved them. The app refuses to start with a draft outside development, except with one explicit "testers only, made-up data" setting, which shows a permanent banner and is never set in the production configuration.
- **Withdrawing** health data consent, in Me, takes one step and a confirmation. Health screens close, nothing new can be saved, and the person leaves their families. They can agree again, or ask for deletion through the support address. Deletion inside the app arrives in step 6 and must exist before real users.
- The API enforces all of this, not only the pages: without a birth date, country and current consent, it refuses health and family requests with one clear reason.
- **Accounts that exist already** go through steps 2 and 3 at next sign-in, filled with what is known. If the answer is under 18 or a closed country, the account becomes **restricted**: no health or family pages, only sign-in security, sign out and support. Nothing is deleted, and the birth date is not kept, only that the account is restricted. Download and deletion join in step 6, as the part 1 design requires.
- **Support address:** one required setting, shown in Me and wherever this design says "support". The link carries no health information. The app refuses to start without it outside development. The owner supplies the address.

### 5.2 Your health

Seven short screens. Each says why it is asked, and has **Skip** and **Finish later**.

| #   | Screen           | Asks                                                                                                                                     |
| --- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Basics           | Sex at birth; organs that matter for screening (filled in from sex at birth, editable); height; weight                                   |
| 2   | Allergies        | Add any, or "No known allergies"                                                                                                         |
| 3   | Medications      | Add any, or "I take none"                                                                                                                |
| 4   | Conditions       | Add any, or "None that I know of"                                                                                                        |
| 5   | Smoking          | Never, used to, now. If ever: about how many a day, for how many years, and when they stopped                                            |
| 6   | Cancer and genes | Whether they have had cancer, and which; a known high-risk gene result such as BRCA or Lynch                                             |
| 7   | Family history   | Breast, ovarian or colorectal cancer in a parent, sibling or child: which relative, which cancer, age if known. Or "None that I know of" |

- **Not answered, "I don't know", "I'd rather not say" and "no" are four different answers** and are stored apart. Skipping stores no answer.
- "No known allergies" is a dated statement by the person. The doctor PDF shows it as that. Adding an allergy ends it. The same goes for "I take none" and "None that I know of".
- Organs are prefilled only on screen. They are stored when the person continues.
- Family history here is the person's own note about relatives. It is not linked to accounts or to the Family pages, and no family member can see it.
- Gene results and cancer history are marked sensitive.
- These answers stay in the health profile. The app never creates a condition from them; it offers "Add this to your conditions too". The doctor PDF includes smoking and family history, and offers cancer and gene answers one by one, like other sensitive items.
- Everything can be answered or changed later in Me.

### 5.3 Last screen and leaving early

The last screen offers the second sign-in step, then opens Home. "Finish later" goes to Home, which shows "Finish setting up" with the number of screens answered, on any device. Which screens were seen is stored apart from the answers, so continuing opens the first screen not seen yet, then the skipped ones. The person can dismiss it; Me still has the questions. Going back keeps what was typed.

## 6. Families

### 6.1 Creating and joining

The approved rules, made exact:

1. **Create:** a name of 1 to 40 characters. The person gets a link and a QR code of the same link, and can copy, share or show it full-screen.
2. **Open:** the link or scanned code shows the family's name, the creator's first name and the number of members. It works before signing in.
3. **Ask to join:** the app says that every member will see their name and age, now and for people who join later, and that the creator sees both before deciding. This is its own agreement, stored with its version.
4. **Approve:** the creator sees the person's name and age and chooses Approve or Decline.
5. **Say how you are related:** optional, per person, including "Not sure".

Someone without an account sees step 2, signs up, and returns to the family at the Family step of sign-up. The other choices there remain. Someone who declines or leaves the page has shared nothing.

- **Link:** works for 7 days, for any number of people. The creator can switch it off or replace it at once; the old one then stops. The creator can show it again while it works, so the server keeps it encrypted, plus a one-way fingerprint for look-up.
- **Keeping it out of logs:** the secret is in the part of the address after `#`, which browsers do not send to servers. The page sends it in the request body and clears it from the address bar **[call]**. During sign-up it is kept in that browser tab only (session storage), because phones reload a page when someone switches to their mail. It is removed when used, declined, skipped or signed out. If it is lost, the Family step asks for the link again.
- An unknown, old, replaced or switched-off link gives the same message. Attempts are rate limited.
- **Scanning:** most people scan with their phone's own camera, which opens the link. "Join a family" can also scan on the website, with the camera asked for only after a tap, and the picture never leaves the device. A pasted link works too. Only our own family links are accepted.
- **Requests** wait 30 days. The person can cancel. Declined: they see "not accepted", nobody else is told, and they cannot ask again with that link. A link that ends does not end requests already made.
- The creator gets a badge in the app and an email that names nobody: "You have something to review". The same email tells a person that they were approved.
- **Limits [call]:** 30 members a family, 10 families a person, 20 open requests a family.

### 6.2 Being in a family

- Members see each other's name and age in years. Never the birth date, email, country, health records or other families.
- "How are you related?" is stored per pair. Only the two people see it. When one says "my mother", the other is asked to confirm or choose for themselves; the app never fills in the other side. The optional blood relation keeps its rule from step 1: only the person who said it sees it.
- **Leaving:** any time, at once. For 30 days the others see "Ada is no longer in this family" **[call]**, without a reason. The same words are used if the creator removed them. Leaving also ends the open requests that person has made to that family.
- **Removing:** the creator can remove a member. The link is replaced, so that they cannot return with it.
- **Creator leaving [owner to confirm]:** they first choose a member, who must accept, or they close the family. The last member who leaves closes it. If a creator's account is deleted or withdrawn from families, the member who has been there longest takes over and is told.
- **Changing birth date or name** in Me changes what families see.
- **When two people no longer share any family**, what they said about each other is deleted and any sharing grants between them end, in the same step. The fact that they were once in a family together is kept only so that blocking still works, and nobody can see it after 30 days.

### 6.3 Blocking a person [owner to confirm]

Joining connects someone with everyone, so a person must be able to keep out someone who has hurt them. The app has no blocking today.

- Anyone can block a person they are or were connected with. The other person is not told.
- **Two people with a block between them do not see each other in a family**, in either direction: not the name, the age, or a "no longer in this family" line.
- The person who blocked is told privately if the other one joins the same family. They are also warned before they ask to join a family that the other one is in.
- **Exception: the creator and a member always see each other's name**, because the creator decides who is in the family. The age is still hidden. If the creator blocked the person who asks, the request says so.
- The preview of a link is the same for everyone and shows the true number of people. Inside a family no total is shown, so that a hidden person does not stand out.
- Limits that the app states before blocking: other members may still mention either of them, and someone who compares the number in the link with the names may notice that a person is missing.

### 6.4 What replaces today's family pages

- **Families replace one-to-one invites [call].** A connection means being in at least one family together. There is one way to connect, not two.
- Existing two-way connections become a proposed family of two, named "Family", created by whoever sent the invite. Nobody agreed to show their age, so it starts only when both have completed their account and agreed; either can decline. One-sided old entries stay as private notes. Open one-to-one invites end, and their links say so. Existing sharing grants stay in the database and keep giving no access.
- **Alerts** go to chosen people from the person's families. Nobody is chosen in advance. Sharing a family without a block is enough to send one. Wording that names a relationship is used only when both people said the same; otherwise it is "a family member". Muting becomes a setting per person that needs no relationship.
- The setting that turns family features off still works: the Family tab, the sign-up step and the API paths all disappear.

## 7. Records

- **Lists** for conditions, medications, allergies, vaccines and visits, with current and past separated. Each opens a page with everything known, its source and marks.
- **Add and edit** use the same form. Name is the only required field, plus the type for allergies. Everything else starts empty or at "Not answered". Status is asked, not assumed: "Do you have this now?" with "Not sure".
- **Dates** can be a year, a month or a day, or unknown.
- **Remove** asks first, says that it cannot be undone, and deletes the record. Today, removing a condition only marks it as resolved, so it would come back under "past". Records removed that way and not edited since are deleted once, when this ships. The activity log keeps that something was removed, never what.
- Records confirmed by a clinician or read from a document show their source. The first edit of one keeps its original values and marks the record as "changed by you". No history screen. Nothing creates such records before step 6, so tests use prepared ones.
- Text typed in any form, the check-in and the doctor PDF survives moving inside the app. It is kept in memory only, never in browser storage, and closing the tab warns first.

### Sensitive records

- Every form has a "Sensitive" switch with one line on what it does. A built-in word list turns it on, visibly, for likely matches in sexual, reproductive and mental health, substance use and genetics. The person can turn it off. The list never blocks saving.
- **On Home**, a sensitive record is only counted. **In Records**, the list shows "Sensitive condition" until tapped **[call]**.
- **The doctor PDF leaves out sensitive records by default** and offers them one by one. If the person leaves any out, the app tells them, and the PDF says that it may not be complete, without a hint at what is missing. Today's PDF does not check this.
- The PDF gains allergies, vaccines and visits.
- Existing records are checked once against the word list, and the person is told that some were marked.

## 8. Data

| Data                              | Holds                                                                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `User`                            | Country added. Birth date and country required for use, not by the table                                                         |
| `HealthProfile`                   | One per profile: the answers of 5.2, each with its state and date; dated "none" statements; screens seen, apart from the answers |
| `FamilyHistoryEntry`              | Relative, condition, age if known                                                                                                |
| `ConsentRecord`                   | Kind, version, accepted and withdrawn times                                                                                      |
| `Family`, `FamilyMember`          | Name, creator; who, since when, until when                                                                                       |
| `FamilyLink`, `FamilyJoinRequest` | Encrypted link, fingerprint, expiry, switched off; who asked, state, times                                                       |
| `FamilyRelationship` (kept)       | What one person says about another, and the private blood relation. No longer the connection itself                              |
| `PersonBlock`                     | Who blocked whom                                                                                                                 |

- Every new table has database rules and the isolation tests of step 1. Seeing another person's name and age goes through one narrow database function that applies membership and blocks. The API cannot read another person's user row.
- Functions that change membership or blocks use the same locking as today's relationship functions.
- FHIR: allergies, vaccines and visits are mapped already. New are family history (FamilyMemberHistory), smoking, height and weight (Observation), "no known allergies" (AllergyIntolerance), and the other screening answers (QuestionnaireResponse). No type is finished until it converts both ways without loss. Families are not exported.
- Health answers, family names and links never appear in logs or in the activity log.

## 9. Errors and edge cases

- Two requests, two approvals or an approval and a cancel at the same moment give one result.
- The creator approves someone who has just withdrawn, or whose account is no longer complete: nothing is shared, and the creator sees that the request ended.
- The person already belongs to the family, or opens their own link: the app says so and opens the family.
- The camera is refused or missing: the paste field is already on the page.
- The email cannot be sent: the request still stands and shows in the app.
- A birth date change that would make someone under 18 is refused, with a way to reach support.
- Birth dates on 29 February and time zones: age changes at the start of the day where the person who is viewed lives.
- Offline: a form keeps its text and says that it needs a connection.

## 10. The phone app

It must keep compiling, signing in and showing records. Its sign-up and family screens send people to the website **[call]**, because the phone app comes after part 1 and a second sign-up would be written twice. An account that is not finished shows "Finish setting up on the website".

## 11. Order of work

Each part is reviewed, combined and usable before the next.

| Part                                 | Contains                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **2a. Layout and account**           | Section 4; sign-up steps 1 to 3; country and units; consent; Me; existing accounts; phone app changes |
| **2b. Families**                     | Section 6; the family step of sign-up                                                                 |
| **2c. Records and health questions** | Section 7; sign-up stage "Your health"; health profile; doctor PDF; FHIR additions                    |

## 12. Tests

- Browser, at 375px and desktop, by keyboard and at 200% text size: the whole sign-up; skipping everything; leaving and continuing on another device; arriving by link without an account; creating, asking, approving, leaving; scanning a code from a test camera; editing and removing each record type.
- API against real Postgres: no name or age is readable before approval, after leaving, across families or through a block; every state of a link and a request; two actions at the same moment.
- Unfinished and restricted accounts, and missing or withdrawn consent: refused on every health and family route, checked by listing the routes. Under 18 and a closed country are refused at sign-up. Moving to a closed country later changes nothing.
- No family link secret in logs, addresses sent to a server, or the activity log.
- The word list: matches, near misses, and that turning it off is kept.
- WCAG 2.2 AA on every new page.

## 13. Done when

- A new adult finishes the guided flow in under five minutes at 375px, and in under two when skipping the health questions.
- Two test accounts can create and join a family by link and by QR code, and see only name and age.
- Every record type can be added, corrected and removed, and round-trips through FHIR.
- All tests pass, and step 1's isolation tests cover every new table.

## 14. Open for the owner

1. **Blocking** (6.3): hide the two people from each other, as described?
2. **Creator leaving** (6.2): hand over to someone who accepts, or close the family?
3. **Support address** (5.1): which email address should people write to? Needed before testers use step 2.
4. Before real users: legal texts, account deletion (step 6), and whether anyone else has a real account today.

## 15. Left to the builder

Exact wording within `docs/04_VOICE_AND_TONE.md`, table columns, API paths, the scanning library (it must run entirely in the page), icons, and visual styling within the existing tokens.
