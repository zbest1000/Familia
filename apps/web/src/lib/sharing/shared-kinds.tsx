"use client";

import { t } from "@familia/copy";
import { cardInWords, kindInWords, recordsInWords, type Shown } from "@familia/records";
import { isNotFound } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useInOrder } from "@/lib/in-order";
import { LoadFailed } from "@/lib/load-failed";

import type { SharedContents, SharedKind } from "@familia/domain";

type Load = (kind: SharedKind) => Promise<SharedContents>;

/**
 * Records that someone shares, to be read only. Each kind is asked for when it is opened, never
 * before, because each time is in the log of whoever shares it.
 */
export function SharedKinds({
  kinds,
  load,
  gone,
}: {
  kinds: SharedKind[];
  load: Load;
  /** What to say if it isn't shared, or not any more. */
  gone: string;
}) {
  return (
    <ul className="w-full divide-y divide-ink-200 rounded-md border border-ink-300">
      {kinds.map((kind) => (
        <li key={kind} className="px-2 py-2">
          <Kind kind={kind} load={load} gone={gone} />
        </li>
      ))}
    </ul>
  );
}

function Kind({ kind, load, gone }: { kind: SharedKind; load: Load; gone: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [contents, setContents] = useState<SharedContents | "gone" | "failed" | null>(null);
  const ask = useInOrder();
  const name = kindInWords(kind);

  async function open() {
    const isNewest = ask();
    setIsOpen(true);
    // Never what it was before: it may have been taken back.
    setContents(null);
    try {
      const found = await load(kind);
      if (isNewest()) setContents(found);
    } catch (err) {
      if (isNewest()) setContents(isNotFound(err) ? "gone" : "failed");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Text className="min-w-0 break-words font-medium">{name}</Text>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={t("en", isOpen ? "shared.hideKind" : "shared.showKind", { kind: name })}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setContents(null);
            } else void open();
          }}
          className={`!px-3 text-sm ${SECOND_BUTTON}`}
        >
          {t("en", isOpen ? "shared.hide" : "shared.show")}
        </button>
      </div>
      {isOpen ? (
        <div className="py-2" aria-live="polite">
          {contents === null ? (
            <Text emphasis="secondary" className="text-sm">
              {t("en", "state.loading")}
            </Text>
          ) : contents === "gone" ? (
            <Text className="text-sm">{gone}</Text>
          ) : contents === "failed" ? (
            <LoadFailed message={t("en", "shared.loadFailed")} onRetry={() => void open()} />
          ) : (
            <Contents contents={contents} />
          )}
        </div>
      ) : null}
    </>
  );
}

function Contents({ contents }: { contents: SharedContents }) {
  const dates = useDates();
  if (contents.kind === "emergency_card") {
    const parts = contents.records.flatMap(cardInWords);
    if (parts.length === 0) return <Nothing />;
    return parts.map(({ title, items }) => (
      <section key={title} aria-label={title} className="mb-3">
        <Text emphasis="secondary" className="text-sm font-semibold">
          {title}
        </Text>
        <Lines items={items} />
      </section>
    ));
  }
  if (contents.records.length === 0) return <Nothing />;
  return (
    <>
      <Lines items={recordsInWords(contents, dates)} />
      {contents.more ? (
        <Text emphasis="secondary" className="mt-2 text-sm">
          {t("en", "shared.more", { count: contents.records.length })}
        </Text>
      ) : null}
    </>
  );
}

/** Never that there are none: a reader can't know what was left out. */
const Nothing = () => <Text className="text-sm">{t("en", "shared.empty")}</Text>;

const Lines = ({ items }: { items: Shown[] }) => (
  <ul className="flex flex-col gap-3">
    {items.map(({ name, tag, details, marks }, i) => (
      <li key={i} className="[overflow-wrap:anywhere]">
        <strong className="block font-medium">{name}</strong>
        {tag ? <strong className="block text-sm font-semibold">{tag}</strong> : null}
        {details.map((line, n) => (
          <span key={n} className="block whitespace-pre-line text-sm text-ink-600">
            {line}
          </span>
        ))}
        {marks.length > 0 ? (
          <span className="block text-xs text-ink-600">{marks.join(" · ")}</span>
        ) : null}
      </li>
    ))}
  </ul>
);
