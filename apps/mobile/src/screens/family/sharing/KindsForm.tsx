import { t } from "@familia/copy";
import { SHARED_KINDS, type PersonSharing } from "@familia/domain";
import { kindInWords } from "@familia/records";
import { haveItemsChanged, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../../lib/api";
import { useBack } from "../../../lib/use-back";
import { whyNotSurelySaved } from "../../../lib/why-failed";
import {
  AskSheet,
  Button,
  Checkbox,
  Foot,
  IntoView,
  ManyChoices,
  Problem,
  Screen,
  Text,
  useLargeText,
} from "../../../ui";
import { styles } from "../parts";

import { isSameItem, SensitiveItems } from "./SensitiveItems";
import { KIND_OF } from "./words";

const sameOnes = <T,>(a: readonly T[], b: readonly T[], isSame: (a: T, b: T) => boolean) =>
  a.length === b.length && a.every((one) => b.some((other) => isSame(one, other)));
const isSameSetting = (a: PersonSharing, b: PersonSharing): boolean =>
  a.notes === b.notes &&
  sameOnes(a.kinds, b.kinds, Object.is) &&
  sameOnes(a.items, b.items, isSameItem);

const NOTHING: PersonSharing = { kinds: [], notes: false, items: [] };

/**
 * Which kinds to share, with a family or with one person, in place of the page that says what is
 * shared now. Nothing is ticked that isn't shared already. What is ticked and not saved is only
 * here, and never among the drafts of the app: after the lock, nobody saves a choice that they don't see.
 */
export function KindsForm({
  title,
  about,
  who,
  saved,
  sensitiveFor = null,
  onSave,
  onUnsure,
  onCancel,
}: {
  title: string;
  about: string;
  /** Whom it is for, in a few words above Save. */
  who: string;
  saved: PersonSharing | null;
  /** The name of the one person who can also get single sensitive records. Never a family. */
  sensitiveFor?: string | null;
  /** The page then shows it, without this form. */
  onSave: (choice: PersonSharing) => Promise<void>;
  /** An answer was lost: the page looks how it is now. This form stays, with what was chosen. */
  onUnsure: () => void;
  /** `isLost`: nobody knows yet whether it was saved, so the page has to say so. */
  onCancel: (isLost: boolean) => void;
}) {
  const [choice, setChoice] = useState<PersonSharing>(saved ?? NOTHING);
  const [isSure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isLost, setLost] = useState(false);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean; count: number }>();
  /** The list of sensitive records is closed again with each. */
  const [round, setRound] = useState(0);
  const [isLeaving, setLeaving] = useState(false);
  const isLarge = useLargeText();

  /** Only what is new needs a yes of its own. */
  const needsYes = !choice.items.every((item) => saved?.items.some((one) => isSameItem(one, item)));
  const say = (text: string, isUnsure = false) =>
    setProblem((last) => ({ text, isUnsure, count: (last?.count ?? 0) + 1 }));

  /** Without those that can't be shared any more: they would stop every save, unseen. */
  async function dropChanged() {
    const now = await api.sensitiveToShare();
    setChoice((before) => ({
      ...before,
      items: before.items.filter((item) => now.some((one) => isSameItem(one, item))),
    }));
    setSure(false);
    setRound((last) => last + 1);
  }

  async function onSubmit() {
    if (needsYes && !isSure) {
      return say(t("en", "sharing.form.sensitive.sureNeeded", { name: sensitiveFor ?? "" }));
    }
    setBusy(true);
    setProblem(undefined);
    const failed = t("en", "sharing.form.failed");
    try {
      await onSave({
        kinds: SHARED_KINDS.filter((kind) => choice.kinds.includes(kind)),
        notes: choice.notes,
        items: choice.items,
      });
      return undefined;
    } catch (err) {
      if (await haveItemsChanged(err)) {
        const isDropped = await dropChanged().then(
          () => true,
          () => false,
        );
        say(isDropped ? t("en", "sharing.form.changed") : failed);
      } else {
        const unsure = mayHaveWorked(err);
        say(whyNotSurelySaved(err, { failed, unsure: t("en", "sharing.form.unsure") }), unsure);
        if (unsure) {
          setLost(true);
          onUnsure();
        }
      }
    }
    return setBusy(false);
  }

  /** What was lost may be saved, so then there is nothing to warn of: the page looks how it is. */
  const isChanged = !isLost && !isSameSetting(choice, saved ?? NOTHING);
  function cancel() {
    if (busy) return true;
    if (isChanged) setLeaving(true);
    else onCancel(isLost);
    return true;
  }
  useBack(cancel, true);

  return (
    <Screen
      title={title}
      intro={about}
      resetOn="form"
      parts
      foot={
        <Foot>
          {/* With large text it would take half of what is in sight, and it is in the page too. */}
          {isLarge ? null : (
            <Text variant="bodySmall" emphasis="secondary">
              {who}
            </Text>
          )}
          <Button
            label={t("en", "action.save")}
            busy={busy}
            busyLabel={t("en", "form.saving")}
            onPress={() => void onSubmit()}
          />
        </Foot>
      }
    >
      <ManyChoices
        stacked
        label={t("en", "sharing.form.kinds")}
        hint={t("en", "sharing.form.none")}
        choices={SHARED_KINDS.map((kind) => ({
          value: kind,
          label: kindInWords(kind),
          // eslint-disable-next-line security/detect-object-injection -- one of our own names
          kind: KIND_OF[kind],
          hint: t("en", `sharing.kind.${kind}.hint`),
        }))}
        values={choice.kinds}
        onChange={(kinds) => setChoice({ ...choice, kinds })}
        disabled={busy}
      />
      <Checkbox
        label={t("en", "sharing.form.notes")}
        note={t("en", "sharing.form.notes.hint")}
        isOn={choice.notes}
        onChange={(notes) => setChoice({ ...choice, notes })}
        disabled={busy}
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
          disabled={busy}
        />
      ) : (
        <Text emphasis="secondary">{t("en", "sharing.form.sensitiveNot")}</Text>
      )}
      <View style={styles.part}>
        {sensitiveFor && needsYes ? (
          <Checkbox
            label={t("en", "sharing.form.sensitive.sure", { name: sensitiveFor })}
            isOn={isSure}
            onChange={setSure}
            disabled={busy}
          />
        ) : null}
        {problem ? (
          <IntoView key={problem.count}>
            <Problem text={problem.text} isUnsure={problem.isUnsure} />
          </IntoView>
        ) : null}
        <Button
          look="second"
          label={t("en", "action.cancel")}
          disabled={busy}
          onPress={() => void cancel()}
        />
        <AskSheet
          isOpen={isLeaving}
          title={t("en", "phone.family.leave.title")}
          text={t("en", "phone.family.leave.does")}
          yes={t("en", "phone.family.leave.yes")}
          no={t("en", "phone.family.leave.no")}
          look="main"
          onYes={() => onCancel(false)}
          onNo={() => setLeaving(false)}
        />
      </View>
    </Screen>
  );
}
