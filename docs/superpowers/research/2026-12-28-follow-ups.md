# What still needs doing while people use the test version

The owner decided on 2026-12-28 that people can sign up for the test version and use their own data. Nothing on this list stops them. Every page says that it is a test version, and the terms say what has not been checked yet.

## Needs someone outside

| What                                                                                         | Who                          | Why it matters                                                                 |
| -------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------ |
| Check the texts that people agree to (`packages/copy/src/legal.ts`)                          | Privacy lawyer               | They describe health and genetic data. Several US states have their own rules. |
| Check the part on reminders in the health data text of 2026-12-29                            | Privacy lawyer               | Doses, checkups and visits now decide when an email goes out                   |
| Answer the [questions for a doctor](2026-12-27-questions-for-a-doctor.md), **(first)** first | Doctor or nurse              | A wrong choice could mislead a doctor who reads the summary                    |
| Try to break in                                                                              | Independent security testers | People's own health data is in it                                              |
| Review each new country                                                                      | Privacy lawyer               | Other countries have other rules                                               |

## Needs the owner

- An address where people can write for help. The app does not start online without one, and it is also how people ask for their account to be deleted.
- Say whether anyone already has a real account. If so, back up the database before this version goes live.
- A scan of a family's QR code with an iPhone.

## Do first, because people use their own data

These come from the [roadmap](../plans/2026-12-26-personal-health-core-roadmap.md), which has the full list under "Before launch".

- Regular database backups, and one try at restoring from them.
- An alarm on unusual numbers of wrong sign-in codes.
- Check that the server sees each person's real internet address. If not, everyone shares one limit.
- Keep the process that reads uploaded documents apart from the rest.
- A rule for how long internet addresses are kept.
- One try of the first release on a test server.
- A button to delete one's own account. Until then support does it by hand: see "Deleting an account" in `deploy/k8s/README.md`.
