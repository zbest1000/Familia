# Questions for a doctor about Familia

Familia is an app where people keep their own health information. They answer questions about their health, add their conditions, medicines, allergies, vaccines and visits, and can print a summary (a PDF) for a doctor.

The people who build it made the choices below. None has been checked by a health professional. For each one, please write **Yes**, **No** or **Change to ...**. You need no technical knowledge. The small grey lines ("Place") are only for the builders.

This list is a follow-up. The app does not wait for the answers, and new questions are added as they come up.

Questions marked **(first)** matter most, because a wrong choice could mislead a doctor.

## A. What the summary for a doctor says

**A1 (first).** If a person ticks "None that I know of" for allergies, the summary says "No known allergies, said by the patient on [date]". For medicines and conditions it says the same in its own words. Is that wording safe?
Place: `packages/copy/src/en.ts:1334-1338`

**A2 (first).** If the person never answered, it says "not recorded" and "This doesn't mean that there are none. Please ask the patient." "Doesn't know" and "prefers not to say" are shown as separate answers. Is that clear enough at a glance?
Place: `packages/copy/src/en.ts:1330`

**A3 (first).** The app asks: "Has a test found a gene change that raises your risk of cancer, such as BRCA or Lynch syndrome?" The person can answer "Yes", "No, a test found none", "I don't know, or I had no test", or "I'd rather not say". For the first two, the summary says "A test found such a gene change" (with its name, if they gave one) or "A test found no such gene change", said by the patient on [date]. It doesn't say which genes were tested, or when. Is this right, or must the app ask that too?
Place: `packages/copy/src/en.ts:1373-1374`, `1724-1730`

**A4 (first).** Someone can answer "I have or had cancer" and also say that they have no conditions. The summary then leaves out "No known conditions". It says "Conditions: not recorded. This doesn't mean that there are none. Please ask the patient." It says the same if the person chose not to print the cancer answer, and then adds only "This summary may not be complete." Is this right, also for a cancer that was cured long ago?
Place: `apps/api/src/exports/packet-content.ts:268-270, 298`

**A5 (first).** Sensitive items are left out unless the person chooses them one by one. The summary doesn't say what is missing, only "This summary may not be complete." The person is warned separately if an allergy is among them. Is that acceptable, or must a doctor always be told that an allergy or a medicine was left out?
Place: `packages/copy/src/en.ts:1240-1249`, `1290`

**A6.** Allergies are listed by danger: life-threatening, severe, not known, not stated, moderate, mild. Is it right that "not known" comes before "moderate"?
Place: `apps/api/src/exports/packet-content.ts:531`

## B. What counts as "now"

**B1 (first).** A **paused** medicine counts as current everywhere: in the app under "Now", and in the summary among the current medicines. Both write "paused" beside it. Is this right?
Place: `packages/domain/src/health.ts:35`

**B2 (first).** A condition **in remission** counts as current everywhere too, with "in remission" beside it. Is this right?
Place: the same

**B3.** If a record from elsewhere doesn't say whether it is current, we list it as current with a mark, so that a doctor asks. Yes?
Place: `packages/domain/src/health.ts:35`; `packet-content.ts:504-528`

**B4.** A person with a paused medicine, or a condition in remission, can't state "I take none" or "I have none". Yes?
Place: `packages/domain/src/health.ts:35`

**B5.** For a vaccine or a visit where nobody stated what happened, we don't assume that it took place. It is listed apart. Yes?
Place: `packet-content.ts:512-527`

## C. Cancer in the family

**C1 (first).** We ask only about **breast, ovarian and colorectal** cancer. Are these the right three to start with? Should prostate, pancreatic or womb cancer be added?
Place: `packages/fhir/src/family-history.ts:46-48`

**C2.** We ask only about parents, brothers, sisters and children related by blood. Not about grandparents, aunts, uncles or half-siblings. Is that enough for a first version?
Place: `packages/copy/src/en.ts:1732-1740`

**C3 (first).** Each line is one cancer. "Sister: breast cancer" and "Sister: ovarian cancer" can be one sister or two, and the app doesn't ask which. The summary now says: "Each line is one cancer. Several lines can be about the same relative." Is this enough for now, or must the app ask before doctors use the summary?
Place: `packages/copy/src/en.ts:1347`

**C4.** We ask how old the relative was when the cancer was found (1 to 120 years, may be left empty). Is that the right age to ask for?
Place: `packages/domain/src/health-profile.ts:273`

**C5.** When information goes to another computer system, each cancer gets a number from an international list of medical terms (SNOMED CT). Someone who knows that list should confirm these are right and still in use:

| Cancer     | Number    | What it should mean                    |
| ---------- | --------- | -------------------------------------- |
| Breast     | 254837009 | Malignant tumor of breast              |
| Ovarian    | 363443007 | Malignant tumor of ovary               |
| Colorectal | 781382000 | Malignant tumor of colon and/or rectum |

One website says that the colorectal number was withdrawn in July 2023, and another shows it as in use. **Please have this one checked first.**
Place: `packages/fhir/src/family-history.ts:46-48`

## D. Smoking

**D1.** We ask: never, used to, or now; how many cigarettes a day (1 to 200); for how many years (1 to 100); and when they stopped. Are these the right questions?
Place: `packages/domain/src/health-profile.ts:106-107`

**D2.** Someone who smokes only now and then, or has smoked for less than a year, has no exact answer to the numbers. They can leave them empty. Is that acceptable, or should there be "less than one a day" and "less than a year"?
Place: the same

**D3.** We ask only about cigarettes. Should we ask about cigars, pipes, vaping or chewing tobacco too?
Place: `packages/copy/src/en.ts:1696-1710`

**D4.** "Years of smoking" is sent to other systems with number 67741-9 from an international list (LOINC). Websites describe that number as being on trial, and there is a similar one, 88029-4, for all tobacco. Can someone who knows the list confirm which to use?
Place: `packages/fhir/src/observation.ts:90`

## E. Body

**E1.** We refuse numbers outside these limits. Could a real adult be outside them?

| What   | Lowest        | Highest          |
| ------ | ------------- | ---------------- |
| Height | 50 cm / 20 in | 280 cm / 110 in  |
| Weight | 20 kg / 45 lb | 650 kg / 1430 lb |

Place: `packages/domain/src/health-profile.ts:40`

**E2.** We ask which of these a person has: cervix, uterus, ovaries, breasts, prostate. Is anything missing that decides which check-ups someone needs?
Place: `apps/web/src/lib/health/form.ts:188`

**E3.** We tick some for them, which they can change before saving. Female at birth: cervix, uterus, ovaries, breasts. Male at birth: prostate only. Intersex, not known or not said: nothing. Is that right? Should "breasts" be ticked or explained for men, who can get breast cancer too?
Place: `apps/web/src/lib/health/form.ts:191-194`

## F. What we treat as sensitive

When a person types certain words, the app switches on "Sensitive", so that lists hide the name. They see it and can switch it off. A missing word is worse than one too many.
Place for all: `packages/domain/src/sensitive-words.ts`

**F1.** These are the groups. Is one missing (for example violence at home)?

- Mental health, with its medicines
- Sexual health, with HIV and herpes medicines and medicines for erections
- Contraception, pregnancy, abortion, miscarriage, fertility, endometriosis, PCOS
- Gender, with estradiol and testosterone
- Alcohol and drugs, with medicines that treat addiction
- Inherited conditions and genes, such as BRCA, Huntington, Down syndrome, cystic fibrosis, sickle cell

**F2.** These are **not** on the list. Should any be?

- Hepatitis B and C
- Tobacco and nicotine
- Dementia
- Sleep medicines
- Menopause
- The short word "PrEP" (its long name and its medicines are on the list)

**F3.** These medicines are on the list although they are often taken for something else: amitriptyline, duloxetine, aciclovir, sildenafil, estradiol, diazepam. Keep them?

**F4.** "HPV" is on the list, so an HPV vaccine is marked as sensitive too. Is that wanted?

**F5.** Shingles ("herpes zoster") is left out on purpose. Yes?

**F6.** The list also has French and Spanish words. Can a health professional who speaks each language read them?

**F7.** These answers are always treated as sensitive: "I had cancer" and "a gene that raises my risk". These are **not**: sex at birth, organs, smoking, height, weight, and "I have no allergies, medicines or conditions". Is that the right line?
Place: `packages/domain/src/health-profile.ts:225`

**F8.** Cancer in relatives is printed in the summary unless the person leaves that part out. Yes?
Place: `apps/api/src/exports/packet-content.ts:339-345`

## G. Sentences that could sound like medical advice

The app says that it gives no medical advice. Is each sentence true, and does any go too far?

**G1 (first).** Sent to a relative: "[Name] shared something that can run in families: [topic]. This may be relevant for your own screening decisions. This is not a diagnosis. Consider a conversation with a genetic counselor or your doctor."
Place: `packages/copy/src/en.ts:1053`

**G2.** "If it's urgent, phone them now. If someone is in danger, call your local emergency number."
Place: `en.ts:1024`

**G3.** "Which check-ups matter for someone depends on their body, so doctors ask about this first."
Place: `en.ts:1630`

**G4.** "A doctor or pharmacist needs to know this before they give you anything." (allergies)
Place: `en.ts:1671`

**G5.** "Some medications don't go well together, so doctors ask what you take."
Place: `en.ts:1677`

**G6.** "What you have now can change which care suits you."
Place: `en.ts:1682`

**G7.** "How much and how long someone has smoked changes which check-ups doctors suggest."
Place: `en.ts:1696`

**G8.** "Having had cancer, or some gene changes, can mean other check-ups, or earlier ones."
Place: `en.ts:1712`

**G9.** "The risk of some cancers can be passed on through genes, so doctors ask who else had one, and at what age."
Place: `en.ts:1734`

**G10.** "Without your allergies, a doctor could give you something you're allergic to. The PDF tells them to ask you."
Place: `en.ts:1232`

## H. Allergies

**H1.** The choices for how severe an allergy is: mild, moderate, severe, life-threatening (anaphylaxis), or no answer. Can people without medical training choose between them, or does each need an example?
Place: `en.ts:1843-1847`

**H2.** When the person says "None that I know of" for allergies, other systems receive "No known allergy" marked as **confirmed**, as the American rules suggest, although only the patient said it. Is that acceptable?
Place: `packages/fhir/src/no-known.ts`

---

Name, profession and date of the person who answered:
