// Results of laboratory tests. No text here says what a value means: not good, not bad, not
// normal. The range and the flag are the lab's own, and we only repeat them.

export const labResults = {
  "results.title": "Lab results",
  "results.one": "Lab result",
  "results.add": "Add a lab result",
  "results.edit": "Change a lab result",
  "results.current": "Your results",
  "results.past": "Cancelled, or entered by mistake",
  "results.none": "No lab results yet.",
  "results.noCurrent": "None here now.",
  "results.sensitive": "Sensitive lab result",
  "results.all": "All lab results",
  "results.about":
    "We show each result as the report says it. We don't say what it means. Your doctor can tell you that.",
  "results.typedIn":
    "You add each result yourself. We can't get them from a lab, such as Labcorp or Quest, yet.",
  "results.notInPacket": "The doctor packet doesn't have your lab results yet.",

  "records.results.about": "Tests of your blood, urine and more",
  "add.result": "Lab result",
  "add.result.about": "From a blood test or another test",
  "form.oneTest":
    "Only the name of the test is needed. If a report has many tests, add each one on its own.",

  "field.testName": "Name of the test",
  "field.testName.hint": "As the report says it, such as: Cholesterol",
  "field.testValue": "Result",
  "field.testValue.hint": "A number or words, as the report says it",
  "field.testUnit": "Unit",
  "field.testUnit.hint": "It's next to the number, such as: mg/dL",
  "field.testRange": "The lab's range",
  "field.testRange.hint": "The report can call it reference range or normal range",
  "field.testFlag": "The lab's mark",
  "field.testFlag.hint":
    "If the report has a letter or a sign next to the result, such as: H, L or *",
  "field.takenOn": "When the sample was taken",
  "field.performedBy": "Where it was done",
  "field.performedBy.hint": "The lab, clinic or hospital",
  "field.panel": "Group on the report",
  "field.panel.hint": "If the report has tests together under one name, such as: Lipid panel",
  "field.resultStatus": "Is this result final?",
  "field.resultStatus.final": "Yes",
  "field.resultStatus.preliminary": "No, it can still change",
  "field.resultStatus.registered": "There's no result yet",
  "field.resultStatus.corrected": "The lab corrected it",
  "field.resultStatus.amended": "The lab changed it later",
  "field.resultStatus.cancelled": "The test was cancelled",

  "record.notKnown.results": "not known if it's final",
  "record.status.registered": "no result yet",
  "record.status.preliminary": "can still change",
  "record.status.corrected": "corrected by the lab",
  "record.status.amended": "changed by the lab",

  // The same test over time
  "trend.title": "This test over time",
  "trend.unit": "In {unit}",
  "trend.noUnit": "The reports don't say a unit.",
  "trend.said":
    "Line chart with {count} results, from {from} to {to}. The table has the same numbers.",
  "trend.about":
    "These are only your numbers. The chart doesn't say what they mean, and labs can measure in different ways.",
  "trend.notDrawn":
    "Some results are only in the table, because they can't be drawn on this chart.",
  "trend.hidden": "If there are sensitive results of this test, they are not in here.",
  "trend.showTable": "Show as a table",
  "trend.showChart": "Show as a chart",
  "trend.table": "Results of this test",
  "trend.date": "Date",
  "trend.noDate": "No date",
  "trend.noValue": "No result",
  "trend.loadFailed": "We couldn't load your other results of this test.",
} as const;
