// What the files for PDFs and for pictures hand to extract.ts.

/** With fewer typed characters, a page counts as scanned. */
export const MIN_USEFUL_TEXT = 40;

export type Page = {
  /** Text that the file holds as text. */
  typed: string;
  /** For Tesseract, if there is more on the page than its typed text. */
  picture?: Buffer;
  /** Why the page was not read, or only its typed text. */
  unread?: unknown;
};

export type Document = {
  totalPages: number;
  /** One at a time, so that only one picture is in memory. */
  pages: AsyncGenerator<Page>;
};
