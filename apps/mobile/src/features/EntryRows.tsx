import { t } from "@familia/copy";

import { useGo } from "../navigation/go";
import { Row, Rows } from "../ui/Row";

import type { Entry } from ".";

/** The rows of a list, with what each is only where its name doesn't say it. `countOf`: how many. */
export function EntryRows({
  entries,
  countOf,
}: {
  entries: Entry[];
  countOf?: (entry: Entry) => string | undefined;
}) {
  const go = useGo();
  return (
    <Rows>
      {entries.map((entry) => {
        const { key, title, about, explains, kind, opens } = entry;
        return (
          <Row
            key={key}
            title={t("en", title)}
            note={explains && about ? t("en", about) : undefined}
            value={countOf?.(entry)}
            isCount
            kind={kind}
            opensWebsite={"page" in opens}
            onPress={() => go.open(entry)}
          />
        );
      })}
    </Rows>
  );
}
