"use client";

import { t } from "@familia/copy";
import { notesIn, type PersonSharing, sharedWith, type SharingChoices } from "@familia/domain";
import { isNotFound, type FamilyPerson } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_BUTTON } from "@/lib/buttons";
import { fullName } from "@/lib/names";
import { useRefocus } from "@/lib/refocus";
import { KindsForm } from "@/lib/sharing/kinds-form";
import { SharedKinds } from "@/lib/sharing/shared-kinds";
import { kindsInWords, notesInWords } from "@/lib/sharing/words";
import { whyNotSurelySaved } from "@/lib/why-failed";

/** What one person gets: their own choice, or else what a family gets. */
export function PersonSharingCard({
  person,
  choices,
  isOld,
  onDone,
  onUnsure,
}: {
  person: FamilyPerson;
  choices: SharingChoices;
  /** They are being loaded again, so nothing starts from them. */
  isOld: boolean;
  /** What was done, or else why not. */
  onDone: (done: string | null, problem?: string) => void;
  /** An answer was lost: loads how it is, and says `why` unless a form does. */
  onUnsure: (why?: string) => void;
}) {
  const { userId, firstName: name } = person;
  const [choosing, setChoosing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const own = choices.people.find((one) => one.userId === userId);
  const now = sharedWith(userId, choices);
  const kinds = [...now.kinds, ...now.someOf];

  const notes = notesIn(now);
  // Without whom it is for: the API refuses a setting with anything else in it. From the
  // family's, nothing is lost by a small change for one person. Notes only if they go with all
  // of it now, so that such a change never shares more.
  const saved: PersonSharing = own
    ? { kinds: own.kinds, notes: own.notes, items: own.items }
    : { kinds: now.kinds, notes: notes === "all", items: [] };

  async function save(setting: PersonSharing | null): Promise<void> {
    try {
      await api.shareWithPerson(userId, setting);
    } catch (err) {
      if (!isNotFound(err)) throw err;
      onDone(null, t("en", "sharing.person.gone", { name }));
      return;
    }
    onDone(t("en", "sharing.saved"));
  }

  async function asFamily(): Promise<string | null> {
    const wasOnline = navigator.onLine;
    try {
      await save(null);
    } catch (err) {
      const [failed, unsure] = [t("en", "sharing.form.failed"), t("en", "sharing.unsure")];
      const why = whyNotSurelySaved(err, { wasOnline, failed, unsure });
      if (why !== unsure) return why;
      // The page says it, because this question is gone if it worked.
      onUnsure(why);
    }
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
            about={
              <>
                {t("en", "sharing.people.about")}
                {notes === "some" ? ` ${t("en", "sharing.person.someNotes", { name })}` : null}
              </>
            }
            saved={saved}
            sensitiveFor={name}
            onSave={async (choice) => {
              await save(choice);
              setChoosing(false);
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
                {kinds.length > 0
                  ? `${t("en", "sharing.person.sees", { name, kinds: kindsInWords(now) })} ${notesInWords(now)}`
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
                disabled={isOld}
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
                onYes={asFamily}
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
