# @familia/copy

Typed copy library. User-facing text goes here, not into the code of a page or an email.

Why centralized:

- Translations are added by adding a locale file (e.g., `es.ts`).
- Voice review can be done in one place.
- The app's name is one line, `APP_NAME` in `src/app-name.ts`. `tests/rename.test.ts` gives it another value and fails if any text keeps the old one.

`src/legal.ts` has the texts that people agree to, with their versions. All three are drafts: only a privacy lawyer's approval may set `draft` to false. The rules for changing one are at the top of the file.

See [docs/04_VOICE_AND_TONE.md](../../docs/04_VOICE_AND_TONE.md) for voice principles and the source for these strings.

## Resilience contract

Pure data package — no runtime dependencies, no failure modes.
