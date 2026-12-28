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

The sections from I on are about what was added on 2026-12-29. Until someone answers them, the lists and rules they are about show only in the test version, with their source and "Not yet reviewed by a doctor."

## I. Period calendar

**I1.** Estimated days someone may be able to get pregnant use the calendar rhythm method: shortest cycle minus 18 days to longest cycle minus 11 days. The source asks for at least six recorded cycles. May we show it after only two, or should it wait for six?

**I2.** Bleeding counts as a new period only when it comes more than 7 days after the last bleeding day. Is that the right gap?

**I3.** Spotting does not count as a period day, and does not start a period. Is that right?

**I4.** Cycles longer than 90 days are listed but not used for estimates, because a period was probably not entered. Is 90 days the right limit, and is the neutral note enough?

**I5.** The usual lengths are the middle value of the last cycles, up to six. Is that a sensible choice?

**I6.** Should estimates be hidden or worded differently for people who are pregnant, breastfeeding, near menopause, or using hormonal birth control? Today the app does not ask and does not adjust.

**I7.** Should the page say when it is worth talking to a doctor, for example about very heavy bleeding, strong pain or no period for a long time? Today it says nothing about this.

**I8.** Is "Estimates can be wrong. Don't use them as birth control." a strong enough warning beside the green days?

## J. Pregnancy

**J1.** Are the warning signs (from the CDC's Urgent Maternal Warning Signs) correct and safe as we word them, and is 'Call your doctor now, or the emergency number if you can't reach them or it feels like an emergency' the right instruction for every sign?

**J2.** Should the warning signs also be shown to everyone, outside the test version? Until the review, others only see the general line to call the doctor or the emergency number.

**J3.** The check-in asks about the baby's movement from week 20. Is that the right week?

**J4.** Next to the movement question, a fixed line (test version only) says to call the doctor now if movement stops or gets less. The app never reacts to the answer itself, even 'less than usual' or 'not today'. Is that enough?

**J5.** Likewise, the app does not react to a high pain number or to 'chest'. Is the fixed line about calling the doctor enough?

**J6.** One warning sign is thoughts of hurting yourself or your baby. Should a mental health hotline stand next to it, and which one?

**J7.** After the person ends it, also after a loss, the warning signs stay in a closed section because the CDC says they matter for up to a year. Is that right, and is the wording gentle enough?

**J8.** Are the listed visits and tests and their weeks right: first visit before week 10, genetic screening 10 to 13, ultrasound 18 to 22, glucose 24 to 28, group B strep 36 to 38?

**J9.** Are the vaccine lines still current: Tdap weeks 27 to 36, RSV weeks 32 to 36 from September to January, flu shot in flu season?

**J10.** Should we add Rh immunoglobulin (around week 28), repeat HIV and syphilis tests, and monitoring after the due date? We left them out.

**J11.** Is 'often once a month at first, and more often near the end' a fair description of how often visits are?

**J12.** We stop counting after week 44 and say that the due date has passed. Is that a sensible limit?

**J13.** Are the pain places offered (head, chest, belly, back, hips or pelvis, legs, somewhere else) the right ones?

## K. Check-ups

**K1.** Cervical screening: we use the 2018 USPSTF statement (age 21 to 29: every 3 years; 30 to 65: Pap test every 3 years, HPV test or both every 5 years). A 2024 draft is not final, and web search results say that a January 2026 HRSA update prefers the HPV test and allows self-collection. Which should we follow?

**K2.** Colon cancer screening: are these intervals right? FIT and gFOBT 1 year, stool DNA 1 to 3 years, colonoscopy 10 years, CT colonography 5 years, sigmoidoscopy 5 years. Should we also cover ages 76 to 85, where the source leaves it to the person and their doctor?

**K3.** If someone doesn't know which colon or cervical test they had, we call the next one due after the shortest interval and overdue only after the longest. Is that right?

**K4.** Blood pressure: every 3 to 5 years at 18 to 39, and every year from 40. Is that right, and which people under 40 need it every year?

**K5.** Diabetes: age 35 to 70 with a BMI of 25 or more, every 3 years. Should some groups start at a lower BMI or age, and how do we ask about that? Should people who already have diabetes not see this item? Today they do.

**K6.** Eye exam: we use every 5 to 10 years under 40, 2 to 4 years at 40 to 54, 1 to 3 years at 55 to 64, and 1 to 2 years from 65. The secondary sources disagree about 55 and older. What does the current AAO document say, and should diabetes or other risks change it?

**K7.** Dentist: the source gives no fixed interval. Is our reminder after one year, never shown as overdue, acceptable?

**K8.** We ask if someone had cancer, but the kind is free text that we don't read. So any cancer, or any risk gene, changes all cancer screenings that could apply into 'Ask your doctor', at any age. Is that too broad?

**K9.** Relatives: breast or ovarian cancer changes the mammogram item, and colorectal cancer changes the colon item. Should ovarian or breast cancer in a relative change anything else?

**K10.** Mammogram: we require both breasts and female at birth. What should transgender people, and people who had chest surgery or take hormones, see?

**K11.** Intersex people see 'Ask your doctor' wherever a source speaks only of women or men. Is that right?

**K12.** Lung: we calculate pack-years as cigarettes a day times years, divided by 20, using the one daily number that the person gave. Is that good enough? If only the year of quitting is known, we count from the last day of that year.

**K13.** Bone density: we show it for people who were female at birth from age 65, with no interval after the first. When should it be repeated, and should we mention younger people after menopause who have a higher risk?

**K14.** Belly artery check: we show it only to men aged 65 to 75 who ever smoked. Should men who never smoked see 'Ask your doctor'?

**K15.** Sexual health: chlamydia and gonorrhea every year for sexually active women up to 24. For a higher chance of infection we only say 'Ask your doctor' for chlamydia and gonorrhea from 25, syphilis and repeated HIV tests. Should we show an interval for some groups, such as men who have sex with men, and how should we ask?

**K16.** Is this question right for a higher chance of infection? 'Do you think that your chance of an infection is higher, or do you want to talk to your doctor about these tests?' with the examples of a new partner, more than one partner, or a partner with an infection.

**K17.** Is 'due' from 60 days before the date, and 'coming up' from 180 days before, right for all checkups, including those every 10 years?

**K18.** Are the short descriptions of each test in packages/copy/src/features/checkups.ts correct and clear?

## L. Weight, blood pressure and heart rate

**L1.** Are the limits for what can be typed right? Upper blood pressure 40 to 300, lower 10 to 250, heart rate 20 to 300 beats a minute. Weight uses the limits of the health questions.

**L2.** Should BMI be hidden for people under 20 or during pregnancy? It is shown to everyone with a height now.

**L3.** Is it acceptable to work out the BMI of old weights with today's height?

**L4.** Should a very high or very low reading show any safety message, such as when to call a doctor? None is shown now, because the app must not judge values.

**L5.** Is "resting heart rate" the right wording for people who read at a basic level, and are "upper number" and "lower number" clear for blood pressure?

**L6.** The form refuses a blood pressure whose lower number is equal to or above the upper number. Is that always right?

## M. Doses of medications

**M1.** What should the app say, if anything, when someone forgot a dose or is late with it? Today it only says Not recorded and gives no advice.

**M2.** To estimate when a medication runs out, each dose counts as taken unless it is marked as skipped. Is that the safe choice?

**M3.** Is 7 days the right time to say Refill soon for all medications, or do some need longer?

**M4.** Are the limits suitable: up to 12 dose times a day, and 1 to 672 hours (4 weeks) between doses?

## N. Emergency information

**N1.** Are the emergency numbers right for each country, for a medical emergency? The list is in packages/domain/src/emergency.ts. Please look first at countries with separate numbers for police and ambulance: Norway 113, Switzerland and Liechtenstein 144, Ukraine 103, China 120, Brazil 192, Chile 131, Israel 101, Thailand 1669, Vietnam 115, and India 112.

**N2.** Is it right that a first card starts with only severe allergies and current medicines ticked, and that mild allergies and all conditions are left for the person to choose?

**N3.** Should the card show a blood type that a person typed in? It now says 'Entered by the patient, not verified', and the form says that a hospital tests it again.

**N4.** When no allergy is on the card, it says 'None on this card. That does not mean there are none.' Is that the right wording for helpers?

**N5.** Is the order on the card right for helpers: name and birth date, allergies, medicines, conditions, blood type, people to call?

## O. Check-ins

**O1.** Should an answer such as pain 9 or 10, or the symptom shortness of breath, show advice to contact a doctor or emergency services? If so, which answers and which words? Nothing is shown today.

**O2.** Are the end labels right: mood from "Very low" to "Very good", and energy from "Very low" to "Very high"? Only the pain labels were decided by the owner.

**O3.** Is the symptom list suitable for a daily check-in: headache, nausea, fatigue, anxious, low mood, joint pain, back pain, insomnia, dizziness, shortness of breath? It was in the app before and I did not change it.

**O4.** Mood is stored in the field that older check-ins and the FHIR conversion call "mental". Is it acceptable to treat the two as the same question?

**O5.** Is it fine that the website no longer asks "Physical" from 1 to 10?

## P. Lab results

**P1.** Is it right to draw results of the same test from different labs as one line when the unit is the same? The page now says that labs can measure in different ways.

**P2.** If two results have no code, we treat them as the same test when their names are the same. Could that join tests that must be kept apart, such as glucose in blood and in urine, or fasting and not fasting?

**P3.** Should the lab's mark (such as H or L) also be in the list, or only on the page of the result and in the table, as now?

**P4.** Which lab results should a doctor see in the printed summary: the newest of each test, all from the last year, or only those that the person picks?

## Q. Records from a hospital system

**Q1.** Before a person has checked them, imported allergies are left out of the doctor packet, which only says that it may not be complete. Should unchecked allergies be printed instead, marked as not checked?

**Q2.** If a system says "no known allergies", we don't save it and tell the person that they can say so themselves. Is that right?

---

Name, profession and date of the person who answered:
