// Weight, blood pressure and resting heart rate over time. No text here says what a value means:
// not good, not bad, not high, not low, and no goal.

export const measurements = {
  "measurements.title": "Measurements",
  "measurements.about": "Your weight, blood pressure and resting heart rate",
  "measurements.add": "Add a measurement",
  "measurements.add.short": "Measurement",
  "measurements.add.about": "Your weight, blood pressure or resting heart rate",
  "measurements.edit": "Change a measurement",
  "measurements.all": "All measurements",
  "measurements.intro":
    "We show your numbers as you wrote them. We don't say what they mean. Your doctor can tell you that.",

  "measurements.which": "What do you want to see?",
  "measurements.kind": "What did you measure?",
  "measurements.kind.weight": "Weight",
  "measurements.kind.blood_pressure": "Blood pressure",
  "measurements.kind.heart_rate": "Resting heart rate",
  "measurements.none.weight": "You haven't added a weight yet.",
  "measurements.none.blood_pressure": "You haven't added a blood pressure yet.",
  "measurements.none.heart_rate": "You haven't added a resting heart rate yet.",
  "measurements.loadFailed": "We couldn't load your measurements. Try again in a moment.",

  // What a value looks like
  "measurements.value.kg": "{value} kg",
  "measurements.value.lb": "{value} lb",
  "measurements.value.blood_pressure": "{systolic} over {diastolic} mmHg",
  "measurements.value.heart_rate": "{value} beats a minute",
  "measurements.bmi": "BMI {value}",
  "measurements.bmi.about":
    "BMI stands for body mass index. We work it out from each weight and the height in your health answers, {height}.",
  "measurements.bmi.noHeight": "To see the BMI beside each weight, add your height.",
  "measurements.bmi.addHeight": "Go to your health questions",
  "measurements.bmi.failed": "We couldn't load your height, so there's no BMI here now.",

  "measurements.list": "Newest first",
  "measurements.more": "Show older ones",
  "measurements.change": "Change",
  "measurements.changeOne": "Change {value}, {date}",

  // The chart, and the table with the same numbers
  "measurements.chart": "Over time",
  "measurements.chart.tooFew": "The chart starts when there are two.",
  "measurements.chart.said.weight":
    "Line chart of your weight in {unit}, from {from} to {to}. It has {count} measurements. The table has the same numbers.",
  "measurements.chart.said.blood_pressure":
    "Line chart of your blood pressure in mmHg, with one line for the upper and one for the lower number, from {from} to {to}. It has {count} measurements. The table has the same numbers.",
  "measurements.chart.said.heart_rate":
    "Line chart of your resting heart rate in beats a minute, from {from} to {to}. It has {count} measurements. The table has the same numbers.",
  "measurements.chart.showTable": "Show it as a table",
  "measurements.chart.showChart": "Show it as a chart",
  "measurements.chart.unit.weight": "Weight in {unit}",
  "measurements.chart.unit.blood_pressure": "Blood pressure in mmHg",
  "measurements.chart.unit.heart_rate": "Beats a minute",
  "measurements.table.date": "Date",
  "measurements.table.weight": "Weight ({unit})",
  "measurements.table.bmi": "BMI",
  "measurements.table.systolic": "Upper number (mmHg)",
  "measurements.table.diastolic": "Lower number (mmHg)",
  "measurements.table.heart_rate": "Beats a minute",
  "measurements.legend.systolic": "Upper number",
  "measurements.legend.diastolic": "Lower number",

  // The form
  "measurements.unit": "Unit",
  "measurements.unit.kg": "Kilograms (kg)",
  "measurements.unit.lb": "Pounds (lb)",
  "measurements.weight": "Weight",
  "measurements.systolic": "Upper number",
  "measurements.systolic.hint": "The first and higher one, also called systolic.",
  "measurements.diastolic": "Lower number",
  "measurements.diastolic.hint": "The second one, also called diastolic.",
  "measurements.diastolic.order":
    "The lower number has to be less than the upper number. Check both.",
  "measurements.perMinute": "Beats a minute",
  "measurements.perMinute.hint": "Measured while you rest.",
  "measurements.date": "Date",
  "measurements.date.needed": "Add the date when you measured it.",
  "measurements.date.early": "Write a date from 1900 or later.",
  "measurements.notes": "Note (optional)",
  "measurements.notes.hint": "For example, the time of day or how you measured it.",
  "measurements.savedAlready":
    "What you tried to save before is saved already. To add this one too, press Save again. To correct the first one, go to all measurements.",
  "measurements.tooMany":
    "You have as many measurements as we can keep. Remove one to add another.",
  "measurements.changedElsewhere":
    "This was changed somewhere else. Nothing is saved yet. Your changes are still here, and the rest shows what it says there now. Look at it again, then save.",
  "measurements.clash":
    "This was changed somewhere else. Nothing is saved yet. What you changed is still here, and the rest shows what it says there now. If you save, you replace this:",
  "measurements.clash.noNote": "No note",
  "measurements.gone":
    "This one was removed somewhere else. What you typed is still here. You can add it as a new one.",
  "measurements.removeTitle": "Remove this measurement?",
} as const;
