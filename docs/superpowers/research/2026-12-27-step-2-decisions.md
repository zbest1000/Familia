# Decisions made while building step 2

The [design](../specs/2026-12-26-step-2-shell-profile-family-design.md) is the owner's. This page lists what the builders decided where the design said nothing, or where they departed from it. Each can still be changed. The codes are those of the work log.

**Two depart from the approved design or plan:** old conditions are kept (S2-AA), and old accounts get no family step (S2-BB).

## Families and blocking

| Decision                                                                                                                                            | Why                                                                           | If it is wrong                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| If two people block each other, only the first one is told that the other is in a family. Who blocked first is remembered for good (S2-R, R2)       | Blocking back must not be a way to find someone who fled                      | Whoever blocks second is not warned                                               |
| Someone who comes back to a family is not told that a person they blocked is there, except its manager. They read a fixed sentence about it (S2-R3) | Leaving and coming back would reveal a block                                  | They are not warned by name                                                       |
| When you block someone, they disappear for you at once, without "no longer in this family" (S2-P)                                                   | The approved design, 6.3                                                      | The blocked person may notice that you are gone. The text before blocking says so |
| A block keeps the name that you saw then, never a newer one (S2-N)                                                                                  | Otherwise the list of blocked people shows how someone who fled is called now | An old name may show                                                              |
| When someone you blocked becomes the manager, you get a private notice (S2-G)                                                                       | The manager sees your name                                                    | One more notice                                                                   |
| While families are switched off, blocks can't be read or undone (S2-Q)                                                                              | Design 6.4                                                                    | They wait until families are on again                                             |
| Someone who left is shown with the name they had then, for 30 days (S2-DD)                                                                          | Their new name is not the family's business                                   | An old name for 30 days                                                           |
| Age follows the time zone of the person whose age it is (S2-D)                                                                                      | Design 9                                                                      | None known                                                                        |
| The manager gets one email a day at most about each person who asks to join (S2-K)                                                                  | Asking and cancelling again must not flood them                               | A second request that day shows only in the app                                   |
| An offer to hand over a family can be taken back (S2-JJ)                                                                                            | It could be accepted months later                                             | None known                                                                        |
| Old private notes about someone stay private, and are not turned into answers about how people are related (S2-T)                                   | Nobody agreed to show them                                                    | They must be entered again                                                        |
| When the last family that two people share ends, their answers about each other are deleted (S2-V)                                                  | They were given for that family                                               | They must be entered again                                                        |

## Alerts

| Decision                                                                                     | Why                                                  | If it is wrong                                              |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------- |
| Alerts always carry the sender's name (S2-CC)                                                | Nobody can block or mute a sender without a name     | Alerts without a name need a design of their own            |
| In 24 hours: 5 ordinary alerts to one person and 20 in all, 3 and 10 for emergencies (S2-FF) | Against flooding. Calls for help belong on the phone | In a long emergency someone reaches the limit and must call |
| After a reload, the same alert can go out twice (S2-RR)                                      | Two alerts are safer than one that is held back      | A repeated alert                                            |
| "You have a new alert" doesn't say that it is an emergency                                   | Someone else may see the screen                      | Its reader opens it later than they would                   |

## Accounts and agreements

| Decision                                                                                                                   | Why                                                                   | If it is wrong                                    |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------- |
| Everyone is asked to agree to the health data text again                                                                   | It now covers genes, relatives and the doctor summary                 | One more question for people who are here already |
| Sign-up asks again if the birth date differs from the one that was given before, and shows it in words with the age (S2-J) | A typing mistake about the year closes the account to people under 18 | They need support                                 |
| Old accounts get no family step (S2-BB)                                                                                    | Home and Family show it                                               | They may see it later                             |
| Withdrawing the health agreement leaves all families, and stops the reading of documents (S2-E, S2-M)                      | Nothing new may be saved                                              | None known                                        |
| A notification that was waiting when someone withdrew can still go out (S2-H)                                              | Real notifications are not built yet                                  | Must be closed with them                          |
| The addresses of refused people are deleted after the longest limit, 8 days (S2-I)                                         | The app says that nothing about them is kept                          | None known                                        |
| Internet addresses in the logs have no time limit yet (S2-L)                                                               | It needs one rule for all of them                                     | **Must be decided before real users**             |
| Support can delete an account by hand, with a guide; there is no button (S2-UU)                                            | The app promises it already                                           | The guide was never tried on a real server        |

## Records

| Decision                                                                                      | Why                                                                          | If it is wrong                                     |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------- |
| **Old conditions and medications that were "removed" are kept** (S2-AA, S2-Y)                 | The old app said "marked as resolved". Keeping can be undone, deleting can't | An unwanted entry stays until its owner deletes it |
| Deleting for good needs an explicit sign from the app (S2-Z, Z2)                              | An old page that meant "completed" must not destroy a record                 | None known                                         |
| The same record sent twice with other content changes nothing, and the form asks (S2-II)      | Two medicines in one hour are normal                                         | One more question                                  |
| A check-in that is sent again within an hour replaces the first (S2-X, X2)                    | Two check-ins in one hour are not normal                                     | An earlier text is replaced                        |
| A paused medicine, and a condition in remission, count as current, and say so (S2-VV)         | Leaving them out is worse for a doctor                                       | For the clinician                                  |
| Asking for the records of another account gets the same answer as for one that does not exist | It must not show who has an account                                          | None known                                         |

## Health questions

| Decision                                                                                                                    | Why                                                 | If it is wrong              |
| --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------- |
| "Yes, I'll add them" is the first choice, not "none" (S2-OO)                                                                | "No known allergies" must not be the easiest to tap | None known                  |
| Only impossible years of smoking are refused (S2-OO)                                                                        | Unlikely is not wrong                               | An unlikely number is saved |
| Organs that fit the sex at birth are ticked while someone answers. If the sex was saved earlier, a button offers it (S2-SS) | Nothing is said for a person without them seeing it | For the clinician           |
| "I don't know" can stand beside listed relatives, not beside listed allergies, medicines or conditions (S2-GG)              | It is about the relatives who are not listed        | None known                  |
| A screen counts as answered if its only record is over (S2-TT)                                                              | The person did answer                               | Nobody asks again           |

## Doctor summary

| Decision                                                                               | Why                                             | If it is wrong       |
| -------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------- |
| Names of doctors are printed, names of relatives never (S2-KK)                         | A doctor needs to know who prescribed something | One switch           |
| "No known allergies" beside past ones says "see past allergies" (S2-LL)                | Both are true                                   | For the clinician    |
| No PDF is made if what would be left out has changed since the page was opened (S2-NN) | The person decides before the PDF exists        | They press once more |
| Codes from an unknown source are printed without its address (S2-QQ)                   | An address tells a doctor nothing               | None known           |
| After "I had cancer", the summary doesn't say "No known conditions" (S2-WW)            | It would contradict itself                      | For the clinician    |

## Release

| Decision                                                                                | Why                                              | If it is wrong               |
| --------------------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------- |
| The app is stopped during the upgrade to step 2 (S2-U)                                  | The old version can't work with the new database | A short time without the app |
| Database changes that are on GitHub are never edited, only followed by new ones (S2-PP) | The owner tests with them                        | None known                   |

## Small points left

- The phone doesn't tell of new alerts. The website does.
- With families switched off, the question before withdrawing doesn't mention a family that still waits for an answer.
- "Back to the choices" can be pressed while a request to join is being sent.
- Home counts a vaccine if nobody knows whether it was given.
- The website warns before closing even if the same answer was saved in another tab.
- A rule that finds unsafe links misses one way of writing them.
- Warnings in the phone's tests, and limits for test coverage, don't stop a build.

What must be solved before real users is in the [roadmap](../plans/2026-12-26-personal-health-core-roadmap.md). The medical choices are in the [questions for a doctor](2026-12-27-questions-for-a-doctor.md).
