import { t } from "@familia/copy";
import { itemKey, itemKindInWords } from "@familia/records";
import { useState } from "react";
import { View } from "react-native";

import { useWhenHidden } from "../../lib/use-when-hidden";
import { Checkbox, Fold, Text } from "../../ui";

import { styles } from "./parts";

import type { DoctorShareItem, PacketItem } from "@familia/domain";

type Item = PacketItem | DoctorShareItem;

/**
 * The sensitive ones, to choose one by one, for the PDF or for a doctor's page. Outside of a record's own
 * page, only this list has their names, because nobody can choose what they can't see. So it is closed
 * until they open it, and again once the page is not in front. Nothing is chosen beforehand.
 */
export function SensitiveChoices<T extends Item>({
  items,
  about,
  isOff,
  offText,
  withNotes,
  chosen,
  onChange,
  disabled,
}: {
  items: T[];
  about: string;
  /** Its part is left out, so it can't be chosen. */
  isOff: (item: T) => boolean;
  offText: string;
  /** Whether their notes go with them. */
  withNotes: boolean;
  /** As `itemKey`. */
  chosen: string[];
  onChange: (chosen: string[]) => void;
  disabled: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  useWhenHidden(() => setOpen(false));
  return (
    <Fold title={t("en", "packet.sensitive")} isOpen={isOpen} onOpen={setOpen}>
      <View style={styles.part}>
        <Text>{about}</Text>
        {items.map((item) => {
          const key = itemKey(item);
          const off = isOff(item);
          const notes =
            item.notes && withNotes
              ? t("en", "pdf.labelled", { label: t("en", "pdf.field.notes"), value: item.notes })
              : null;
          return (
            <Checkbox
              key={key}
              label={`${itemKindInWords(item.kind)}: ${item.name}`}
              note={off ? offText : [item.details.join(" · "), notes].filter(Boolean).join("\n")}
              isOn={chosen.includes(key) && !off}
              onChange={(isOn) =>
                onChange(isOn ? [...chosen, key] : chosen.filter((other) => other !== key))
              }
              disabled={disabled || off}
            />
          );
        })}
      </View>
    </Fold>
  );
}
