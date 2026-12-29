"use client";

import { t } from "@familia/copy";
import {
  type PersonSharing,
  SHARED_KINDS,
  type SharedItem,
  type SharedKind,
} from "@familia/domain";
import { Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useId, useState } from "react";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useRefocus } from "@/lib/refocus";
import { Settled } from "@/lib/settled";
import { SensitiveItems } from "@/lib/sharing/sensitive-items";
import { Tick } from "@/lib/sharing/tick";
import { kindInWords } from "@/lib/sharing/words";
import { whyNotSaved } from "@/lib/why-failed";

const NOTHING: PersonSharing = { kinds: [], notes: false, items: [] };

/**
 * Which kinds to share, with a family or with one person. Nothing is ticked that wasn't chosen
 * before.
 */
export function KindsForm({
  title,
  about,
  saved,
  sensitiveFor,
  onSave,
  onCancel,
}: {
  title: string;
  /** Whom it is for. */
  about: ReactNode;
  saved: PersonSharing | null;
  /** The name of the one person who can also get single sensitive records. Never a family. */
  sensitiveFor: string | null;
  /** A problem that it knows, or null once it is saved. */
  onSave: (choice: PersonSharing) => Promise<string | null>;
  onCancel: () => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<PersonSharing>(saved ?? NOTHING);
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const has = ({ kind, id: item }: SharedItem) =>
    saved?.items.some((one) => one.kind === kind && one.id === item) ?? false;
  /** Only what is new needs a yes of its own. */
  const needsYes = !choice.items.every(has);

  const tick = (kind: SharedKind, on: boolean) =>
    setChoice({
      ...choice,
      kinds: on ? [...choice.kinds, kind] : choice.kinds.filter((one) => one !== kind),
    });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    let found =
      needsYes && !sure
        ? t("en", "sharing.form.sensitive.sureNeeded", { name: sensitiveFor ?? "" })
        : null;
    if (!found) {
      setBusy(true);
      try {
        found = await onSave(choice);
      } catch (err) {
        found = whyNotSaved(err, t("en", "sharing.form.failed"));
      }
      setBusy(false);
      // The page shows it, without this form.
      if (!found) return;
    }
    setProblem(found);
    refocus();
  }

  return (
    <form
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => void onSubmit(e)}
      className="flex w-full flex-col gap-4"
    >
      <div>
        <Text id={`${id}-title`} data-focus tabIndex={-1} className="font-semibold outline-none">
          {title}
        </Text>
        <Text className="text-sm">{about}</Text>
      </div>
      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="font-medium">{t("en", "sharing.form.kinds")}</legend>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "sharing.form.none")} {t("en", "sharing.never")}
        </Text>
        {SHARED_KINDS.map((kind) => (
          <Tick
            key={kind}
            label={kindInWords(kind)}
            hint={t("en", `sharing.kind.${kind}.hint`)}
            on={choice.kinds.includes(kind)}
            onChange={(on) => tick(kind, on)}
          />
        ))}
      </fieldset>
      <Tick
        label={t("en", "sharing.form.notes")}
        hint={t("en", "sharing.form.notes.hint")}
        on={choice.notes}
        onChange={(notes) => setChoice({ ...choice, notes })}
      />
      {sensitiveFor ? (
        <SensitiveItems
          name={sensitiveFor}
          chosen={choice.items}
          onChange={(items) => {
            setSure(false);
            setChoice({ ...choice, items });
          }}
        />
      ) : (
        <Text className="text-sm">{t("en", "sharing.form.sensitiveNot")}</Text>
      )}
      <Settled className="flex flex-col gap-3" onlyFirst>
        {sensitiveFor && needsYes ? (
          <Tick
            label={t("en", "sharing.form.sensitive.sure", { name: sensitiveFor })}
            on={sure}
            onChange={setSure}
          />
        ) : null}
        <div ref={area}>
          {problem ? (
            <Text
              role="alert"
              data-focus
              tabIndex={-1}
              emphasis="error"
              className="text-sm outline-none"
            >
              {problem}
            </Text>
          ) : null}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <button type="submit" disabled={busy} className={MAIN_BUTTON}>
            {t("en", "action.save")}
          </button>
          <button type="button" disabled={busy} onClick={onCancel} className={SECOND_BUTTON}>
            {t("en", "action.cancel")}
          </button>
        </div>
      </Settled>
    </form>
  );
}
