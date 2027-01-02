import { t } from "@familia/copy";

import { api } from "../../lib/api";
import { orNotManager, whyNoFamily, type Truth } from "../../lib/family/family";
import { useGo } from "../../navigation/go";
import { LinkWithCode } from "../LinkWithCode";

import type { Word } from "./parts";
import type { FamilyLink } from "@familia/sdk";

const MAKE_FAILED = t("en", "family.link.makeFailed");

/** The link and its code, for whoever manages the family. */
export function InviteWithLink({
  familyId,
  link,
  isMain,
  onDone,
  whyMissing,
}: {
  familyId: string;
  /** The one that works now. */
  link: FamilyLink | null;
  /** Whether nothing else on the page is what it is for. */
  isMain: boolean;
  onDone: (said: Omit<Word, "count">) => Promise<void>;
  whyMissing: (err: unknown, truth: Truth) => Promise<string | null>;
}) {
  const go = useGo();
  const orGone = (err: unknown) =>
    whyMissing(
      err,
      orNotManager(() => MAKE_FAILED),
    );

  return (
    <LinkWithCode
      words="family.link"
      link={link}
      isMain={isMain}
      onBig={() => go.to("FamilyCode", { id: familyId })}
      onNotShared={(problem) => onDone({ problem })}
      onMake={async () => {
        try {
          await api.createFamilyLink(familyId);
          await onDone({ done: t("en", "family.link.made") });
        } catch (err) {
          await onDone({ problem: await orGone(err).catch(() => whyNoFamily(err, MAKE_FAILED)) });
        }
      }}
      onReplace={async () => {
        try {
          await api.createFamilyLink(familyId);
        } catch (err) {
          return onDone({ problem: await orGone(err) });
        }
        return onDone({ done: t("en", "family.link.replaced") });
      }}
      onEnd={async () => {
        try {
          await api.endFamilyLink(familyId);
        } catch (err) {
          // It may be off already, from another device.
          const isOff = t("en", "family.link.ended");
          const why = await whyMissing(
            err,
            orNotManager((now) => (now.link ? t("en", "family.link.endFailed") : isOff)),
          );
          return onDone(why === isOff ? { done: why } : { problem: why });
        }
        return onDone({ done: t("en", "family.link.ended") });
      }}
    />
  );
}
