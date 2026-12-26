# Hospital import (part 2): what step 1 learned

Input for the design of part 2. Nothing here is built, except the FHIR mapping in `packages/fhir`.

## Rules for the importer

- **A person confirms every imported record.** They see the hospital's own words. Records with a doubt come first. Rules on text can never find every contradiction, so nothing is imported unseen.
- **"Please confirm" is not "these disagree".** The mapping asks often about harmless things: "every 4 to 6 hours", "once at bedtime", "1 tablet (10 mg)", "Severe asthma" without a coded severity. Show the two kinds apart, or frequent harmless questions hide the real ones.
- **The importer checks whose record it got.** With proxy access, a parent can pick a child's record.
- `needs_review`: show the original text beside what was understood. `entered_in_error`: never save it as a normal record.
- A person who edits a confirmed, imported condition removes the "confirmed" mark.
- Unknown is never guessed. An unknown allergy or vaccine status asks the person.

## Known gaps in finding doubt

- Only English words are understood.
- How often a medicine is taken: a text and a coded frequency that disagree are kept with a question, not compared.
- "Hypo-" beside "hyper-", "w/out", "history of X" beside X, and a denied name beside a code without words.

## Documents

- HEIC photos are accepted, but not read. Pictures above 64 megapixels are refused.
- Only 20 pages of a PDF are drawn and read. The app says how many were read.
- A password-protected PDF is saved, but not read.
- A JPEG that is damaged in the middle can count as read. A PDF with a missing page can show a total that is too low.

## Routes

Epic is one route of several. The design needs at least one that is not Epic, and documents work everywhere in the world. See the [design](../specs/2026-12-26-personal-health-core-design.md).

Epic, from its public pages (fhir.epic.com, read 2026-12-26):

- Registration is self-service. An app that only reads, is used by patients, and uses only the USCDI v3 APIs gets its client IDs at all US organisations without asking each one. It can take 12 hours to arrive, and an organisation can turn it off.
- Longer access than one sign-in needs a credential for each organisation, or dynamic client registration.
- The answers of the Data Use Questionnaire are what patients see when they agree.
- There is no search for where a person has records: they pick their hospitals. TEFCA Individual Access Services can search, and need their own registration and tests.
- Writing back is not part of this route.
