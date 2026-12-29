import { t } from "@familia/copy";
import { isSensitive, type RecordKind } from "@familia/domain";
import { draftKey, label, type RecordDraft, type SavedRecord } from "@familia/records";

import { useDrafts } from "../lib/drafts";
import { Empty, WhenLoaded } from "../ui";

import { Cover } from "./Cover";
import { RecordForm } from "./RecordForm";
import { useDates } from "./use-dates";
import { useRecord } from "./use-record";
import { useShown } from "./use-shown";

import type { Saved } from "./use-record-form";

type Props = {
  kind: RecordKind;
  id: string;
  onSaved: (saved: Saved) => void;
  onOpen: (id: string) => void;
  onDiscarded: () => void;
};

/** Loads a saved record, and has a form for it as long as there is anything to change. */
export function EditRecord(props: Props) {
  const { kind, id } = props;
  const loaded = useRecord(kind, id);
  const typed = useDrafts().all.get(draftKey(kind, id))?.values as RecordDraft | undefined;
  return (
    <WhenLoaded of={loaded}>
      {(found) =>
        found.record || typed ? (
          <Covered
            {...props}
            record={found.record}
            isHidden={found.record ? isSensitive(found.record) : Boolean(typed?.base.sensitive)}
          />
        ) : (
          <Empty text={t("en", found.isKnown ? "record.gone" : "record.notFound")} />
        )
      }
    </WhenLoaded>
  );
}

/**
 * They come from the record itself, where they have pressed Show, or from what they typed just
 * now. So the form is there at once, but not any more after they left the app.
 */
function Covered({
  record,
  isHidden,
  ...props
}: Props & { record: SavedRecord | null; isHidden: boolean }) {
  const { day } = useDates();
  const { isShown, show } = useShown(isHidden, { atFirst: true });
  if (isShown) return <RecordForm {...props} loaded={record} />;
  return (
    <Cover
      title={label(props.kind, "sensitive")}
      about="phone.records.hidden"
      addedOn={record && day(record.createdAt)}
      onShow={show}
    />
  );
}
