import { allOf, marksOf } from "@familia/records";

import type { RecordKind, SavedRecord } from "@/lib/records/kinds";

export { allOf, marksOf };

export function Marks({ kind, record }: { kind: RecordKind; record: SavedRecord }) {
  const marks = marksOf(kind, record);
  return marks.length > 0 ? <span className="text-ink-600">{marks.join(" · ")}</span> : null;
}
