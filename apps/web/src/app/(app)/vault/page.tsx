"use client";

import { missingText, t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { isTooLarge, MAX_DOCUMENT_BYTES } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

import type { CopyKey } from "@familia/copy";
import type { DocumentKind } from "@familia/domain";

type Doc = Awaited<ReturnType<typeof api.listDocuments>>[number];

const KINDS = [
  "lab_report",
  "imaging_report",
  "discharge_summary",
  "prescription",
  "insurance",
  "dental",
  "vision",
  "mental_health",
  "generic_medical",
] as const;

/** What the API stores when the person chose none, and for "Other, or not sure". */
const NO_KIND = "generic_medical";

const STATES: Record<string, CopyKey> = {
  review_pending: "vault.state.read",
  review_accepted: "vault.state.accepted",
  review_rejected: "vault.state.rejected",
  extraction_unavailable: "vault.state.unreadable",
};

/** The same, when a part of the text was not read. */
const PARTLY: Record<string, CopyKey> = {
  review_pending: "vault.state.partlyRead",
  review_accepted: "vault.state.partlyAccepted",
  review_rejected: "vault.state.partlyRejected",
};

/** What was read, and what is missing if that is known. */
function reading(doc: Doc): { state: string; isPartial: boolean } {
  const missing = missingText(doc);
  const partly = PARTLY[doc.extractionState];
  if (missing && partly) return { state: `${t("en", partly)} · ${missing}`, isPartial: true };
  const state = t("en", STATES[doc.extractionState] ?? "vault.state.unread");
  return { state, isPartial: false };
}

/** The line under the title: how large it is, what file, when, and whether it was read. */
function describe(doc: Doc): string {
  const kb = Math.round(doc.sizeBytes / 1024);
  const mb = (doc.sizeBytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "");
  const size = kb < 1 ? t("en", "vault.lessThanOneKb") : kb < 1024 ? `${kb} KB` : `${mb} MB`;
  const pdf = doc.contentType === "application/pdf";
  const image = doc.contentType.startsWith("image/");
  return t("en", "vault.uploaded", {
    size,
    type: t("en", pdf ? "vault.type.pdf" : image ? "vault.type.image" : "vault.type.file"),
    time: new Date(doc.createdAt).toLocaleString(),
    state: reading(doc).state,
  });
}

const tooLarge = () =>
  t("en", "vault.tooLarge", { megabytes: String(MAX_DOCUMENT_BYTES / 1024 / 1024) });

export default function VaultPage() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Why an upload didn't work. */
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const { area, refocus } = useRefocus<HTMLElement>();

  // The browser keeps what is chosen here, so it is emptied by hand.
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState("");
  const [title, setTitle] = useState("");

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setFailed(false);
    try {
      const list = await api.listDocuments();
      setDocs(list);
    } catch {
      setFailed(true);
    }
  }

  async function onUpload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    const opener = document.activeElement;
    setError(null);
    setSaid(null);
    const found = findProblem([
      {
        id: "document-title",
        label: t("en", "vault.titleLabel"),
        value: title,
        limit: TEXT_LIMITS.documentTitle,
      },
    ]);
    setProblem(found);
    if (found) return goToProblem(found);
    if (file.size > MAX_DOCUMENT_BYTES) {
      setError(tooLarge());
      return;
    }
    setBusy(true);
    try {
      const doc = await api.uploadDocument({
        file,
        kind: kind || undefined,
        title: title.trim() || undefined,
      });
      setSaid(t("en", "vault.nowUploaded", { title: doc.title }));
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setTitle("");
      setKind("");
      refocus();
    } catch (err) {
      setError(isTooLarge(err) ? tooLarge() : whyFailed(err, t("en", "vault.uploadFailed")));
      refocus(opener);
      return;
    } finally {
      setBusy(false);
    }
    await load();
  }

  return (
    <main ref={area} className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Heading level={1}>{t("en", "nav.documents")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          Home
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "vault.intro")}
      </Text>

      <Card className="mt-6">
        <Heading level={3}>Upload a document</Heading>
        <form onSubmit={(e) => void onUpload(e)} className="mt-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="document-file" className="text-sm font-medium">
              {t("en", "vault.fileLabel")}
            </label>
            <input
              id="document-file"
              ref={fileInput}
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              accept="image/*,application/pdf"
              className="w-full min-w-0 text-sm"
            />
          </div>
          <div className="grid items-start gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="document-kind" className="text-sm font-medium">
                {t("en", "vault.kindLabel")}
              </label>
              <select
                id="document-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                className="w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="">{t("en", "vault.kindChoose")}</option>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t("en", `vault.kind.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <Field
              id="document-title"
              label={t("en", "vault.titleLabel")}
              value={title}
              onChange={setTitle}
              problem={problem}
            />
          </div>
          <button
            type="submit"
            disabled={busy || !file}
            className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {busy ? "Uploading…" : "Upload"}
          </button>
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          <Said className="break-words">{said}</Said>
        </form>
      </Card>

      <div className="mt-6 space-y-2">
        {failed ? (
          <LoadFailed message={t("en", "vault.loadFailed")} onRetry={() => void load()} />
        ) : docs === null ? (
          <Text emphasis="secondary">Loading…</Text>
        ) : docs.length === 0 ? (
          <Card>
            <Text emphasis="secondary">{t("en", "vault.empty")}</Text>
          </Card>
        ) : (
          docs.map((d) => (
            <Card key={d.id} className="flex items-center justify-between">
              <div className="min-w-0">
                <Text className="break-words">
                  <strong>{d.title}</strong>{" "}
                  {d.kind !== NO_KIND ? (
                    <span className="text-zinc-500">
                      — {t("en", `vault.kind.${d.kind as DocumentKind}`)}
                    </span>
                  ) : null}
                </Text>
                <Text emphasis="tertiary" className="text-xs">
                  {describe(d)}
                </Text>
                {reading(d).isPartial ? (
                  <Text emphasis="tertiary" className="text-xs">
                    {t("en", "vault.savedWhole")}
                  </Text>
                ) : null}
              </div>
            </Card>
          ))
        )}
      </div>
    </main>
  );
}
