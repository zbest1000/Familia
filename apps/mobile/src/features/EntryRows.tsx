import { t } from "@familia/copy";

import { useGo } from "../navigation/go";
import { Row, Rows } from "../ui/Row";

import type { Entry } from ".";

/** The rows of a list. `noteOf` says something else than what is there, such as how many. */
export function EntryRows({
  entries,
  noteOf,
}: {
  entries: Entry[];
  noteOf?: (entry: Entry) => string | undefined;
}) {
  const go = useGo();
  return (
    <Rows>
      {entries.map((entry) => {
        const { key, title, about, kind, opens } = entry;
        return (
          <Row
            key={key}
            title={t("en", title)}
            note={noteOf ? noteOf(entry) : about && t("en", about)}
            kind={kind}
            opensWebsite={"page" in opens}
            onPress={() => go.open(entry)}
          />
        );
      })}
    </Rows>
  );
}
