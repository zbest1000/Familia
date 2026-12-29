"use client";

import { type CopyKey, t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useCallback, useEffect, useId, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { LoadFailed } from "@/lib/load-failed";
import { Tick } from "@/lib/sharing/tick";
import { kindInWords, known } from "@/lib/sharing/words";

import type { SensitiveToShare, SharedItem } from "@familia/domain";

const isSame = (one: SharedItem, other: SharedItem) =>
  one.kind === other.kind && one.id === other.id;

/**
 * The person's own sensitive records, to be chosen one by one for one person. They are asked for
 * and shown only when opened, because someone else may be looking at the screen.
 */
export function SensitiveItems({
  name,
  chosen,
  onChange,
}: {
  name: string;
  chosen: SharedItem[];
  onChange: (items: SharedItem[]) => void;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <Text id={id} className="font-medium">
        {t("en", "sharing.form.sensitive")}
      </Text>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "sharing.form.sensitive.about", { name })}
      </Text>
      {/* Also while it is closed, so that nothing is shared without a word about it. */}
      {chosen.length > 0 ? (
        <Text className="text-sm font-medium">
          {t("en", "sharing.form.sensitive.count", { count: chosen.length })}
        </Text>
      ) : null}
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={`self-start ${SECOND_BUTTON}`}
      >
        {t("en", isOpen ? "sharing.form.sensitive.hide" : "sharing.form.sensitive.show")}
      </button>
      {isOpen ? <Items chosen={chosen} onChange={onChange} /> : null}
    </section>
  );
}

function Items({
  chosen,
  onChange,
}: {
  chosen: SharedItem[];
  onChange: (items: SharedItem[]) => void;
}) {
  const { locale } = useDates();
  const [items, setItems] = useState<SensitiveToShare[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setItems(await api.sensitiveToShare());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (failed) {
    return (
      <LoadFailed message={t("en", "sharing.form.sensitive.failed")} onRetry={() => void load()} />
    );
  }
  if (!items) {
    return (
      <Text emphasis="secondary" className="text-sm">
        {t("en", "state.loading")}
      </Text>
    );
  }
  if (items.length === 0) {
    return <Text className="text-sm">{t("en", "sharing.form.sensitive.none")}</Text>;
  }
  return (
    <ul className="rounded-md border border-ink-300 px-3 py-1">
      {items.map(({ kind, id, name, visitType, date }) => {
        const item = { kind, id };
        const type = visitType && t("en", `field.visitType.${visitType}` as CopyKey);
        const about = [type, name, known(locale, date)].filter(Boolean).join(" · ");
        return (
          <li key={`${kind}:${id}`}>
            <Tick
              label={
                <>
                  {kindInWords(kind)}: <strong>{about}</strong>
                </>
              }
              on={chosen.some((one) => isSame(one, item))}
              onChange={(on) =>
                onChange(on ? [...chosen, item] : chosen.filter((one) => !isSame(one, item)))
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
