# services/ocr-pipeline

OCR + LLM extraction worker. Processes `ocr-extraction` jobs.

## Database access

- Connects with `WORKER_DATABASE_URL` only, and does not start without it. Do not give it the API's `DATABASE_URL`. It also refuses to start if that database user is a superuser, can bypass row-level security or owns a table.
- Each job names the document and its owner. The worker tells Postgres who the owner is, so row-level security hides every other user's documents (`src/documents.ts`).
- Set `OCR_QUEUE_NAME` (default `ocr-extraction`) to the same value here and in the API.

## Files

It needs the same storage settings as the API. Without S3 that means the same folder: `LOCAL_STORAGE_ROOT` is relative to where each server starts, so give the full path. The main README has the command for local use.

## Resilience contract

- **Independent process**. Crashes don't affect the API.
- **Non-critical**: documents are saved synchronously by the API. Extraction is async — if the worker is down, the user sees "saved as a file; reading for details".
- **Bounded concurrency** (2 by default) since OCR + LLM are expensive.
- **Circuit breakers** on Textract and Claude (TODO Sprint 7).
- **Hallucination guardrails**: outputs are validated against schemas in `@familia/extraction` before staging. Anything that fails validation is logged and the document is left in `extraction_pending`.
