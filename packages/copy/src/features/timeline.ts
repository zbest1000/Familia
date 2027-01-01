// The timeline: all of a person's records in one list.

export const timeline = {
  "timeline.title": "Timeline",
  "timeline.about": "All of your records in one list, newest first",
  "timeline.intro":
    "All of your records in one list, newest first. A document is on the day you added it.",
  "timeline.show": "Show",
  "timeline.everything": "Everything",
  "timeline.search": "Search",
  "timeline.search.hint": "A name, a place or a year, for example",
  "timeline.sensitiveHint":
    "A sensitive record is on the day you added it. Its name doesn't show here, only on its own page. The search doesn't look at its name.",
  "timeline.none": "Nothing here yet. What you add shows up here.",
  "timeline.add": "Add something",
  // Of one kind, which stands in the field above it
  "timeline.noneOfKind": "None added yet.",
  "timeline.notFound": "Nothing found. Try fewer words, or show everything.",
  "timeline.found.one": "1 found",
  "timeline.found.many": "{count} found",
  "timeline.foundIn": "Found in: {fields}",
  "timeline.more": "Show more",
  // {kinds} is a list, such as "Visits, Documents"
  "timeline.loadFailed": "We couldn't load all of it. This is missing: {kinds}.",
  "timeline.noMonth": "Month not known",
  "timeline.noDate": "Date not known",
  // Also for a day that is still to come
  "timeline.start": "Start: {date}",
  "timeline.end": "End: {date}",
  "timeline.firstNoticed": "First noticed: {date}",
} as const;
