// The form of a check-in: its questions with tap buttons.

import { expect, type Page } from "@playwright/test";

export type Question = "Pain" | "Mood" | "Energy" | "Physical";

/** All buttons of one question. */
export const question = (page: Page, name: Question) => page.getByRole("radiogroup", { name });

/** One button. The two at the ends say what they mean too, such as "0 No pain". */
export const answer = (page: Page, name: Question, value: number) =>
  question(page, name).getByRole("radio", { name: new RegExp(`^${value}( |$)`) });

export const tap = (page: Page, name: Question, value: number) => answer(page, name, value).check();

/** Takes the answer back. */
export const clear = (page: Page, name: Question) =>
  page.getByRole("button", { name: `Clear your answer about ${name}` }).click();

export const isNotAnswered = (page: Page, name: Question) =>
  expect(question(page, name).getByRole("radio", { checked: true })).toHaveCount(0);
