import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { alertLimit, isForbidden, type FamilyPerson } from "@familia/sdk";
import { useRef, useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { fullName } from "../../lib/family/family";
import { loadReachable } from "../../lib/family/sharing";
import { keepTime } from "../../lib/one-line";
import { sayNext } from "../../lib/say-next";
import { useLocale } from "../../lib/signed-in";
import { useForm, type Form } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { whyNotSurelySaved, whyTooLong } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  ManyChoices,
  Note,
  OneChoice,
  SaveButton,
  Saved,
  Screen,
  Text,
  TextField,
  WhenLoaded,
} from "../../ui";

import { OnlyWithFamilies, styles } from "./parts";

import type { ScreenProps } from "../../features/types";

const KINDS = ["general_health_update", "hereditary_risk", "wellness_trend", "emergency"] as const;
type Draft = { kind: (typeof KINDS)[number] | null; topic: string; to: string[] };

/** After that, an emergency in the same words is a new one. */
const SAME_FOR = 10 * 60 * 1000;

/** `userId`: the one from whose page they came. Nobody else is chosen beforehand. */
export const AlertNewScreen = ({ route: { params } }: ScreenProps<{ userId?: string }>) => (
  <OnlyWithFamilies>
    <New key={params?.userId} userId={params?.userId} />
  </OnlyWithFamilies>
);

/** What became of it, if there is more to say than that it was sent. */
type Done = { text: string; isRepeated: boolean; draft: Draft };

function New({ userId }: { userId: string | undefined }) {
  const go = useGo();
  const locale = useLocale();
  const loaded = useLoad(loadReachable, t("en", "family.loadFailed"));
  const people = loaded.data?.people ?? [];
  const [done, setDone] = useState<Done | null>(null);
  const became = useRef<Done | null>(null);

  // Someone may have left since they were chosen.
  const stillHere = (ids: string[]) =>
    ids.filter((id) => people.some((person) => person.userId === id));

  async function why(err: unknown, { to }: Draft): Promise<string> {
    if (isForbidden(err)) {
      void loaded.refresh();
      return t("en", "family.alert.notConnected");
    }
    const limit = await alertLimit(err);
    if (!limit) {
      return whyNotSurelySaved(err, {
        failed: t("en", "family.alert.failed"),
        unsure: t("en", "family.alert.unsure"),
      });
    }
    const full = people.filter((person) => limit.recipientUserIds.includes(person.userId));
    // Without all of them nobody would be left.
    return full.length === 0 || full.length === stillHere(to).length
      ? limit.message
      : `${limit.message} ${t("en", "family.alert.leaveOut", { names: full.map(fullName).join(", ") })}`;
  }

  const form: Form<Draft> = useForm<Draft>({
    name: `alert:${userId ?? "new"}`,
    start: { kind: null, topic: "", to: userId ? [userId] : [] },
    onlySame: {
      for: SAME_FOR,
      // Going by whom they chose: someone who has left since doesn't make it another alert.
      of: ({ kind, topic, to }) => ({ kind, topic: topic.trim(), to: [...to].sort() }),
    },
    check: ({ kind, topic, to }) => {
      if (!kind) return { field: "kind", message: t("en", "family.alert.noKind") };
      if (stillHere(to).length === 0) {
        return { field: "to", message: t("en", "family.alert.nobody") };
      }
      const message = topic.trim()
        ? whyTooLong(t("en", "family.alert.topic"), topic, "alertTopic")
        : t("en", "family.alert.noTopic");
      return message ? { field: "topic", message } : null;
    },
    save: async (draft, { draftId }) => {
      const { recipients, skipped, repeated, sentAt } = await api.sendAlert({
        type: draft.kind ?? "general_health_update",
        topic: draft.topic.trim(),
        recipientUserIds: stillHere(draft.to),
        disclosureMode: "identified",
        draftId,
      });
      const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
      const all = recipients.length + skipped.length;
      const some = [
        repeated &&
          t("en", "family.alert.alreadySent", {
            time: keepTime(time.format(new Date(sentAt ?? Date.now()))),
          }),
        skipped.length > 0 && t("en", "family.alert.sentToSome", { count: recipients.length, all }),
      ].filter(Boolean);
      became.current =
        some.length > 0 ? { text: some.join(" "), isRepeated: repeated, draft } : null;
    },
    explain: (err) => why(err, form.now()),
    onSaved: () => {
      if (became.current) return setDone(became.current);
      sayNext(t("en", "family.alert.sent"));
      return go.back();
    },
  });

  if (done) {
    return (
      <Sent
        done={done}
        onSendAnew={() => {
          // Back in the form, where it is still there if it can't be sent.
          setDone(null);
          form.set(done.draft);
          void form.submit();
        }}
      />
    );
  }
  return (
    <Screen refresh={loaded.refresh} parts>
      <WhenLoaded of={loaded}>
        {() =>
          people.length === 0 ? (
            <Text>{t("en", "family.alerts.nobody")}</Text>
          ) : (
            <Write form={form} people={people} to={stillHere(form.values.to)} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Write({ form, people, to }: { form: Form<Draft>; people: FamilyPerson[]; to: string[] }) {
  const { values, set, problemOf, busy } = form;
  return (
    <>
      <View style={styles.part}>
        <OneChoice
          stacked
          name="kind"
          label={t("en", "family.alert.kind")}
          choices={KINDS.map((kind) => ({ value: kind, label: t("en", `alertKind.${kind}`) }))}
          value={values.kind}
          onChange={(kind) => set({ kind: kind ?? null })}
          problem={problemOf("kind")}
          disabled={busy}
        />
        {values.kind === "hereditary_risk" ? (
          <Text>{t("en", "family.alert.hereditary")}</Text>
        ) : null}
      </View>
      <ManyChoices
        stacked
        name="to"
        label={t("en", "family.alert.to")}
        choices={people.map((person) => ({ value: person.userId, label: fullName(person) }))}
        values={to}
        onChange={(next) => set({ to: next })}
        problem={problemOf("to")}
        disabled={busy}
      />
      <TextField
        name="topic"
        label={t("en", "family.alert.topic")}
        value={values.topic}
        onChange={(topic) => set({ topic })}
        hint={t("en", "family.alert.whatTheySee")}
        problem={problemOf("topic")}
        lines={2}
        maxLength={TEXT_LIMITS.alertTopic}
        disabled={busy}
      />
      <View style={styles.part}>
        <Text emphasis="secondary">{t("en", "family.alert.howItArrives")}</Text>
        {/* Before the button, for whoever can't wait for an answer to an alert. */}
        {values.kind === "emergency" ? (
          <Note>
            <Text strong>{t("en", "family.alert.phoneInstead")}</Text>
          </Note>
        ) : null}
        <SaveButton form={form} label={t("en", "family.alert.send")} />
      </View>
    </>
  );
}

function Sent({ done, onSendAnew }: { done: Done; onSendAnew: () => void }) {
  const go = useGo();
  return (
    <Screen head="none" resetOn="sent">
      <Saved text={done.text}>
        {done.draft.kind === "emergency" ? (
          <Text>{t("en", "family.alert.phoneInstead")}</Text>
        ) : null}
        <Button label={t("en", "family.one.back")} onPress={() => go.to("Family")} />
        {/* They may mean another one with the same words. */}
        {done.isRepeated ? (
          <Button look="second" label={t("en", "family.alert.sendAnew")} onPress={onSendAnew} />
        ) : null}
      </Saved>
    </Screen>
  );
}
