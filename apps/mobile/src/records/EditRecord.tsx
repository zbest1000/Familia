import { t } from "@familia/copy";
import { draftKey } from "@familia/records";

import { useDrafts } from "../lib/drafts";
import { Empty, WhenLoaded } from "../ui";

import { RecordForm } from "./RecordForm";
import { useRecord } from "./use-record";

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

/** Loads a saved record, and has a form for it as long as there is anything to change. */
export function EditRecord(props: Props) {
  const { kind, id } = props;
  const loaded = useRecord(kind, id);
  const typed = useDrafts().all.get(draftKey(kind, id))?.values;
  return (
    <WhenLoaded of={loaded}>
      {(found) =>
        found.record || typed !== undefined ? (
          <RecordForm {...props} loaded={found.record} />
        ) : (
          <Empty text={t("en", found.isKnown ? "record.gone" : "record.notFound")} />
        )
      }
    </WhenLoaded>
  );
}
