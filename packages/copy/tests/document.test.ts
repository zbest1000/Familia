import { expect, it } from "vitest";

import { missingText } from "../src/index.js";

const unknown = { pagesRead: null, pageCount: null, isTextCut: null };

it.each([
  [{ pagesRead: 20, pageCount: 22 }, "20 of 22 pages read"],
  [{ pagesRead: 1, pageCount: 2 }, "1 of 2 pages read"],
  [{ pagesRead: 0, pageCount: 2 }, "0 of 2 pages read completely"],
  [{ pagesRead: 0, pageCount: 1 }, "the only page was not read completely"],
  [{ isTextCut: true }, "too long to read completely"],
  [{ pagesRead: 3, pageCount: 3, isTextCut: true }, "too long to read completely"],
  [
    { pagesRead: 20, pageCount: 22, isTextCut: true },
    "20 of 22 pages read · too long to read completely",
  ],
  // Nothing is missing, or nobody knows.
  [{ pagesRead: 1, pageCount: 1, isTextCut: false }, null],
  [{ pagesRead: 22, pageCount: 22, isTextCut: false }, null],
  [{ pageCount: 22 }, null],
  [{ pagesRead: 20 }, null],
  [{}, null],
])("what is missing of %o is %s", (given, shown) => {
  expect(missingText({ ...unknown, ...given })).toBe(shown);
});
