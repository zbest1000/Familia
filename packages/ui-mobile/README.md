# @familia/ui-mobile

The letters (`Text`, Mona Sans in three weights) and the cards of the phone app. What a screen is built from besides is in `apps/mobile/src/ui`, which also exports these two.

- A weight is a file of its own: `FONTS.regular`, `FONTS.medium`, `FONTS.semibold`. Use a `variant` of `Text`, or `strong`. Never write `fontWeight` beside a font: Android would draw a false bold. `Text` takes one out if a style still has it, and picks the file.
- The files are in `apps/mobile/src/assets/fonts`, and are built into the app by `expo-font`.

## Resilience contract

Pure UI components — no failure modes.
