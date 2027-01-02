import { t, type CopyKey } from "@familia/copy";
import { kindInWords, known } from "@familia/records";
import { useRef, useState } from "react";

import { api } from "../../../lib/api";
import { useDates } from "../../../lib/me/dates";
import { inOneLine } from "../../../lib/one-line";
import { useWhenHidden } from "../../../lib/use-when-hidden";
import { Button, Checkbox, Fold, Loading, LoadFailed, Text } from "../../../ui";

import type { SensitiveToShare, SharedItem } from "@familia/domain";

export const isSameItem = (one: SharedItem, other: SharedItem) =>
  one.kind === other.kind && one.id === other.id;

/**
 * Their own sensitive records, to be chosen one by one for one person. The list is asked for only
 * when they press, because the activity log keeps that, and someone may be looking over their
 * shoulder. It is gone again once the app is not in front.
 */
export function SensitiveItems({
  name,
  chosen,
  onChange,
  disabled,
}: {
  name: string;
  chosen: SharedItem[];
  onChange: (items: SharedItem[]) => void;
  disabled: boolean;
}) {
  const { locale } = useDates();
  const [list, setList] = useState<SensitiveToShare[] | "loading" | "failed" | null>(null);
  const asked = useRef(0);

  function hide() {
    asked.current++;
    setList(null);
  }
  useWhenHidden(hide);

  async function show() {
    const mine = ++asked.current;
    setList("loading");
    const answer = await api.sensitiveToShare().catch(() => "failed" as const);
    if (mine === asked.current) setList(answer);
  }

  const title = t("en", "sharing.form.sensitive");
  return (
    <Fold
      title={title}
      // Also while it is closed, so that nothing is shared without a word about it.
      state={
        chosen.length > 0
          ? t("en", "sharing.form.sensitive.count", { count: chosen.length })
          : undefined
      }
      onOpen={(isOpen) => {
        if (!isOpen) hide();
      }}
    >
      <Text>{t("en", "sharing.form.sensitive.about", { name })}</Text>
      {list === null ? (
        <Button
          look="second"
          label={t("en", "sharing.form.sensitive.show")}
          onPress={() => void show()}
        />
      ) : list === "loading" ? (
        <Loading bare />
      ) : list === "failed" ? (
        <LoadFailed
          message={t("en", "sharing.form.sensitive.failed")}
          onRetry={() => void show()}
        />
      ) : (
        <>
          {list.length === 0 ? <Text>{t("en", "sharing.form.sensitive.none")}</Text> : null}
          {list.map(({ kind, id, name: what, visitType, date }) => {
            const item = { kind, id };
            const type = visitType && t("en", `field.visitType.${visitType}` as CopyKey);
            const about = `${kindInWords(kind)}: ${[type, what, known(locale, date)].filter(Boolean).join(" · ")}`;
            return (
              <Checkbox
                key={`${kind}:${id}`}
                label={inOneLine([about])}
                accessibilityLabel={about}
                isOn={chosen.some((one) => isSameItem(one, item))}
                onChange={(isOn) =>
                  onChange(
                    isOn ? [...chosen, item] : chosen.filter((one) => !isSameItem(one, item)),
                  )
                }
                disabled={disabled}
              />
            );
          })}
          <Button look="quiet" label={t("en", "sharing.form.sensitive.hide")} onPress={hide} />
        </>
      )}
    </Fold>
  );
}
