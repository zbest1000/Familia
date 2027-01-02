"use client";

import { t } from "@familia/copy";
import { isSameChoice, notIncluded, type SharedKind, type SharingChoices } from "@familia/domain";
import { inOneList, kindsInWords } from "@familia/records";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { KindsForm } from "@/lib/sharing/kinds-form";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { FamilyPerson } from "@familia/sdk";

type Choice = SharingChoices["families"][number];

const namesOf = (people: FamilyPerson[]) => inOneList(people.map(fullName));

/** What everyone in one family gets, unless something else was chosen for them. */
export function FamilySharing({
  family,
  members,
  choice,
  isOld,
  onDone,
  onUnsure,
}: {
  family: { id: string; name: string };
  /** The others in it whom this person can share with. */
  members: FamilyPerson[];
  choice: Choice | undefined;
  /** It is being loaded again, so nothing starts from it. */
  isOld: boolean;
  /** What was done, or else why not. */
  onDone: (done: string | null, problem?: string) => void;
  /** An answer was lost: loads how it is, and says `why` unless a form does. */
  onUnsure: (why?: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const isShared = choice !== undefined && choice.kinds.length > 0;
  const missing = notIncluded(members, choice);
  const included = members.filter((one) => !missing.includes(one));

  /** It names whom it is for, so that someone who joins at this moment is not among them. */
  const save = (kinds: SharedKind[], notes: boolean, people: FamilyPerson[]) =>
    api.shareWithFamily({
      ...{ familyId: family.id, kinds, notes },
      people: people.map(({ userId }) => userId),
    });

  async function include() {
    if (!choice) return;
    setBusy(true);
    const wasOnline = navigator.onLine;
    try {
      // They may have taken something back elsewhere. To send what is on the page would share it again.
      const now = (await api.sharingChoices()).families.find(
        ({ familyId }) => familyId === family.id,
      );
      if (!isSameChoice(choice, now)) {
        setBusy(false);
        return onDone(null, t("en", "sharing.family.changedMeanwhile"));
      }
    } catch (err) {
      setBusy(false);
      const failed = t("en", "sharing.form.failed");
      return onDone(null, whyNotSurelySaved(err, { wasOnline, failed, unsure: failed }));
    }
    try {
      await save(choice.kinds, choice.notes, members);
      onDone(t("en", "sharing.family.included.done", { names: namesOf(missing) }));
    } catch (err) {
      const [failed, unsure] = [t("en", "sharing.form.failed"), t("en", "sharing.unsure")];
      const why = whyNotSurelySaved(err, { wasOnline, failed, unsure });
      if (why === unsure) onUnsure(why);
      else onDone(null, why);
    }
    return setBusy(false);
  }

  return (
    <Card className="break-words">
      <div ref={area} className="flex flex-col items-start gap-3 [&>*]:max-w-full">
        <Heading level={3} className="!text-lg">
          {family.name}
        </Heading>
        {choosing ? (
          <KindsForm
            title={t("en", "sharing.family.formFor", { name: family.name })}
            about={t("en", "sharing.family.who", { names: namesOf(members) })}
            saved={choice ? { ...choice, items: [] } : null}
            sensitiveFor={null}
            onSave={async ({ kinds, notes }) => {
              await save(kinds, notes, members);
              setChoosing(false);
              onDone(t("en", "sharing.saved"));
            }}
            onUnsure={onUnsure}
            onCancel={() => {
              setChoosing(false);
              refocus();
            }}
          />
        ) : (
          <>
            <div className="text-sm">
              <Text>
                {isShared
                  ? `${t("en", "sharing.family.sees", {
                      kinds: kindsInWords({ kinds: choice.kinds, someOf: [] }),
                    })} ${t("en", choice.notes ? "sharing.withNotes" : "sharing.withoutNotes")}`
                  : t("en", "sharing.family.nothing")}
              </Text>
              {isShared && members.length > 0 ? (
                <Text>
                  {included.length > 0
                    ? t("en", "sharing.family.included", { names: namesOf(included) })
                    : t("en", "sharing.family.nobody")}{" "}
                  {t("en", "sharing.family.exceptions")}
                </Text>
              ) : null}
            </div>
            {isShared && missing.length > 0 ? (
              <>
                <Text className="text-sm">
                  {t("en", "sharing.family.new", { names: namesOf(missing) })}
                </Text>
                <button
                  type="button"
                  disabled={busy || isOld}
                  onClick={() => void include()}
                  className={SECOND_BUTTON}
                >
                  {t("en", "sharing.family.include", { names: namesOf(missing) })}
                </button>
              </>
            ) : null}
            {members.length > 0 ? (
              <button
                type="button"
                data-focus
                disabled={isOld}
                aria-label={t("en", "sharing.family.changeFor", { name: family.name })}
                onClick={() => {
                  setChoosing(true);
                  refocus();
                }}
                className={SECOND_BUTTON}
              >
                {t("en", "sharing.family.change")}
              </button>
            ) : (
              <Text emphasis="secondary" className="text-sm">
                {t("en", "sharing.family.nobodyYet")}
              </Text>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
