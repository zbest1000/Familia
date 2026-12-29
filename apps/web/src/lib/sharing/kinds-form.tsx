"use client";

import { t } from "@familia/copy";
import {
  type PersonSharing,
  SHARED_KINDS,
  type SharedItem,
  type SharedKind,
} from "@familia/domain";
import { haveItemsChanged } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useId, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useRefocus } from "@/lib/refocus";
import { Settled } from "@/lib/settled";
import { SensitiveItems } from "@/lib/sharing/sensitive-items";
import { Tick } from "@/lib/sharing/tick";
import { kindInWords } from "@/lib/sharing/words";
import { whyNotSurelySaved } from "@/lib/why-failed";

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
  onUnsure,
  onCancel,
}: {
  title: string;
  /** Whom it is for. */
  about: ReactNode;
  saved: PersonSharing | null;
  /** The name of the one person who can also get single sensitive records. Never a family. */
  sensitiveFor: string | null;
  /** The page then shows it, without this form. */
  onSave: (choice: PersonSharing) => Promise<void>;
  /** An answer was lost: the page loads how it is, and says `why` once this form is gone. */
  onUnsure: (why?: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<PersonSharing>(saved ?? NOTHING);
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isLost, setIsLost] = useState(false);
  /** The list of sensitive records starts anew with each. */
  const [round, setRound] = useState(0);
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

  /** Without those that can't be shared any more: they would stop every save, unseen. */
  async function dropChanged() {
    const now = await api.sensitiveToShare();
    setChoice((before) => ({
      ...before,
      items: before.items.filter((one) =>
        now.some(({ kind, id: item }) => one.kind === kind && one.id === item),
      ),
    }));
    setSure(false);
    setRound((n) => n + 1);
  }

  async function save(): Promise<string | null> {
    const wasOnline = navigator.onLine;
    const failed = t("en", "sharing.form.failed");
    try {
      await onSave(choice);
      return null;
    } catch (err) {
      if (await haveItemsChanged(err)) {
        try {
          await dropChanged();
          return t("en", "sharing.form.changed");
        } catch {
          return failed;
        }
      }
      const unsure = t("en", "sharing.form.unsure");
      const why = whyNotSurelySaved(err, { wasOnline, failed, unsure });
      if (why === unsure) {
        setIsLost(true);
        onUnsure();
      }
      return why;
    }
  }

  function cancel() {
    onCancel();
    if (isLost) onUnsure(t("en", "sharing.unsure"));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (needsYes && !sure) {
      setProblem(t("en", "sharing.form.sensitive.sureNeeded", { name: sensitiveFor ?? "" }));
    } else {
      setBusy(true);
      const found = await save();
      setBusy(false);
      if (!found) return;
      setProblem(found);
    }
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
          key={round}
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
          <button type="button" disabled={busy} onClick={cancel} className={SECOND_BUTTON}>
            {t("en", "action.cancel")}
          </button>
        </div>
      </Settled>
    </form>
  );
}
