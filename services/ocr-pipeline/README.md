# services/ocr-pipeline

Reads the text of uploaded documents with tesseract.js and PDF.js, on this computer. Processes `ocr-extraction` jobs.

## Database access

- Connects with `WORKER_DATABASE_URL` only, and does not start without it. Do not give it the API's `DATABASE_URL`. It also refuses to start if that database user is a superuser, can bypass row-level security or owns a table, or does not belong to `familia_worker` alone.
- Each job names the document and its owner. The worker tells Postgres who the owner is, so row-level security hides every other user's documents (`src/documents.ts`).
- Set `OCR_QUEUE_NAME` (default `ocr-extraction`) to the same value here and in the API.

## Files

It needs the same storage settings as the API, and `REDIS_URL`. Unless `NODE_ENV` is `development` or `test`, it does not start without S3 and Redis settings. In development without S3, that means the same folder: `LOCAL_STORAGE_ROOT` is relative to where each server starts, so give the full path. The main README has the command for local use.

## Reading a document

- Each document is read in a process of its own (`src/reader.ts`). The worker ends it after 5 minutes, and a crash ends nothing else. The worker checks its answer, and cuts off one that is too long.
- That process is no wall against a file that takes it over. The worker's passwords are not in its environment, but it runs as the same user, so it could read them from the worker's, and it can reach the network.
- A document is only read, and a text only saved, while the document waits for it (`ocr_pending` or `extraction_unavailable`). A second reading never changes one that is in review, accepted or rejected.
- Nor is it read or saved while its owner's account is not ready: withdrawn, restricted or not finished. `app.lock_my_account_if_ready()` tells the worker only that, before it starts and again in the transaction that saves. The job then ends (`account_not_ready`) without using a try, the document keeps waiting, and the API's sweep adds a new job within some 10 minutes after the account is ready.
- Reading makes no request to another computer. The English language file comes from the npm package `@tesseract.js-data/eng` (MIT; the data is Tesseract's own, Apache-2.0), variant `4.0.0_best_int`.
- Each page of a PDF is read for itself: its typed text, and with Tesseract what is scanned. A page counts as scanned if it has fewer than 40 typed characters, or a large picture where nothing is typed (`src/pictures-on-page.ts`).
- `VaultDocument.pageCount` is the number of pages of the document. In `StagedExtraction.data`, `pages` is how many of them were read completely, and `totalPages` is `pageCount` again. If `pages` is smaller, the person must be told that the document was not read completely.
- Text drawn as lines, without a picture or letters, is not noticed on a page with typed text.
- A page counts as read only if everything on it was drawn. PDF.js leaves out what it cannot decode and only prints a warning, so any warning that is not known to be harmless counts, and `src/pdfjs.ts` adds warnings for pictures that end too early. It changes PDF.js while loading it, so a new version of `pdfjs-dist` needs a look at that file. The same holds for a photo that is cut off or damaged. What was drawn is read all the same.
- Not noticed: damage that still decodes and that nothing in the file gives away, in a JPEG, a JPEG 2000 or a picture without compression.
- Text that is typed and also on the picture of a page can be in the result twice.
- What is filled into a form, and notes, are part of a page's text (`src/form-values.ts`): fields, choices, ticked boxes. Each has a line of its own with its tooltip or its name, from the top of the page to the bottom. Hidden fields, passwords and defaults that nobody filled in are not. A page with a value that cannot be got, or of a form that only other programs can show (XFA), is not read completely.
- Not noticed on a page: a stamp without a note. Fields on a layer that is switched off are read like the others. The names of boxes (`/Opt`) are counted from 0, as the standard says, so a file that counts from 1 gives the name of the next box.
- No lab values are stored. The roadmap says how they can come back.
- The kind of a document is the one that the person chose.
- At most 20 pages of a document are read with Tesseract. Of an animated GIF or WebP, the first picture is. The first 50,000 characters of a text are kept.
- JPEG, PNG, WebP, GIF, TIFF and BMP pictures are read. HEIC and AVIF are not.
- A picture above 64 million pixels is given up from its header (`PictureTooLarge`), and so is a PDF page that holds one above 36 million. Pictures above 24 million are scaled down to that first, and the pages of a TIFF to 9 million.
- Tesseract misreads letters that are some hundred pixels high. If all words of a picture are that large, or nothing was found on a large one, it is made smaller and read again (`src/large-letters.ts`).
- Text as bright as its background, such as red on green, is not found: pictures are read in grey.
- On Linux the reading process may have 800 MB, set with `prlimit`. Above that it crashes, and the other document is read on. Tesseract and canvas would go on without the memory and leave text out, so `src/tesseract-thread.ts` and `src/rasterize.ts` watch for that. A picture in a PDF that needs more than is left is not decoded, and its page is not read (`src/large-pictures.ts`). A4 pages in colour at 600 dots per inch (35 million pixels) are read, 20 of them too, as JPEG, fax or without loss; as JPEG 2000 only in grey, and only if the file states the colours (`/ColorSpace`). It may also use 10 minutes of processor time, which ends one whose worker was killed.
- A document that cannot be read ends as `extraction_unavailable`, and its job as failed. Broken files and files that take too long are tried once. After a crash, or if storage or Postgres does not answer, it is tried again, at most 3 times in all. A restart of the worker counts as a try.
- The log names documents by ID and errors by class only, such as `TimeLimit` or `UnreadablePicture`. Messages of errors can quote the document.
- The tests need Postgres and Redis, like those of the API. They draw text with one font, from `pdfjs-dist`, whatever the machine has.

## Resilience contract

- **Independent process**. Crashes don't affect the API.
- **Non-critical**: documents are saved synchronously by the API. Extraction is async — if the worker is down, the user sees that it is saved and waits.
- **Bounded concurrency** (2 by default) since reading takes much memory and processor time.
- **No other company is involved**: no Textract and no language model. Nothing in the text becomes a record.
- **Nothing guessed**: only the text, the number of pages and the kind that the person chose are stored. What a reading process answers is checked (`src/answer.ts`). The schemas in `@familia/extraction` are not used yet.
