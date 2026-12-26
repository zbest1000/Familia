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
- Reading makes no request to another computer. The English language file comes from the npm package `@tesseract.js-data/eng` (MIT; the data is Tesseract's own, Apache-2.0), variant `4.0.0_best_int`.
- Of a scanned PDF or a TIFF, the first 20 pages are read. Of an animated GIF or WebP, the first picture is. The first 50,000 characters of a text are kept.
- JPEG, PNG, WebP, GIF, TIFF and BMP pictures are read. HEIC and AVIF are not.
- A picture above 64 million pixels is given up from its header (`PictureTooLarge`), and so is a PDF page that holds one above 36 million. Pictures above 24 million are scaled down to that first, and the pages of a TIFF to 9 million.
- Text as bright as its background, such as red on green, is not found: pictures are read in grey.
- On Linux the reading process may have 800 MB, set with `prlimit`. Above that it crashes, and the other document is read on. It may also use 10 minutes of processor time, which ends one whose worker was killed.
- A document that cannot be read ends as `extraction_unavailable`, and its job as failed. Broken files and files that take too long are tried once. After a crash, or if storage or Postgres does not answer, it is tried again, at most 3 times in all. A restart of the worker counts as a try.
- The log names documents by ID and errors by class only, such as `TimeLimit` or `UnreadablePicture`. Messages of errors can quote the document.
- The tests need Postgres and Redis, like those of the API.

## Resilience contract

- **Independent process**. Crashes don't affect the API.
- **Non-critical**: documents are saved synchronously by the API. Extraction is async — if the worker is down, the user sees that it is saved and waits.
- **Bounded concurrency** (2 by default) since reading takes much memory and processor time.
- **No other company is involved**: no Textract and no language model. `@familia/extraction` finds possible records in the text with fixed rules, and nothing becomes a record until the person accepts it.
