# @familia/checkups

Which checkups a person may need, when, and why. `rules.ts` has the rules as data, and `schedule()` is a pure function: what the person told us, what they had done and the day go in, and the list comes out. It reads no clock and no database.

- **Every rule has its source, and `review` with the doctor who checked it.** No rule has been reviewed yet. `rulesFor()` gives an unreviewed one only to a test version, and none to people outside the US, because all sources are American.
- A change of what a rule says raises its `version` and empties its `review`.
- Comments with "Not in the abstract" mark what was not compared with the source yet.
- Without a date, a checkup is due and never overdue. A date that is only partly known counts in the person's favor.
- What the person's doctor told them, a date or an interval, goes before the rule.
- Own cancer, a gene that raises the risk, or a relative's cancer turns the rules for people with an average risk into a question for their doctor, once no answer that the rule needs is missing. Nothing is read from free text.
- A rule of ours never says that a result is good or bad, because it knows none.

`tests/rules.test.ts` has a check on both sides of every age, interval, pack-year, body mass index and quit date. A new rule doesn't compile there without its own.
