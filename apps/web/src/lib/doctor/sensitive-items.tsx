"use client";

import { type CopyKey, t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import { useId, useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";

import type { DoctorShareItem, DoctorShareSection } from "@familia/domain";

export const keyOf = ({ kind, id }: Pick<DoctorShareItem, "kind" | "id">) => `${kind} ${id}`;

/** Without its part, an item isn't shown, also if it was chosen. */
export const isShown = (item: DoctorShareItem, sections: DoctorShareSection[], chosen: string[]) =>
  chosen.includes(keyOf(item)) && !(item.section && !sections.includes(item.section));

/**
 * The sensitive items, to choose one by one. As for the PDF (lib/packet/sensitive-items): it is
 * closed until the person opens it, because it has their names, and nothing is chosen before.
 */
export function SensitiveItems({
  items,
  sections,
  chosen,
  onChange,
}: {
  items: DoctorShareItem[];
  sections: DoctorShareSection[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  const count = items.filter((item) => !isShown(item, sections, chosen)).length;
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <Heading level={2} id={id} className="!text-base">
        {t("en", "packet.sensitive")}
      </Heading>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "doctor.new.sensitive.about")}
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
        <ul id={`${id}-list`} className="divide-y divide-ink-200 rounded-md border border-ink-300">
          {items.map((item) => (
            <li key={keyOf(item)}>
              <Item
                item={item}
                withNotes={sections.includes("notes")}
                isOff={item.section !== null && !sections.includes(item.section)}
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
      <div aria-live="polite">
        {count > 0 ? (
          <Text className="text-sm font-medium">
            {count === 1
              ? t("en", "doctor.new.sensitive.leftOut.one")
              : t("en", "doctor.new.sensitive.leftOut.many", { count })}
          </Text>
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
  item: DoctorShareItem;
  withNotes: boolean;
  isOff: boolean;
  isChosen: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  const label = kind === "labResult" ? "results.one" : (`packet.item.${kind}` as CopyKey);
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
          {t("en", label)}: <strong>{name}</strong>
        </span>
      </label>
      <div id={id} className="pl-8 text-sm [overflow-wrap:anywhere]">
        <Text emphasis="secondary" className="text-sm">
          {isOff ? t("en", "doctor.new.sensitive.sectionOff") : details.join(" · ")}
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
