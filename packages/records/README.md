# @familia/records

The health records and documents of a person, as a list, a page and a form have them. `apps/web` and `apps/mobile` both use it, so that they ask the same, refuse the same and say the same.

- `RECORD_FIELDS`: which fields the form of each kind has.
- `formOf`, `problemOf`, `toSend`: from a saved record to a form, what is wrong with it, and what to send.
- `catchUp` and the functions around it: what becomes of a form if the record was changed somewhere else meanwhile.
- `nameOf`, `summaryOf`, `rowsOf`, `marksOf`: a record in words. They don't look at `isSensitive`: a list has to, before it shows any of them.
- `documentSwitch`, `fileOf`, `readingOf`: the same for documents.
- `timesFormOf`, `readTimes`, `refillFormOf`, `readRefill`: the same for the dose times and the refill of a medication.
- `kindsInWords`, `notesInWords`, `recordsInWords`, `cardInWords`: what someone shares with their family, and what the other person reads. With the words of a check-in that they need: `scoresInWords`, `symptomInWords`.
- `recordCalls(api)`: the requests about each kind, under one set of names.

It has no React in it. The rules that the API needs too are in `@familia/domain`, and the sentences in `@familia/copy`.
