"use client";

import { t } from "@familia/copy";
import { isNotFound, type StoredDocument } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { DOCUMENTS, fileOf, kindOf, readingOf } from "@/lib/documents";
import { LoadFailed } from "@/lib/load-failed";
import { isSensitive } from "@/lib/records/kinds";
import { useRefocus } from "@/lib/refocus";
import { whyFailed } from "@/lib/why-failed";

import type { CopyKey } from "@familia/copy";

type Loaded = { is: "loading" | "failed" | "gone" } | { is: "here"; document: StoredDocument };

export function DocumentPage({ id }: { id: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });

  const load = useCallback(async () => {
    try {
      setLoaded({ is: "here", document: await api.getDocument(id) });
    } catch (err) {
      setLoaded({ is: isNotFound(err) ? "gone" : "failed" });
    }
  }, [id]);
  useEffect(() => void load(), [load]);

  function retry() {
    setLoaded({ is: "loading" });
    void load();
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      {/* The same one before and after loading, because it has the focus. */}
      <Heading level={1} className="[overflow-wrap:anywhere]">
        {loaded.is === "here" ? loaded.document.title : t("en", "vault.oneTitle")}
      </Heading>
      {loaded.is === "here" ? (
        <Details document={loaded.document} />
      ) : (
        <>
          {loaded.is === "failed" ? (
            <LoadFailed className="mt-6" message={t("en", "vault.oneLoadFailed")} onRetry={retry} />
          ) : (
            <Text emphasis="secondary" className="mt-4">
              {t("en", loaded.is === "gone" ? "vault.gone" : "state.loading")}
            </Text>
          )}
        </>
      )}
      <Link href={DOCUMENTS} className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "vault.all")}
      </Link>
    </main>
  );
}

function Details({ document }: { document: StoredDocument }) {
  const { moment } = useDates();
  const { state, isPartial } = readingOf(document);
  const kind = kindOf(document);
  return (
    <>
      <Card className="mt-6">
        <dl className="space-y-3">
          {kind ? <Known name="vault.kind">{kind}</Known> : null}
          <Known name="vault.size">{fileOf(document)}</Known>
          <Known name="vault.uploadedOn">{moment(document.createdAt)}</Known>
          <Known name="vault.text">
            {state}
            {isPartial ? <span className="block">{t("en", "vault.savedWhole")}</span> : null}
          </Known>
          {isSensitive(document) ? (
            <Known name="record.isSensitive">{t("en", "record.isSensitive.yes")}</Known>
          ) : null}
        </dl>
      </Card>
      <OpenFile id={document.id} />
    </>
  );
}

function Known({ name, children }: { name: CopyKey; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-600">{t("en", name)}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** The file is at the storage service, whose address works only for a few minutes. */
function OpenFile({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  async function onOpen() {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    setAddress(null);
    try {
      const { url } = await api.documentLink(id);
      if (url) openInNewTab(url);
      else setError(t("en", "vault.noStorage"));
      setAddress(url);
    } catch (err) {
      setError(
        isNotFound(err) ? t("en", "vault.gone") : whyFailed(err, t("en", "vault.openFailed")),
      );
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  return (
    <div ref={area} className="mt-4">
      <button type="button" disabled={busy} onClick={() => void onOpen()} className={MAIN_BUTTON}>
        {t("en", busy ? "vault.opening" : "vault.open")}
      </button>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-3 text-sm">
          {error}
        </Text>
      ) : null}
      {address ? (
        // For a browser that lets nothing open by itself.
        <p role="status">
          <a
            // eslint-disable-next-line no-restricted-syntax -- not a page of ours
            href={address}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex min-h-11 items-center text-sm underline"
          >
            {t("en", "vault.openHere")}
          </a>
        </p>
      ) : null}
    </div>
  );
}

function openInNewTab(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.click();
}
