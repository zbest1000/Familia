"use client";

import { t } from "@familia/copy";
import { isSensitive, TEXT_LIMITS } from "@familia/domain";
import { NO_DOCUMENT } from "@familia/records";
import { isTooLarge, MAX_DOCUMENT_BYTES, type StoredDocument } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import {
  DOCUMENT_KINDS,
  type DocumentForm,
  documentPage,
  DOCUMENTS,
  documentSwitch,
  fileOf,
  kindOf,
  readingOf,
} from "@/lib/documents";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findProblem, goToProblem, Labelled } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { SensitiveSwitch } from "@/lib/records/sensitive-switch";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { CopyKey } from "@familia/copy";

const tooLarge = () =>
  t("en", "vault.tooLarge", { megabytes: String(MAX_DOCUMENT_BYTES / 1024 / 1024) });

export function DocumentList() {
  const [documents, setDocuments] = useState<StoredDocument[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setDocuments(await api.listDocuments());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <KindHead kind="documents">
        <Heading level={1}>{t("en", "nav.documents")}</Heading>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "vault.intro")}
        </Text>
      </KindHead>
      <Upload onUploaded={load} />
      <div className="mt-6">
        {failed ? (
          <LoadFailed message={t("en", "vault.loadFailed")} onRetry={() => void load()} />
        ) : !documents ? (
          <Text emphasis="secondary">{t("en", "state.loading")}</Text>
        ) : documents.length === 0 ? (
          <Text emphasis="secondary">{t("en", "vault.empty")}</Text>
        ) : (
          <Card className="!p-0">
            <ul className="divide-y divide-ink-200">
              {documents.map((document) => (
                <li key={document.id}>
                  <Item document={document} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </main>
  );
}

/** Of a sensitive one, only that there is one, and when it was uploaded. */
function Item({ document }: { document: StoredDocument }) {
  const { day, moment } = useDates();
  const { id, title, createdAt } = document;
  const { state, isPartial } = readingOf(document);
  return (
    <Link href={documentPage(id)} className="flex min-h-11 flex-col px-4 py-3 hover:bg-ink-50">
      <span className="font-semibold underline [overflow-wrap:anywhere]">
        {isSensitive(document) ? t("en", "vault.sensitive") : title}
      </span>
      {isSensitive(document) ? (
        <span className="text-sm">{t("en", "records.addedOn", { date: day(createdAt) })}</span>
      ) : (
        <>
          {kindOf(document) ? <span className="text-sm">{kindOf(document)}</span> : null}
          <span className="text-sm text-ink-600">
            {t("en", "vault.uploaded", { file: fileOf(document), time: moment(createdAt), state })}
          </span>
          {isPartial ? (
            <span className="text-sm text-ink-600">{t("en", "vault.savedWhole")}</span>
          ) : null}
        </>
      )}
    </Link>
  );
}

/** What was chosen and typed stays while they look at other pages, the file too. */
function Upload({ onUploaded }: { onUploaded: () => Promise<void> }) {
  const [draft, setDraft, forget] = useDraft<DocumentForm>("document", NO_DOCUMENT);
  const { file, kind, title } = draft;
  const { busy, begin, end, isHere, tell } = useSaving("document");
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { on, suggested, isFixed } = documentSwitch(draft);

  // The browser keeps the file in its own field, which is a new one after another page.
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!input.current || (input.current.files?.[0] ?? null) === file) return;
    const chosen = new DataTransfer();
    if (file) chosen.items.add(file);
    input.current.files = chosen.files;
  }, [file]);

  function set(some: Partial<DocumentForm>) {
    setDraft({ ...draft, ...some });
    setProblem(null);
    setError(null);
    setSaid(null);
  }

  function findOne(): FieldProblem | null {
    if (!file) return { id: "document-file", message: t("en", "vault.noFile") };
    if (file.size > MAX_DOCUMENT_BYTES) return { id: "document-file", message: tooLarge() };
    const label = t("en", "vault.titleLabel");
    const limit = TEXT_LIMITS.documentTitle;
    return findProblem([{ id: "document-title", label, value: title, limit }]);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = findOne();
    setProblem(found);
    setError(null);
    setSaid(null);
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    if (!file || !begin()) return;
    const wasOnline = navigator.onLine;
    try {
      await api.uploadDocument({
        file,
        kind: kind || undefined,
        title: title.trim() || undefined,
        sensitivity: on ? "sensitive" : "standard",
      });
    } catch (err) {
      const why = (failed: CopyKey, unsure: CopyKey) =>
        isTooLarge(err)
          ? tooLarge()
          : whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      if (isHere()) setError(why("vault.uploadFailed", "vault.uploadUnsure"));
      else {
        tell({
          failed: true,
          text: why("left.document.failed", "left.document.unsure"),
          page: { href: DOCUMENTS, name: t("en", "left.document.page") },
        });
      }
      end(false);
      refocus(opener);
      // It may be there all the same.
      return onUploaded();
    }
    forget();
    end(true);
    if (!isHere()) return tell({ text: t("en", "left.document.saved") });
    // Without its title, which may be one to hide.
    setSaid(t("en", "left.document.saved"));
    refocus();
    await onUploaded();
  }

  return (
    <div ref={area}>
      <Card className="mt-6">
        <Heading level={2} className="!text-xl">
          {t("en", "vault.uploadTitle")}
        </Heading>
        <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-3">
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
            <Labelled id="document-file" label={t("en", "vault.fileLabel")} problem={problem}>
              {({ className: _, ...box }) => (
                <input
                  {...box}
                  ref={input}
                  type="file"
                  onChange={(e) => set({ file: e.target.files?.[0] ?? null })}
                  accept="image/*,application/pdf"
                  className="min-h-11 w-full min-w-0 py-2 text-sm"
                />
              )}
            </Labelled>
            <Labelled id="document-kind" label={t("en", "vault.kindLabel")} problem={problem}>
              {(box) => (
                <select {...box} value={kind} onChange={(e) => set({ kind: e.target.value })}>
                  <option value="">{t("en", "vault.kindChoose")}</option>
                  {DOCUMENT_KINDS.map((one) => (
                    <option key={one} value={one}>
                      {t("en", `vault.kind.${one}`)}
                    </option>
                  ))}
                </select>
              )}
            </Labelled>
            <Field
              id="document-title"
              label={t("en", "vault.titleLabel")}
              autoComplete="off"
              value={title}
              onChange={(value) => set({ title: value })}
              problem={problem}
            />
            <SensitiveSwitch
              on={on}
              suggested={suggested}
              isFixed={isFixed}
              onChange={(sensitive) => set({ sensitive, chosen: true })}
            />
            <button type="submit" className={MAIN_BUTTON}>
              {t("en", busy ? "vault.uploading" : "vault.upload")}
            </button>
          </fieldset>
          {error ? (
            <Text role="alert" emphasis="error" className="mt-3 text-sm">
              {error}
            </Text>
          ) : null}
          <Said className="mt-3">{said}</Said>
        </form>
      </Card>
    </div>
  );
}
