-- What the API's regular sweep needs: to give documents another turn that wait to be
-- read with no job for them, and to delete files that were stored for a document that
-- was never saved. See apps/api/src/sweep/document-sweep.service.ts.

ALTER TABLE "VaultDocument"
  ADD COLUMN "requeueCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "requeuedAt" TIMESTAMP(3);

-- Written before a file is stored, and deleted together with saving its document. So a
-- row that is left says that the file has none. No foreign key: it must outlive the person.
CREATE TABLE "PendingUpload" (
  "storageKey" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Set before the file is deleted. From then on no document can be saved for it.
  "abandonedAt" TIMESTAMP(3),

  CONSTRAINT "PendingUpload_pkey" PRIMARY KEY ("storageKey")
);
CREATE INDEX "PendingUpload_createdAt_idx" ON "PendingUpload"("createdAt");

ALTER TABLE "PendingUpload" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON "PendingUpload" TO familia_app;
CREATE POLICY pending_upload_self ON "PendingUpload" TO familia_app
  USING ("userId" = app.current_user_id());

-- ─── For the sweep ────────────────────────────────────────────────────
-- It works for nobody in particular, so it uses the sign-in connection, which can't
-- reach documents. These functions show it IDs and file names only, and do nothing but
-- what is described here. The limits are here too, so that no caller can change them.

-- When a document last got its turn: 10 minutes later there should be a job for it.
CREATE FUNCTION app.waiting_since(document public."VaultDocument") RETURNS timestamp
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$ SELECT greatest(document."createdAt", document."requeuedAt") $$;

CREATE FUNCTION app.waiting_documents(after_id text, max_rows integer)
RETURNS TABLE (id text, "userId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT d.id, d."userId" FROM public."VaultDocument" d
  WHERE d."extractionState" = 'ocr_pending' AND d.id > after_id
    AND app.waiting_since(d) < timezone('UTC', now()) - interval '10 minutes'
  ORDER BY d.id
  LIMIT max_rows;
$$;

-- For a document without a job: true if the caller must add one. Of several servers that
-- ask at the same time only one gets true, because the document has then just had its turn.
CREATE FUNCTION app.requeue_document(document_id text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH requeued AS (
    UPDATE public."VaultDocument" d
    SET "requeueCount" = d."requeueCount" + 1, "requeuedAt" = timezone('UTC', now()),
      "updatedAt" = timezone('UTC', now())
    WHERE d.id = document_id AND d."extractionState" = 'ocr_pending' AND d."requeueCount" < 5
      AND app.waiting_since(d) < timezone('UTC', now()) - interval '10 minutes'
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM requeued);
$$;

-- Tells the person that their document could not be read: if its job was added more than a
-- day ago, or if it has none after 5 more turns. The worker still reads it if it gets to it.
-- "job_added_ms" is when the job it has now was added, as the queue says it, or NULL.
CREATE FUNCTION app.give_up_on_document(document_id text, job_added_ms double precision)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH given_up AS (
    UPDATE public."VaultDocument" d
    SET "extractionState" = 'extraction_unavailable', "updatedAt" = timezone('UTC', now())
    WHERE d.id = document_id AND d."extractionState" = 'ocr_pending'
      AND CASE WHEN job_added_ms IS NULL
        THEN d."requeueCount" >= 5
          AND app.waiting_since(d) < timezone('UTC', now()) - interval '10 minutes'
        ELSE to_timestamp(job_added_ms / 1000) < now() - interval '1 day'
      END
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM given_up);
$$;

-- Files whose document was not saved within a day, and now never can be: saving it needs
-- a row here that is not abandoned. The caller deletes them, then forgets them.
CREATE FUNCTION app.abandoned_uploads(max_rows integer) RETURNS SETOF text
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  UPDATE public."PendingUpload" p
  SET "abandonedAt" = coalesce(p."abandonedAt", timezone('UTC', now()))
  WHERE p."storageKey" IN (
      SELECT oldest."storageKey" FROM public."PendingUpload" oldest
      WHERE oldest."createdAt" < timezone('UTC', now()) - interval '1 day'
      -- One that can't be deleted must not keep the others from their turn.
      ORDER BY oldest."abandonedAt" NULLS FIRST, oldest."createdAt"
      LIMIT max_rows
    )
    AND NOT EXISTS (
      SELECT 1 FROM public."VaultDocument" d WHERE d."storageKey" = p."storageKey"
    )
  RETURNING p."storageKey";
$$;

CREATE FUNCTION app.forget_upload(storage_key text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  DELETE FROM public."PendingUpload"
  WHERE "storageKey" = storage_key AND "abandonedAt" IS NOT NULL;
$$;

REVOKE EXECUTE ON FUNCTION
  app.waiting_since(public."VaultDocument"),
  app.waiting_documents(text, integer),
  app.requeue_document(text),
  app.give_up_on_document(text, double precision),
  app.abandoned_uploads(integer),
  app.forget_upload(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.waiting_documents(text, integer),
  app.requeue_document(text),
  app.give_up_on_document(text, double precision),
  app.abandoned_uploads(integer),
  app.forget_upload(text)
TO familia_system;
