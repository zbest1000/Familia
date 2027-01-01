// The phone app: measurements, lab results and the timeline. Every key begins with "phone.num.".
// Nothing here says what a value means: not good, not bad, not high, not low.

export const phoneNum = {
  "phone.num.newest": "Newest",
  "phone.num.values": "All values",
  "phone.num.count": "{count} results",
  "phone.num.clear": "Clear the search",
  "phone.num.showTable": "Show as a table",
  "phone.num.showChart": "Show as a chart",

  // Measurements. The number stands large, and its unit beside it.
  "phone.num.none": "You haven't added a weight, blood pressure or resting heart rate yet.",
  // Names the kind, because they may look at another one while it is still there.
  "phone.num.saved.weight": "Your weight is saved.",
  "phone.num.saved.blood_pressure": "Your blood pressure is saved.",
  "phone.num.saved.heart_rate": "Your resting heart rate is saved.",
  "phone.num.pressure": "{systolic} over {diastolic}",
  "phone.num.unit.kg": "kg",
  "phone.num.unit.lb": "lb",
  "phone.num.unit.blood_pressure": "mmHg",
  "phone.num.unit.heart_rate": "beats a minute",
  "phone.num.fromApp": "From a health app",
  "phone.num.pressure.hint":
    "In mmHg. The upper number is also called systolic, and the lower one diastolic.",
  "phone.num.heartRate.hint": "How many times your heart beats in a minute while you rest.",

  // Lab results
  "phone.num.sensitive": "Sensitive results",
  // {value} has its unit, as the report says it.
  "phone.num.newestIs": "Newest: {value}, {day}",
  "phone.num.thisOne": "You're looking at this one.",

  // One answer of a check-in in the timeline, such as "Pain 4". Its page says of how many.
  "phone.num.score": "{question} {value}",
  "phone.num.timelineFailed": "We couldn't load your timeline. Try again in a moment.",

  // The timeline. {words} is what they typed, and {kind} is one such as "Lab results".
  "phone.num.notFound": 'Nothing found for "{words}".',
  "phone.num.notFoundIn": 'Nothing found for "{words}" in {kind}.',
  "phone.num.everywhere": "Search in everything",
  "phone.num.noMonth": "{year}, month not known",
} as const;
