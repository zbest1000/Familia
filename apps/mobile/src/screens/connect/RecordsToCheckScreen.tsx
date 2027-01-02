import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { label, nameOf } from "@familia/records";

import { api } from "../../lib/api";
import { inOneLine } from "../../lib/one-line";
import { useGo } from "../../navigation/go";
import { Empty, Row, Rows, Screen, Text, useLoad, WhenLoaded } from "../../ui";

import type { RecordToCheck } from "@familia/sdk";

/** What came from other systems and waits for a yes. There is no yes to all of it at once. */
export function RecordsToCheckScreen() {
  const loaded = useLoad(() => api.listRecordsToCheck(), t("en", "connect.loadFailed"));
  return (
    <Screen intro={t("en", "connect.check.intro")} refresh={loaded.refresh}>
      <WhenLoaded of={loaded}>
        {({ items, total }) =>
          items.length === 0 ? (
            <Empty kind="done" text={t("en", "connect.check.none")} />
          ) : (
            <>
              <Rows>
                {items.map((item) => (
                  <One key={item.record.id} item={item} />
                ))}
              </Rows>
              {total > items.length ? (
                <Text emphasis="secondary">{t("en", "connect.check.more")}</Text>
              ) : null}
            </>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** Of a sensitive one, only what kind it is, as in every list. */
function One({ item: { kind, record, system, hasDoubts } }: { item: RecordToCheck }) {
  const go = useGo();
  const isHidden = isSensitive(record);
  return (
    <Row
      kind={isHidden ? "covered" : kind}
      title={isHidden ? t("en", label(kind, "sensitive")) : nameOf(kind, record)}
      note={inOneLine([
        // The name of a sensitive one says its kind already.
        ...(isHidden ? [] : [t("en", label(kind, "one"))]),
        ...(system ? [t("en", "connect.check.from", { name: system })] : []),
        ...(hasDoubts ? [t("en", "connect.check.needsLook")] : []),
      ])}
      onPress={() => go.to("RecordToCheck", { kind, id: record.id })}
    />
  );
}
