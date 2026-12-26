# Family: requirements

Status: owner's requests of 2026-12-26 plus proposals. Not designed or approved yet. Items marked **[call]** are proposals to confirm in the design. The owner moved family forward: it was part 7, and now starts with onboarding in step 2 of part 1.

## What the owner asked for

1. A family tree that shows how people are related.
2. Each user chooses what to disclose about their health or life, to the whole family or to each member individually.
3. Name and age are not part of that choice. **[call]** Read as: people who are connected always see each other's name and age; everything else is a choice.
4. **Family is a feature in its own right and is not hidden** (later the same day). This replaces the decision to hide it until part 7.
5. Onboarding lets a user create a family or join one, with a link or by scanning a code. **[call]** The code is a QR code that holds the same link. Joining and creating can both be skipped, and done later.
6. **Joining a family connects the person to everyone in it** (owner). All members see each other's name and age, and nothing else until someone chooses to share it.
7. **Teen accounts**, connected to a parent or guardian (owner). A teen's journal, mood, cycle and sensitive records are private from the guardian by default (owner).

## Creating and joining a family (proposal, not approved)

- **[call]** Creating a family needs only a name for it. The creator gets a link and a QR code with the same content. The link has a random token, ends after 7 days, and can be replaced or switched off at any time.
- **[call]** The creator approves each person who asks to join, because a photo of the code can reach anyone. The creator can let another member approve too.
- **[call]** Before joining, a person sees the family's name, who invited them and how many members it has. Names of the members appear only after the approval.
- **[call]** Before confirming, the app says that every member will see their name and age, now and for people who join later.
- **[call]** A person can be in several families, such as their own and their partner's. The families do not see each other, and nobody sees that someone is in another one.
- **[call]** Anyone can leave at any time. The others see that the person is no longer a member, without a reason. The creator can remove someone, and must hand over the family before leaving it.
- **[call]** If a member has blocked someone, the app must not put them in one family without a warning to the person who blocked. How to do that without revealing the block is open.
- How a person is related to the others is asked after joining, is optional, and can be "not sure".

## Teen accounts (proposal, not approved)

This changes the approved design, which allows only people of 18 and over. Adult onboarding keeps that limit until teen accounts are built and a privacy lawyer has reviewed them.

- **[call]** For ages 13 to 17. A child under 13 gets a profile that a parent manages, without a sign-in of their own, because US rules for children's online data (COPPA) are stricter there. Other countries set other ages, so the age is a setting per country.
- **[call]** A teen account must be connected to at least one adult guardian, who confirms it from their own account. There can be two or more guardians with equal rights. The app records who confirmed and when. How a guardian proves to be one is open for the lawyer.
- **[call]** The guardian sees a clear list of everyday care: conditions, medications, allergies, vaccines, visits, appointments and the emergency card, and gets the reminders that the teen lets through.
- Private by default (owner's decision), and shown to the teen as private: the journal, mood, cycle, and everything sensitive, such as sexual and mental health. The guardian is told in general terms that a teen has a private area, never that something is in it. Many US states let teens consent to some of this care themselves and limit what a parent may see. The rules differ by state and must be reviewed.
- The teen always sees what each guardian can see, and who opened it. A guardian cannot sign in as the teen, read private items, or change these limits unseen.
- **[call]** A teen's warning signs in the app show help for the teen, such as crisis lines. Whether a guardian is ever told is a clinical and legal question and is not decided by the app until it is answered.
- At 18, or the age of adulthood in the country, guardian access ends by itself after a notice to both. The record belongs to the new adult, who can choose to share again.
- Separated parents, foster care, a guardian who loses that right, and a teen who is not safe at home need rules before release.
- No advertising and no sale of data, as for everyone.

## Sharing rules

- Nothing but name and age is shared until the user chooses it.
- Two levels: a setting for all family, and a setting per person. The per-person setting always wins, whether it shares more or less.
- Choices are by category: conditions, medications, allergies, vaccines, visits, results, checkups, cycle and pregnancy, journal and mood, appointments, emergency information, life events. Single records can be hidden inside a shared category.
- **[call]** Sensitive items (sexual health, mental health, pregnancy, substance use, genetics, anything the user marks) are never included in "all family". They are shared only with a named person, after a confirmation.
- "See what Mom sees" previews the exact view before and after a change.
- Changes and removals work at once. The app says plainly that it cannot take back what someone already read or saved.
- **[call]** The app does not hint at hidden items. A viewer sees what is shared, not a list of what is not.
- New family members start with name and age only. They do not inherit the "all family" setting until the user confirms.
- Sharing choices are private: nobody sees what another member was given.
- The database enforces the choices, not only the screens.

## Family tree

- Shows the user, parents, grandparents, siblings, children, partners and wider family, with labels from the viewer's side ("your aunt").
- Supports step, half, adoptive, foster, donor, guardian, former partner and chosen family. Biological links are marked separately, because they matter for inherited health risk. That mark is private by default: it can reveal an adoption or a donor.
- A living person appears with an account only after accepting. Both sides confirm the relationship.
- A relative without an account can be added as a private note visible only to the person who added it.
- People who have died can be marked respectfully and send no reminders.
- Members of the same family see each other in the tree. **[call]** Relatives outside that family are shown only to the person who is connected to them.
- Either side can disconnect at any time, without a notice that names a reason.
- A list view does the same job for screen readers and small phones.

## Health use of the tree

- Family history recorded in part 1 ("mother, breast cancer, age 45") can attach to a place in the tree.
- A relative's shared condition becomes a suggestion for the user's own family history, never an automatic entry.
- It may inform checkup reminders only through clinician-reviewed rules, and without naming the relative in a notification.

## Open for part 7

- Children's records and guardians: see teen accounts above. Rules differ by state and country.
- Protection for people pressured by family to share. **[call]** A quiet way to stop sharing, and a safety review before release.
- Showing age for someone who does not want it known. The owner's rule is that connected people always see it. Exact birth date is never shown.

## What exists already

The database has two-way relationships, a biological-link mark, relatives without accounts, deceased status, and sharing grants per person with presets and expiry. There is no tree screen, no "all family" setting and no per-category choice screen. There is also no family as a group: people are only connected in pairs, through an email invite. Step 1 keeps this code, repairs its access rules and shows it. Until sharing choices work, an invite only connects two people and offers no sharing.
