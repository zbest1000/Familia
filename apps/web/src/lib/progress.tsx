import { type CopyKey, t } from "@familia/copy";
import { Text } from "@familia/ui-web";

/** Where someone is in a stage of several screens. The bars only repeat the words. */
export function Progress({ stage, step, of }: { stage: CopyKey; step: number; of: number }) {
  return (
    <div className="mb-4">
      <Text emphasis="secondary" className="text-sm">
        {t("en", "progress.step", { stage: t("en", stage), step, of })}
      </Text>
      <div aria-hidden="true" className="mt-2 flex gap-1">
        {Array.from({ length: of }, (_, i) => (
          <span
            key={i}
            className={`h-1 flex-1 rounded-full ${i < step ? "bg-zinc-900" : "bg-zinc-200"}`}
          />
        ))}
      </div>
    </div>
  );
}
