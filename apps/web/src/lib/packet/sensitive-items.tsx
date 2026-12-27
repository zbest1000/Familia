"use client";

import { type CopyKey, t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import { useId, useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";

import type { PacketItem, PacketSection } from "@familia/domain";

export const keyOf = ({ kind, id }: Pick<PacketItem, "kind" | "id">) => `${kind} ${id}`;

/** Without its part of the PDF, an item isn't printed, also if it was chosen. */
export const isPrinted = (
  item: PacketItem,
  { left, chosen }: { left: PacketSection[]; chosen: string[] },
) => chosen.includes(keyOf(item)) && !(item.section && left.includes(item.section));

/**
 * The sensitive items, to choose one by one. This list is the only place outside of a record's
 * own pages that has their names, because nobody can choose what they can't see. So it is
 * closed until the person opens it, and nothing is chosen before that.
 */
export function SensitiveItems({
  items,
  left,
  chosen,
  onChange,
}: {
  items: PacketItem[];
  /** The parts that were left out. */
  left: PacketSection[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  if (items.length === 0) {
    return (
      <section aria-labelledby={id}>
        <Heading level={2} id={id} className="!text-base">
          {t("en", "packet.sensitive")}
        </Heading>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "packet.sensitive.none")}
        </Text>
      </section>
    );
  }

  const missing = items.filter((item) => !isPrinted(item, { left, chosen }));
  const count = missing.length;
  const isAllergyMissing =
    !left.includes("allergies") && missing.some(({ kind }) => kind === "allergy");
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <Heading level={2} id={id} className="!text-base">
        {t("en", "packet.sensitive")}
      </Heading>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "packet.sensitive.about")}
      </Text>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? `${id}-list` : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={`self-start ${SECOND_BUTTON}`}
      >
        {t("en", isOpen ? "packet.sensitive.hide" : "packet.sensitive.show")}
      </button>
      {isOpen ? (
        <ul
          id={`${id}-list`}
          className="divide-y divide-zinc-200 rounded-md border border-zinc-300"
        >
          {items.map((item) => (
            <li key={keyOf(item)}>
              <Item
                item={item}
                withNotes={!left.includes("notes")}
                isOff={item.section !== null && left.includes(item.section)}
                isChosen={chosen.includes(keyOf(item))}
                onChange={(on) =>
                  onChange(
                    on ? [...chosen, keyOf(item)] : chosen.filter((other) => other !== keyOf(item)),
                  )
                }
              />
            </li>
          ))}
        </ul>
      ) : null}
      {/* Always there, so that a screen reader says what comes into it. */}
      <div aria-live="polite" className="flex flex-col gap-1">
        {count > 0 ? (
          <Text className="text-sm font-medium">
            {count === 1
              ? t("en", "packet.sensitive.leftOut.one")
              : t("en", "packet.sensitive.leftOut.many", { count })}
          </Text>
        ) : null}
        {isAllergyMissing ? (
          <Text className="text-sm">{t("en", "packet.sensitive.allergyLeftOut")}</Text>
        ) : null}
      </div>
    </section>
  );
}

function Item({
  item: { kind, name, details, notes },
  withNotes,
  isOff,
  isChosen,
  onChange,
}: {
  item: PacketItem;
  withNotes: boolean;
  isOff: boolean;
  isChosen: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="px-3 py-2">
      <label className="flex min-h-11 items-center gap-3 py-1 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0"
          aria-describedby={id}
          disabled={isOff}
          checked={isChosen && !isOff}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {t("en", `packet.item.${kind}` as CopyKey)}: <strong>{name}</strong>
        </span>
      </label>
      <div id={id} className="pl-8 text-sm [overflow-wrap:anywhere]">
        <Text emphasis="secondary" className="text-sm">
          {isOff ? t("en", "packet.sensitive.sectionOff") : details.join(" · ")}
        </Text>
        {notes && withNotes && !isOff ? (
          <Text emphasis="secondary" className="whitespace-pre-line text-sm">
            {t("en", "pdf.labelled", { label: t("en", "pdf.field.notes"), value: notes })}
          </Text>
        ) : null}
      </div>
    </div>
  );
}
