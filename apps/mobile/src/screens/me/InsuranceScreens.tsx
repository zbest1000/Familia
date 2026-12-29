import { t } from "@familia/copy";
import {
  dialable,
  PLAN_SIDES,
  planTiming,
  shownName,
  todayHere,
  type InsurancePlan,
  type ListedPlan,
  type PlanSide,
} from "@familia/domain";
import { changedSince, insurancePlanProblem, isNotFound } from "@familia/sdk";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { api } from "../../lib/api";
import { callNumber } from "../../lib/me/call";
import { useDates } from "../../lib/me/dates";
import {
  checkPlan,
  planChanges,
  planLabel,
  planToSend,
  planValuesOf,
  RELATIONS,
  TYPES,
  type PlanText,
  type PlanValues,
} from "../../lib/me/plan-form";
import { useCarried, useVersions } from "../../lib/me/versions";
import { useMe } from "../../lib/signed-in";
import { useForm } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { openWebsite } from "../../lib/website";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  DateField,
  Empty,
  Heading,
  Loading,
  LoadFailed,
  ManyChoices,
  OneChoice,
  Problem,
  SaveButton,
  Screen,
  TextField,
  WhenLoaded,
} from "../../ui";

import { AskFirst, Known, Part, Said, styles } from "./parts";

import type { ScreenProps } from "../../features/types";

// ─── All plans ──────────────────────────────────

/** The ones that have ended come last. Only the end of each member ID, until they ask. */
export function InsuranceScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listInsurancePlans(), t("en", "insurance.loadFailed"));
  const hasEnded = (plan: ListedPlan) => Number(planTiming(plan, todayHere()) === "ended");
  return (
    <Screen intro={t("en", "insurance.intro")}>
      <Button label={t("en", "insurance.add")} onPress={() => go.to("InsuranceEdit", {})} />
      <WhenLoaded of={loaded}>
        {(plans) =>
          plans.length === 0 ? (
            <Empty text={t("en", "insurance.none")} />
          ) : (
            <>
              {[...plans]
                .sort((a, b) => hasEnded(a) - hasEnded(b))
                .map((plan) => (
                  <Plan key={plan.id} plan={plan} />
                ))}
            </>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** That it has ended or not begun. Nothing if it counts now. */
function useTiming({ startsOn, endsOn }: Pick<InsurancePlan, "startsOn" | "endsOn">) {
  const dates = useDates();
  const timing = planTiming({ startsOn, endsOn }, todayHere());
  if (timing === "ended" && endsOn)
    return t("en", "insurance.card.ended", { date: dates.date(endsOn) });
  if (timing === "notStarted" && startsOn)
    return t("en", "insurance.card.notStarted", { date: dates.date(startsOn) });
  return null;
}

const aboutPlan = ({ type, planName, isPrimary }: ListedPlan | InsurancePlan) =>
  [t("en", `insurance.type.${type}`), planName, isPrimary && t("en", "insurance.main")]
    .filter(Boolean)
    .join(" · ");

function Plan({ plan }: { plan: ListedPlan }) {
  const go = useGo();
  const { id, insurer } = plan;
  const timing = useTiming(plan);
  const type = t("en", `insurance.type.${plan.type}`);
  /** For a screen reader, which hears the buttons of several plans. */
  const ofPlan = (action: string) => t("en", "insurance.ofPlan", { action, insurer, type });
  return (
    <Card style={styles.gap}>
      <Heading>{shownName(insurer)}</Heading>
      <Text>{aboutPlan(plan)}</Text>
      {timing ? <Text style={styles.strong}>{timing}</Text> : null}
      {plan.memberIdUnreadable ? (
        <Problem text={t("en", "insurance.memberIdUnreadable")} />
      ) : plan.memberIdEnd === null ? null : (
        <MemberId id={id} end={plan.memberIdEnd} ofPlan={ofPlan} />
      )}
      <View style={styles.buttons}>
        <Button
          label={t("en", "insurance.show")}
          accessibilityLabel={ofPlan(t("en", "insurance.show"))}
          onPress={() => go.to("InsuranceCard", { id })}
        />
        <Button
          look="second"
          label={t("en", "insurance.change")}
          accessibilityLabel={ofPlan(t("en", "insurance.change"))}
          onPress={() => go.to("InsuranceEdit", { id })}
        />
      </View>
    </Card>
  );
}

/** Someone beside them may look at the list, so the whole number only comes when they ask. */
function MemberId({
  id,
  end,
  ofPlan,
}: {
  id: string;
  end: string;
  ofPlan: (action: string) => string;
}) {
  const [whole, setWhole] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const action = t("en", whole ? "insurance.hide" : "insurance.reveal");

  async function onPress() {
    setProblem(null);
    if (whole) return setWhole(null);
    try {
      const plan = await api.getInsurancePlan(id);
      setWhole(plan.memberId);
      if (plan.memberIdUnreadable) setProblem(t("en", "insurance.memberIdUnreadable"));
    } catch (err) {
      setProblem(whyFailed(err, t("en", "insurance.oneLoadFailed")));
    }
  }
  return (
    <>
      {whole ? (
        <Known name={t("en", "insurance.memberId")} value={whole} copies />
      ) : (
        <Text>
          {end ? t("en", "insurance.memberIdEnds", { end }) : t("en", "insurance.memberIdSaved")}
        </Text>
      )}
      <Button
        look="quiet"
        label={action}
        accessibilityLabel={ofPlan(action)}
        onPress={() => void onPress()}
      />
      <Problem text={problem} />
    </>
  );
}

// ─── The card ───────────────────────────────────

const loadPlan = async (id: string): Promise<{ plan: InsurancePlan | null }> => {
  try {
    return { plan: await api.getInsurancePlan(id) };
  } catch (err) {
    if (isNotFound(err)) return { plan: null };
    throw err;
  }
};

/**
 * What someone at a counter asks for, in large letters and in the order in which they ask.
 */
export function InsuranceCardScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const loaded = useLoad(() => loadPlan(id), t("en", "insurance.oneLoadFailed"));
  return (
    <Screen>
      <WhenLoaded of={loaded}>
        {({ plan }) =>
          plan ? <OnCard plan={plan} /> : <Text>{t("en", "insurance.notFound")}</Text>
        }
      </WhenLoaded>
    </Screen>
  );
}

const PHONES = ["providerPhone", "memberPhone", "pharmacyPhone"] as const;
const COSTS = ["deductible", "outOfPocketMax", "copays"] as const;
const photoIdOf = (plan: InsurancePlan, side: PlanSide) =>
  side === "front" ? plan.frontPhotoId : plan.backPhotoId;

function OnCard({ plan }: { plan: InsurancePlan }) {
  const go = useGo();
  const me = useMe();
  const dates = useDates();
  const timing = useTiming(plan);
  const isOver = planTiming(plan, todayHere()) === "ended";
  const { id, startsOn, endsOn } = plan;
  const sides = PLAN_SIDES.filter((side) => photoIdOf(plan, side));
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const phones = PHONES.flatMap((name) => (plan[name] ? [{ name, phone: plan[name] }] : []));
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const costs = COSTS.flatMap((name) => (plan[name] ? [{ name, value: plan[name] }] : []));
  const name = [me.firstName, me.lastName].filter(Boolean).join(" ");
  return (
    <>
      <Heading>{shownName(plan.insurer)}</Heading>
      <Text>{aboutPlan(plan)}</Text>
      {timing ? <Text style={styles.strong}>{timing}</Text> : null}
      <Card style={{ gap: 16 }}>
        <Known name={t("en", "insurance.memberId")} value={plan.memberId} large copies />
        {plan.memberId ? null : (
          <Text style={styles.strong}>
            {t(
              "en",
              plan.memberIdUnreadable
                ? "insurance.memberIdUnreadable"
                : "insurance.card.noMemberId",
            )}
          </Text>
        )}
        <Known name={t("en", "insurance.card.name")} value={shownName(name)} />
        <Known name={t("en", "insurance.holderName")} value={plan.holderName} />
        <Known name={t("en", "insurance.groupNumber")} value={plan.groupNumber} copies />
        <Known name={t("en", "insurance.rxBin")} value={plan.rxBin} copies />
        <Known name={t("en", "insurance.rxPcn")} value={plan.rxPcn} copies />
        {startsOn && startsOn <= todayHere() ? (
          <Text variant="bodySmall">
            {t("en", "insurance.card.started", { date: dates.date(startsOn) })}
          </Text>
        ) : null}
        {endsOn && !isOver ? (
          <Text variant="bodySmall">
            {t("en", "insurance.card.ends", { date: dates.date(endsOn) })}
          </Text>
        ) : null}
      </Card>
      {sides.length > 0 ? (
        <Part title={t("en", "insurance.card.photos")}>
          <Text variant="bodySmall">{t("en", "insurance.card.larger")}</Text>
          {sides.map((side) => (
            <Photo key={side} planId={id} side={side} />
          ))}
        </Part>
      ) : null}
      {phones.length > 0 ? (
        <Part title={t("en", "insurance.card.phones")}>
          {phones.map(({ name, phone }) => (
            <PlanPhone key={name} name={planLabel(name)} phone={phone} />
          ))}
        </Part>
      ) : null}
      {costs.length > 0 ? (
        <Part title={t("en", "insurance.card.costs")}>
          <Text variant="bodySmall">{t("en", "insurance.costs.about")}</Text>
          {costs.map(({ name, value }) => (
            <Known key={name} name={planLabel(name)} value={value} />
          ))}
        </Part>
      ) : null}
      <Button
        look="second"
        label={t("en", "insurance.change")}
        onPress={() => go.to("InsuranceEdit", { id })}
      />
      <AskFirst
        open={t("en", "record.remove")}
        title={t("en", "insurance.removeTitle")}
        text={t("en", "insurance.removeAbout")}
        yes={t("en", "record.removeYes")}
        no={t("en", "record.removeNo")}
        why={(err) => whyFailed(err, t("en", "record.removeFailed"))}
        onYes={async () => {
          try {
            await api.deleteInsurancePlan(id);
          } catch (err) {
            // Then it is what they wanted, such as after an answer that was lost.
            if (!isNotFound(err)) throw err;
          }
          go.back();
        }}
      />
    </>
  );
}

function PlanPhone({ name, phone }: { name: string; phone: string }) {
  const number = dialable(phone);
  if (!number) return <Known name={name} value={phone} copies />;
  const label = t("en", "careTeam.phone.call", { phone });
  return (
    <View style={styles.line}>
      <Text variant="bodySmall" emphasis="secondary">
        {name}
      </Text>
      <Button
        look="second"
        role="link"
        label={label}
        accessibilityLabel={`${label}, ${name}`}
        onPress={() => void callNumber(number)}
      />
    </View>
  );
}

/** Only in memory, as text: the photo is never written to the phone. */
const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("not read"));
    reader.readAsDataURL(blob);
  });

function Photo({ planId, side }: { planId: string; side: PlanSide }) {
  const [isLarge, setIsLarge] = useState(false);
  const name = t("en", `insurance.photo.${side}`);
  const { data, failed, reload } = useLoad(
    async () => asDataUrl(await api.insurancePhoto(planId, side)),
    t("en", "insurance.photo.failed"),
  );
  if (failed) return <LoadFailed message={failed} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={name}
        onPress={() => setIsLarge(true)}
        style={photo.small}
      >
        <Image source={{ uri: data }} resizeMode="contain" style={photo.fill} />
      </Pressable>
      {/* `onRequestClose` is the Back button of Android. */}
      <Modal visible={isLarge} animationType="none" onRequestClose={() => setIsLarge(false)}>
        {/* A provider of its own: this is another window, with other bars around it. */}
        <SafeAreaProvider>
          <SafeAreaView style={photo.whole}>
            <Image
              source={{ uri: data }}
              resizeMode="contain"
              accessible
              accessibilityRole="image"
              accessibilityLabel={name}
              style={photo.fill}
            />
            <Button label={t("en", "insurance.card.close")} onPress={() => setIsLarge(false)} />
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

const photo = StyleSheet.create({
  // As wide as a card is, so that nothing jumps when the photo comes.
  small: { width: "100%", aspectRatio: 1.586, minHeight: 44 },
  fill: { flex: 1, width: "100%" },
  whole: { flex: 1, backgroundColor: "#FFFFFF", padding: 16, gap: 16 },
});

// ─── Adding and changing ────────────────────────

export function InsuranceEditScreen({ route }: ScreenProps<{ id?: string }>) {
  const id = route.params.id;
  const loaded = useLoad(
    () => (id ? loadPlan(id) : Promise.resolve({ plan: null })),
    t("en", "insurance.oneLoadFailed"),
  );
  return (
    <Screen intro={t("en", "insurance.form.needed")}>
      <WhenLoaded of={loaded}>
        {({ plan }) =>
          id && !plan ? <Text>{t("en", "insurance.notFound")}</Text> : <PlanForm plan={plan} />
        }
      </WhenLoaded>
    </Screen>
  );
}

function PlanForm({ plan }: { plan: InsurancePlan | null }) {
  const { saved, version, ...others } = useVersions(plan, planValuesOf);
  return <Fields key={version} plan={saved} version={version} {...others} />;
}

function Fields({
  plan,
  version,
  carried,
  onNewer,
}: {
  plan: InsurancePlan | null;
  version: string;
  carried: Partial<PlanValues> | null;
  onNewer: (newer: InsurancePlan, values: PlanValues) => void;
}) {
  const go = useGo();
  const form = useForm<PlanValues>({
    name: `insurance:${plan?.id ?? ""}:${version}`,
    start: planValuesOf(plan),
    check: checkPlan,
    save: (values, { draftId }) =>
      plan
        ? api.updateInsurancePlan(plan.id, {
            ...planChanges(values, plan),
            ifUpdatedAt: plan.updatedAt,
          })
        : api.addInsurancePlan({ ...planToSend(values), draftId }),
    update: (id, values) => api.updateInsurancePlan(id, planToSend(values)),
    onSaved: go.back,
    explain: async (err) => {
      if ((await insurancePlanProblem(err)) === "too_many_entries") {
        return t("en", "insurance.tooMany");
      }
      if (plan && isNotFound(err)) return t("en", "insurance.notFound");
      const now = (await changedSince(err)) as InsurancePlan | null;
      if (!now) return null;
      onNewer(now, form.values);
      return t("en", "insurance.changedElsewhere");
    },
  });
  useCarried(form, carried);
  const { values, busy } = form;
  const field = (name: PlanText) => ({
    label: planLabel(name),
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    value: values[name],
    onChange: (value: string) => form.set({ [name]: value }),
    problem: form.problemOf(name),
    disabled: busy,
    autoCorrect: false,
  });
  /** A number on a card, which must stay as it is typed. */
  const code = (name: PlanText) => ({ ...field(name), autoCapitalize: "none" as const });
  const phone = (name: PlanText) => ({ ...field(name), keyboardType: "phone-pad" as const });
  const date = (name: "startsOn" | "endsOn") => ({
    label: planLabel(name),
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    value: values[name],
    onChange: (value: PlanValues["startsOn"]) => form.set({ [name]: value }),
    problem: form.problemOf(name),
    needsDay: true,
    disabled: busy,
  });
  return (
    <>
      <OneChoice
        label={planLabel("type")}
        choices={TYPES.map((value) => ({ value, label: t("en", `insurance.type.${value}`) }))}
        value={values.type}
        onChange={(type) => form.set({ type: type ?? null })}
        problem={form.problemOf("type")}
        disabled={busy}
      />
      <Part title={t("en", "insurance.form.card")}>
        <TextField {...field("insurer")} hint={t("en", "insurance.insurer.hint")} />
        <TextField {...field("planName")} />
        <TextField
          {...code("memberId")}
          hint={t(
            "en",
            plan?.memberIdUnreadable ? "insurance.memberId.unreadable" : "insurance.memberId.hint",
          )}
        />
        <TextField {...code("groupNumber")} />
        <OneChoice
          label={t("en", "insurance.relationToHolder")}
          choices={RELATIONS.map((value) => ({
            value,
            label: t("en", `insurance.holder.${value}`),
          }))}
          value={values.relationToHolder}
          onChange={(relation) => form.set({ relationToHolder: relation ?? null })}
          disabled={busy}
        />
        <TextField {...field("holderName")} />
      </Part>
      <Part title={t("en", "insurance.form.phones")}>
        <TextField {...phone("memberPhone")} />
        <TextField {...phone("providerPhone")} />
      </Part>
      <Part title={t("en", "insurance.form.pharmacy")}>
        <TextField {...code("rxBin")} hint={t("en", "insurance.rxBin.hint")} />
        <TextField {...code("rxPcn")} hint={t("en", "insurance.rxPcn.hint")} />
        <TextField {...phone("pharmacyPhone")} />
      </Part>
      <Part title={t("en", "insurance.form.dates")}>
        <DateField {...date("startsOn")} />
        <DateField {...date("endsOn")} />
      </Part>
      <Part title={t("en", "insurance.form.costs")}>
        <TextField {...field("deductible")} hint={t("en", "insurance.deductible.hint")} />
        <TextField {...field("outOfPocketMax")} hint={t("en", "insurance.outOfPocketMax.hint")} />
        <TextField {...field("copays")} hint={t("en", "insurance.copays.hint")} lines={3} />
      </Part>
      {plan?.isPrimary ? (
        <Text>{t("en", "insurance.main.is")}</Text>
      ) : (
        <ManyChoices
          label={t("en", "insurance.main")}
          hint={t("en", "insurance.main.hint")}
          choices={[{ value: "yes", label: t("en", "insurance.main.label") }]}
          values={values.makeMain ? ["yes"] : []}
          onChange={(on) => form.set({ makeMain: on.length > 0 })}
          disabled={busy}
        />
      )}
      <Part title={t("en", "insurance.form.photos")}>
        <Text>{t("en", "phone.insurance.photos")}</Text>
        <Button
          look="second"
          role="link"
          label={t("en", "phone.manageOnWebsite")}
          onPress={() => void openWebsite("/records/insurance")}
        />
      </Part>
      <Said text={carried ? t("en", "insurance.changedElsewhere") : null} />
      <SaveButton form={form} label={t("en", "action.save")} />
      {form.isChanged ? (
        <Button
          look="quiet"
          label={t("en", "form.discard")}
          disabled={busy}
          onPress={form.discard}
        />
      ) : null}
    </>
  );
}
