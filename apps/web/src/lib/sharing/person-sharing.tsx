"use client";

import { t } from "@familia/copy";
import { sharedWith, type SharingChoices } from "@familia/domain";
import { haveItemsChanged, isNotFound, type FamilyPerson } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_BUTTON } from "@/lib/buttons";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { KindsForm } from "@/lib/sharing/kinds-form";
import { SharedKinds } from "@/lib/sharing/shared-kinds";
import { kindsInWords } from "@/lib/sharing/words";

/** What one person gets: their own choice, or else what a family gets. */
export function PersonSharingCard({
  person,
  choices,
  onDone,
}: {
  person: FamilyPerson;
  choices: SharingChoices;
  /** What was done, or else why not. */
  onDone: (done: string | null, problem?: string) => void;
}) {
  const { userId, firstName: name } = person;
  const [choosing, setChoosing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const own = choices.people.find((one) => one.userId === userId);
  const now = sharedWith(userId, choices);
  const kinds = [...now.kinds, ...now.someOf];

  /** Null if it is done. */
  async function save(setting: Parameters<typeof api.shareWithPerson>[1]): Promise<string | null> {
    try {
      await api.shareWithPerson(userId, setting);
    } catch (err) {
      if (await haveItemsChanged(err)) return t("en", "sharing.form.changed");
      if (!isNotFound(err)) throw err;
      onDone(null, t("en", "sharing.person.gone", { name }));
      return null;
    }
    onDone(t("en", "sharing.saved"));
    return null;
  }

  return (
    <Card className="break-words">
      <div ref={area} className="flex flex-col items-start gap-3 [&>*]:max-w-full">
        <Heading level={3} className="!text-lg">
          {fullName(person)}
        </Heading>
        {choosing ? (
          <KindsForm
            title={t("en", "sharing.person.changeFor", { name })}
            about={t("en", "sharing.people.about")}
            // From the family's, so that nothing is lost by a small change for one person.
            saved={own ?? { kinds: now.kinds, notes: now.notes, items: [] }}
            sensitiveFor={name}
            onSave={async (choice) => {
              const problem = await save(choice);
              if (!problem) setChoosing(false);
              return problem;
            }}
            onCancel={() => {
              setChoosing(false);
              refocus();
            }}
          />
        ) : (
          <>
            <div className="text-sm">
              <Text>
                {kinds.length > 0
                  ? `${t("en", "sharing.person.sees", { name, kinds: kindsInWords(now) })} ${t(
                      "en",
                      now.notes ? "sharing.withNotes" : "sharing.withoutNotes",
                    )}`
                  : t("en", "sharing.person.nothing", { name })}
              </Text>
              {now.from === "nothing" ? null : (
                <Text emphasis="secondary">
                  {t("en", own ? "sharing.person.own" : "sharing.person.family", { name })}
                </Text>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                data-focus
                aria-label={t("en", "sharing.person.changeFor", { name })}
                onClick={() => {
                  setPreviewing(false);
                  setChoosing(true);
                  refocus();
                }}
                className={SECOND_BUTTON}
              >
                {t("en", "sharing.person.change")}
              </button>
              {kinds.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={previewing}
                  aria-label={
                    previewing ? t("en", "sharing.person.previewHideFor", { name }) : undefined
                  }
                  onClick={() => setPreviewing(!previewing)}
                  className={SECOND_BUTTON}
                >
                  {previewing
                    ? t("en", "sharing.person.previewHide")
                    : t("en", "sharing.person.preview", { name })}
                </button>
              ) : null}
            </div>
            {previewing && kinds.length > 0 ? (
              <SharedKinds
                // What is open may not be shared any more.
                key={JSON.stringify(now)}
                kinds={kinds}
                load={(kind) => api.previewShared(userId, kind)}
                gone={t("en", "shared.gonePreview", { name })}
              />
            ) : null}
            {own ? (
              <AskFirst
                open={t("en", "sharing.person.asFamily")}
                label={`${t("en", "sharing.person.asFamily")}: ${name}`}
                title={t("en", "sharing.person.asFamily.title", { name })}
                yes={t("en", "sharing.person.asFamily.yes")}
                no={t("en", "action.cancel")}
                failed={t("en", "sharing.form.failed")}
                onYes={() => save(null)}
              >
                <Text className="text-sm">{t("en", "sharing.person.asFamily.does", { name })}</Text>
              </AskFirst>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}
