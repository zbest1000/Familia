"use client";

import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { isNotFound, mayHaveWorked, type StoredDocument } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { DOCUMENTS, fileOf, kindOf, readingOf } from "@/lib/documents";
import { FolderHead } from "@/lib/folders";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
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
      <FolderHead kind="documents">
        <Heading level={1} className="[overflow-wrap:anywhere]">
          {loaded.is === "here" ? loaded.document.title : t("en", "vault.oneTitle")}
        </Heading>
      </FolderHead>
      {loaded.is === "here" ? (
        <Details
          document={loaded.document}
          onChange={(document) => setLoaded({ is: "here", document })}
        />
      ) : (
        <>
          {loaded.is === "failed" ? (
            <LoadFailed className="mt-6" message={t("en", "vault.oneLoadFailed")} onRetry={retry} />
          ) : (
            <Text emphasis="secondary" className="mt-4">
              {t("en", loaded.is === "gone" ? "vault.notFound" : "state.loading")}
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

function Details({
  document,
  onChange,
}: {
  document: StoredDocument;
  onChange: (document: StoredDocument) => void;
}) {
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
      <Sensitivity document={document} onChange={onChange} />
    </>
  );
}

function Known({ name, children }: { name: CopyKey; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ink-600">{t("en", name)}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** Whether lists hide its title. One about mental health is always sensitive. */
function Sensitivity({
  document: about,
  onChange,
}: {
  document: StoredDocument;
  onChange: (document: StoredDocument) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { id, sensitivity } = about;
  const isHidden = isSensitive(about);

  async function onSwitch() {
    const opener = document.activeElement;
    setBusy(true);
    setSaid(null);
    setError(null);
    const wasOnline = navigator.onLine;
    try {
      onChange(await api.setDocumentSensitivity(id, isHidden ? "standard" : "sensitive"));
      setSaid(t("en", isHidden ? "vault.shown" : "vault.hidden"));
    } catch (err) {
      setError(
        isNotFound(err)
          ? t("en", "vault.gone")
          : wasOnline && mayHaveWorked(err)
            ? t("en", "vault.switchUnsure")
            : whyFailed(err, t("en", "vault.switchFailed")),
      );
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  if (sensitivity === "highly_sensitive") {
    return (
      <Text emphasis="secondary" className="mt-4 text-sm">
        {t("en", "sensitive.always")}
      </Text>
    );
  }
  return (
    <div ref={area} className="mt-4">
      <button
        type="button"
        disabled={busy}
        onClick={() => void onSwitch()}
        className={`${SECOND_BUTTON} bg-white`}
      >
        {t("en", isHidden ? "vault.show" : "vault.hide")}
      </button>
      <Said className="mt-3">{said}</Said>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-3 text-sm">
          {error}
        </Text>
      ) : null}
    </div>
  );
}

/** How long an address works. */
const LINK_MS = 5 * 60 * 1000;

/** How long it still works. If the clock here is wrong, it still never stays for longer. */
function timeLeft(expiresAt: string | null | undefined): number {
  const left = Date.parse(expiresAt ?? "") - Date.now();
  return left > 0 ? Math.min(left, LINK_MS) : LINK_MS;
}

/** The file is at the storage service, whose address works only for a few minutes. */
function OpenFile({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState<{ url: string; left: number } | null>(null);
  const [isOver, setOver] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!address) return;
    const timer = setTimeout(() => {
      const hadFocus = document.activeElement === link.current;
      setAddress(null);
      setOver(true);
      if (hadFocus) refocus();
    }, address.left);
    return () => clearTimeout(timer);
  }, [address, refocus]);

  async function onOpen() {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    setAddress(null);
    setOver(false);
    try {
      const { url, expiresAt } = await api.documentLink(id);
      if (url) openInNewTab(url);
      else setError(t("en", "vault.noStorage"));
      setAddress(url ? { url, left: timeLeft(expiresAt) } : null);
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
      <button
        type="button"
        data-focus
        disabled={busy}
        onClick={() => void onOpen()}
        className={MAIN_BUTTON}
      >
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
            ref={link}
            // eslint-disable-next-line no-restricted-syntax -- not a page of ours
            href={address.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex min-h-11 items-center text-sm underline"
          >
            {t("en", "vault.openHere")}
          </a>
        </p>
      ) : null}
      {isOver ? (
        <Text role="status" emphasis="secondary" className="mt-3 text-sm">
          {t("en", "vault.linkOver")}
        </Text>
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
