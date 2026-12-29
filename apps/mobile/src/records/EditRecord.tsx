import { t, type CopyKey } from "@familia/copy";
import { draftKey, label } from "@familia/records";

import { useDrafts } from "../lib/drafts";
import { Empty, Screen, WhenLoaded } from "../ui";

import { RecordForm } from "./RecordForm";
import { useRecord, type Found } from "./use-record";

import type { Saved } from "./use-record-form";
import type { RecordKind } from "@familia/domain";

type Props = {
  kind: RecordKind;
  id: string;
  onSaved: (saved: Saved) => void;
  onOpen: (id: string) => void;
  onDiscarded: () => void;
  isFromForm?: boolean;
};

/** Loads a saved record, and is the page with its form as long as there is anything to change. */
export function EditRecord(props: Props) {
  const { kind, id } = props;
  const loaded = useRecord(kind, id);
  const typed = useDrafts().all.get(draftKey(kind, id))?.values;
  const found = loaded.data;
  if (found && (found.record || typed !== undefined)) {
    return (
      <RecordForm
        {...props}
        loaded={found.record}
        // Only what it says if it could not be loaded again.
        above={<WhenLoaded of={loaded}>{() => null}</WhenLoaded>}
      />
    );
  }
  return (
    <Screen head="compact" title={t("en", label(kind, "edit"))}>
      <WhenLoaded of={loaded}>{(now) => <Empty text={t("en", goneText(now))} />}</WhenLoaded>
    </Screen>
  );
}

/** Only if it was here before, we know that it was removed. */
export const goneText = (found: Found): CopyKey =>
  found.record === null && found.isKnown ? "record.gone" : "record.notFound";
