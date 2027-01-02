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
import { space } from "@familia/tokens";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { api } from "../../lib/api";
import { callNumber } from "../../lib/me/call";
import { useDates } from "../../lib/me/dates";
import {
  checkPlan,
  PLAN_LABELS,
  planChanges,
  planLabel,
  planToSend,
  planValuesOf,
  RELATIONS,
  TYPES,
  type PhotoIds,
  type PlanText,
  type PlanValues,
} from "../../lib/me/plan-form";
import { useCarried, useVersions } from "../../lib/me/versions";
import { inOneLine } from "../../lib/one-line";
import { sayNext } from "../../lib/say-next";
import { useMe } from "../../lib/signed-in";
import { useForm } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Removal } from "../../records/Removal";
import { useShown } from "../../records/use-shown";
import {
  Add,
  Button,
  Buttons,
  colors,
  corners,
  DateField,
  Empty,
  Fact,
  Facts,
  Fold,
  Heading,
  ICONS,
  LoadFailed,
  Loading,
  looks,
  ManyChoices,
  Note,
  OneChoice,
  Part,
  RoundButton,
  Rows,
  Said,
  SavedAlready,
  SaveFoot,
  Screen,
  Text,
  TextField,
  useLargeText,
  WhenLoaded,
  VERY_LARGE,
} from "../../ui";

import { PlanPhotos, throwAwayPhotos, uploadPhotos, usePhotosGo } from "./plan-photos";

import type { ScreenProps } from "../../features/types";

// ─── All plans ──────────────────────────────────

const isOver = (plan: Pick<InsurancePlan, "startsOn" | "endsOn">) =>
  planTiming(plan, todayHere()) === "ended";

/** The ones that have ended come last. Only the end of each member ID, until they ask. */
export function InsuranceScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listInsurancePlans(), t("en", "insurance.loadFailed"));
  const onAdd = () => go.to("InsuranceEdit", {});
  const isEmpty = loaded.data?.length === 0;
  return (
    <Screen
      intro={isEmpty ? undefined : t("en", "insurance.intro")}
      action={
        isEmpty ? null : (
          <Add label={t("en", "phone.ui.add")} name={t("en", "insurance.add")} onPress={onAdd} />
        )
      }
      refresh={loaded.refresh}
    >
      <WhenLoaded of={loaded}>
        {(plans) =>
          plans.length === 0 ? (
            <Empty text={t("en", "insurance.none")}>
              <Button label={t("en", "insurance.add")} onPress={onAdd} />
            </Empty>
          ) : (
            <View style={styles.plans}>
              {[...plans]
                .sort((a, b) => Number(isOver(a)) - Number(isOver(b)))
                .map((plan) => (
                  <Plan key={plan.id} plan={plan} />
                ))}
            </View>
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

const kindOf = ({ type, isPrimary }: ListedPlan | InsurancePlan) =>
  inOneLine([t("en", `insurance.type.${type}`), isPrimary && t("en", "insurance.main")]);

/** Wide to high, as the card in a purse. */
const PURSE = 1.6;
/** The widest that one gets, as on a tablet. */
const WIDEST = 440;

/**
 * Looks like the card in a purse, and grows with its text. One that has ended is white and quiet,
 * so that nobody shows the wrong one at a counter. It also says so.
 */
function PlanCard({ isQuiet, children }: { isQuiet: boolean; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const minHeight = Math.min(width - 2 * space.s4, WIDEST) / PURSE;
  return (
    <View style={[styles.plan, isQuiet ? styles.quiet : [styles.dark, { minHeight }]]}>
      {children}
    </View>
  );
}

function Plan({ plan }: { plan: ListedPlan }) {
  const go = useGo();
  const { id, insurer, planName } = plan;
  /** Of which version it was found out when they asked for the number. The list may not know yet. */
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const isUnreadable = plan.memberIdUnreadable || unreadable === plan.updatedAt;
  const timing = useTiming(plan);
  const isQuiet = isOver(plan);
  const ink = isQuiet ? undefined : looks.light;
  const type = t("en", `insurance.type.${plan.type}`);
  /** For a screen reader, which hears the buttons of several plans. */
  const ofPlan = (action: string) => t("en", "insurance.ofPlan", { action, insurer, type });
  const look = isQuiet ? "second" : "light";
  const showCard = (
    <Button
      look={look}
      label={t("en", "insurance.show")}
      accessibilityLabel={ofPlan(t("en", "insurance.show"))}
      onPress={() => go.to("InsuranceCard", { id })}
    />
  );
  return (
    <PlanCard isQuiet={isQuiet}>
      <View style={styles.near}>
        <Text variant="bodySmall" {...(ink && { style: ink })}>
          {kindOf(plan)}
        </Text>
        <Heading {...(ink && { style: ink })}>{shownName(insurer)}</Heading>
        {planName ? <Text {...(ink && { style: ink })}>{planName}</Text> : null}
        {timing ? (
          <Text strong {...(ink && { style: ink })}>
            {timing}
          </Text>
        ) : null}
      </View>
      <View style={styles.lower}>
        {isUnreadable ? (
          <Text {...(ink && { style: ink })}>{t("en", "insurance.memberIdUnreadable")}</Text>
        ) : plan.memberIdEnd === null ? null : (
          <MemberId
            id={id}
            end={plan.memberIdEnd}
            ofPlan={ofPlan}
            isQuiet={isQuiet}
            onUnreadable={() => setUnreadable(plan.updatedAt)}
          />
        )}
        {isUnreadable ? (
          // The sentence above says to press Change.
          <Buttons>
            <Button
              look={look}
              label={t("en", "insurance.change")}
              accessibilityLabel={ofPlan(t("en", "insurance.change"))}
              onPress={() => go.to("InsuranceEdit", { id })}
            />
            {showCard}
          </Buttons>
        ) : (
          showCard
        )}
      </View>
    </PlanCard>
  );
}

/**
 * Someone beside them may look at the list, so the whole number only comes when they ask, and is
 * covered again once they leave the app. Also if they leave while it loads: then the answer that
 * comes late shows nothing.
 */
function MemberId({
  id,
  end,
  ofPlan,
  isQuiet,
  onUnreadable,
}: {
  id: string;
  end: string;
  ofPlan: (action: string) => string;
  isQuiet: boolean;
  onUnreadable: () => void;
}) {
  const { isShown, show, hide } = useShown(true);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const whole = isShown ? loaded : null;
  /** Whether they still wait for it, or see it. */
  const isAsked = useRef(false);
  useEffect(() => {
    if (isShown) return;
    isAsked.current = false;
    setLoaded(null);
  }, [isShown]);
  const ink = isQuiet ? undefined : looks.light;

  async function onPress() {
    setProblem(null);
    if (whole) return hide();
    setBusy(true);
    // Before the request, so that leaving the app takes it back.
    show();
    isAsked.current = true;
    setLoaded(null);
    try {
      const plan = await api.getInsurancePlan(id);
      if (plan.memberIdUnreadable) {
        AccessibilityInfo.announceForAccessibility(t("en", "insurance.memberIdUnreadable"));
        return onUnreadable();
      }
      if (isAsked.current) setLoaded(plan.memberId);
    } catch (err) {
      hide();
      setProblem(whyFailed(err, t("en", "insurance.oneLoadFailed")));
    }
    setBusy(false);
  }
  return (
    <View style={styles.near}>
      <View style={styles.member}>
        <View style={styles.number}>
          {whole ? (
            <>
              <Text variant="bodySmall" {...(ink && { style: ink })}>
                {t("en", "insurance.memberId")}
              </Text>
              <Text selectable variant="h3" {...(ink && { style: ink })}>
                {whole}
              </Text>
            </>
          ) : (
            <Text {...(ink && { style: ink })}>
              {end
                ? t("en", "insurance.memberIdEnds", { end })
                : t("en", "insurance.memberIdSaved")}
            </Text>
          )}
        </View>
        <RoundButton
          icon={whole ? ICONS.hide : ICONS.show}
          label={ofPlan(t("en", whole ? "insurance.hide" : "insurance.reveal"))}
          onPicture={!isQuiet}
          disabled={busy}
          onPress={() => void onPress()}
        />
      </View>
      {problem ? (
        <View accessibilityLiveRegion="polite">
          <Text {...(ink && { style: ink })}>{problem}</Text>
        </View>
      ) : null}
    </View>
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
    // The insurer is the title, once it is there. The header says it when the card has moved away.
    <Screen
      head={loaded.data?.plan ? "own" : "page"}
      title={loaded.data?.plan ? shownName(loaded.data.plan.insurer) : undefined}
      parts
    >
      <WhenLoaded of={loaded}>
        {({ plan }) =>
          plan ? <OnCard plan={plan} /> : <Empty text={t("en", "insurance.notFound")} />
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
  const { id } = plan;
  const sides = PLAN_SIDES.filter((side) => photoIdOf(plan, side));
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const phones = PHONES.flatMap((name) => (plan[name] ? [{ name, phone: plan[name] }] : []));
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const costs = COSTS.flatMap((name) => (plan[name] ? [{ name, value: plan[name] }] : []));
  return (
    <>
      <LargeCard plan={plan} />
      {sides.length > 0 ? (
        <Part title={t("en", "insurance.card.photos")}>
          <Text emphasis="secondary">{t("en", "insurance.card.larger")}</Text>
          {sides.map((side) => (
            <Photo key={side} planId={id} side={side} />
          ))}
        </Part>
      ) : null}
      {phones.length > 0 ? (
        <Part title={t("en", "insurance.card.phones")}>
          <Facts>
            {phones.map(({ name, phone }) => (
              <PlanPhone key={name} name={planLabel(name)} phone={phone} />
            ))}
          </Facts>
        </Part>
      ) : null}
      {costs.length > 0 ? (
        <Part title={t("en", "insurance.card.costs")}>
          <Text emphasis="secondary">{t("en", "insurance.costs.about")}</Text>
          <Facts>
            {costs.map(({ name, value }) => (
              <Fact key={name} name={planLabel(name)} value={value} />
            ))}
          </Facts>
        </Part>
      ) : null}
      {/* Removing is quiet, and below the button that changes it. */}
      <View style={styles.actions}>
        <Buttons>
          <Button
            label={t("en", "insurance.change")}
            onPress={() => go.to("InsuranceEdit", { id })}
          />
        </Buttons>
        <Removal
          words={{
            title: "insurance.removeTitle",
            about: "insurance.removeAbout",
            done: "phone.help.plan.removed",
          }}
          remove={() => api.deleteInsurancePlan(id)}
          look={() => api.getInsurancePlan(id)}
          onGone={go.back}
        />
      </View>
    </>
  );
}

/** The card from the list, opened: the same look, with all that a counter asks for. */
function LargeCard({ plan }: { plan: InsurancePlan }) {
  const me = useMe();
  const dates = useDates();
  const timing = useTiming(plan);
  const isQuiet = isOver(plan);
  const ink = isQuiet ? undefined : looks.light;
  const { startsOn, endsOn, memberId } = plan;
  const name = [me.firstName, me.lastName].filter(Boolean).join(" ");
  const write = (text: string) => <Text {...(ink && { style: ink })}>{text}</Text>;
  return (
    <PlanCard isQuiet={isQuiet}>
      <View style={styles.near}>
        <Text variant="bodySmall" {...(ink && { style: ink })}>
          {kindOf(plan)}
        </Text>
        <Heading level={1} {...(ink && { style: ink })}>
          {shownName(plan.insurer)}
        </Heading>
        {plan.planName ? write(plan.planName) : null}
        {timing ? (
          <Text strong {...(ink && { style: ink })}>
            {timing}
          </Text>
        ) : null}
      </View>
      {memberId ? (
        <Printed isQuiet={isQuiet} name={t("en", "insurance.memberId")} value={memberId} large />
      ) : (
        <Text strong {...(ink && { style: ink })}>
          {t(
            "en",
            plan.memberIdUnreadable ? "insurance.memberIdUnreadable" : "insurance.card.noMemberId",
          )}
        </Text>
      )}
      <View style={styles.pairs}>
        <Printed isQuiet={isQuiet} name={t("en", "insurance.card.name")} value={shownName(name)} />
        <Printed
          isQuiet={isQuiet}
          name={t("en", "insurance.holderName")}
          value={plan.holderName && shownName(plan.holderName)}
        />
        <Printed
          isQuiet={isQuiet}
          name={t("en", "insurance.groupNumber")}
          value={plan.groupNumber}
        />
        <Printed isQuiet={isQuiet} name={t("en", "insurance.rxBin")} value={plan.rxBin} />
        <Printed isQuiet={isQuiet} name={t("en", "insurance.rxPcn")} value={plan.rxPcn} />
        <Printed
          isQuiet={isQuiet}
          name={t("en", "phone.help.startedOn")}
          value={startsOn && startsOn <= todayHere() ? dates.date(startsOn) : null}
        />
        <Printed
          isQuiet={isQuiet}
          name={planLabel("endsOn")}
          value={endsOn && !isQuiet ? dates.date(endsOn) : null}
        />
      </View>
    </PlanCard>
  );
}

/** How wide a letter of a value is on average, and how much of the card one of two columns has. */
const LETTER = 10;
const HALF = 0.47;

/**
 * Two columns of the same width, so that what stands below each other begins at the same place. One
 * with a word that has no room in half of the card takes all of it, and so does each with very large
 * text: a number must never be broken.
 */
function usePairWidth(words: string): `${number}%` {
  const { width, fontScale } = useWindowDimensions();
  const isOne = useLargeText(VERY_LARGE);
  const half = (Math.min(width - 2 * space.s4, WIDEST) - 2 * space.s5) * HALF;
  const longest = Math.max(...words.split(/\s+/).map((word) => word.length));
  return isOne || longest * LETTER * Math.max(1, fontScale) > half ? "100%" : `${HALF * 100}%`;
}

/** One thing on the card, small above and large below, as it is printed. It can be copied. */
function Printed({
  name,
  value,
  isQuiet,
  large = false,
}: {
  name: string;
  value: string | null;
  isQuiet: boolean;
  large?: boolean;
}) {
  const width = usePairWidth(value ?? "");
  if (!value) return null;
  const ink = isQuiet ? undefined : looks.light;
  return (
    <View style={large ? styles.near : [styles.pair, { width }]}>
      <Text variant="bodySmall" {...(ink && { style: ink })}>
        {name}
      </Text>
      <Text selectable variant={large ? "h1" : "value"} {...(ink && { style: ink })}>
        {value}
      </Text>
    </View>
  );
}

function PlanPhone({ name, phone }: { name: string; phone: string }) {
  const number = dialable(phone);
  return (
    <View style={styles.member}>
      <View style={styles.number}>
        <Text emphasis="secondary">{name}</Text>
        <Text selectable variant="value">
          {phone}
        </Text>
      </View>
      {number ? (
        <RoundButton
          icon={ICONS.phone}
          role="link"
          label={`${t("en", "careTeam.phone.call", { phone })}, ${name}`}
          onPress={() => void callNumber(number)}
        />
      ) : null}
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

function Photo({
  planId,
  side,
  isPreview = false,
}: {
  planId: string;
  side: PlanSide;
  isPreview?: boolean;
}) {
  const { data, failed, reload } = useLoad(
    async () => asDataUrl(await api.insurancePhoto(planId, side)),
    t("en", "insurance.photo.failed"),
  );
  if (failed) return <LoadFailed message={failed} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  return <Pictured uri={data} name={t("en", `insurance.photo.${side}`)} isPreview={isPreview} />;
}

/** As wide as a card, or small in the form. Pressing it shows it on the whole screen. */
function Pictured({ uri, name, isPreview }: { uri: string; name: string; isPreview: boolean }) {
  const [isLarge, setIsLarge] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={name}
        onPress={() => setIsLarge(true)}
        style={[photo.small, isPreview && photo.preview]}
      >
        <Image source={{ uri }} resizeMode="contain" style={photo.fill} />
      </Pressable>
      {/* `onRequestClose` is the Back button of Android. */}
      <Modal visible={isLarge} animationType="none" onRequestClose={() => setIsLarge(false)}>
        {isLarge ? <WholePhoto uri={uri} name={name} onClose={() => setIsLarge(false)} /> : null}
      </Modal>
    </>
  );
}

/** The photo alone, on dark. It can be turned, for a card that was photographed upright. */
function WholePhoto({ uri, name, onClose }: { uri: string; name: string; onClose: () => void }) {
  const [turns, setTurns] = useState(0);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const isOnSide = turns % 2 === 1;
  // On its side it is as wide as the room is high, so that it fills all of it.
  const size = isOnSide ? { width: room.height, height: room.width } : room;
  return (
    // A provider of its own: this is another window, with other bars around it.
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={photo.whole}>
        <View style={photo.buttons}>
          <RoundButton
            onPicture
            icon={ICONS.close}
            label={t("en", "insurance.card.close")}
            onPress={onClose}
          />
          <RoundButton
            onPicture
            icon={ICONS.turn}
            label={t("en", "phone.help.turn")}
            onPress={() => setTurns((now) => now + 1)}
          />
        </View>
        <View
          onLayout={({ nativeEvent: { layout } }) =>
            setRoom({ width: layout.width, height: layout.height })
          }
          style={photo.room}
        >
          <Image
            source={{ uri }}
            resizeMode="contain"
            accessible
            accessibilityRole="image"
            accessibilityLabel={name}
            style={[size, { transform: [{ rotate: `${(turns % 4) * 90}deg` }] }]}
          />
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const photo = StyleSheet.create({
  // As wide as a card is, so that nothing jumps when the photo comes.
  small: {
    width: "100%",
    maxWidth: WIDEST,
    aspectRatio: PURSE,
    minHeight: 48,
    borderRadius: corners.card,
    overflow: "hidden",
    backgroundColor: colors.waiting,
  },
  preview: { maxWidth: 200 },
  fill: { flex: 1, width: "100%" },
  whole: { flex: 1, backgroundColor: colors.text },
  buttons: { flexDirection: "row", justifyContent: "space-between", padding: space.s4 },
  room: { flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});

const styles = StyleSheet.create({
  plans: { gap: space.s5 },
  plan: {
    width: "100%",
    maxWidth: WIDEST,
    borderRadius: corners.card,
    padding: space.s5,
    gap: space.s5,
    justifyContent: "space-between",
  },
  dark: { backgroundColor: colors.chosenEdge, ...looks.floats },
  quiet: { backgroundColor: colors.page, borderWidth: 1, borderColor: colors.hairline },
  near: { gap: space.s1 },
  // As far apart as below a record.
  actions: { gap: space.s3 },
  lower: { gap: space.s4 },
  member: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  number: { flex: 1, gap: 2 },
  pairs: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s3, rowGap: space.s4 },
  pair: { gap: 2 },
  fields: { gap: space.s5 },
});

// ─── Adding and changing ────────────────────────

export function InsuranceEditScreen({ route }: ScreenProps<{ id?: string }>) {
  const id = route.params.id;
  const loaded = useLoad(
    () => (id ? loadPlan(id) : Promise.resolve({ plan: null })),
    t("en", "insurance.oneLoadFailed"),
  );
  const { data } = loaded;
  if (!data || (id && !data.plan)) {
    return (
      <Screen head="compact">
        <WhenLoaded of={loaded}>{() => <Empty text={t("en", "insurance.notFound")} />}</WhenLoaded>
      </Screen>
    );
  }
  return <PlanForm plan={data.plan} />;
}

function PlanForm({ plan }: { plan: InsurancePlan | null }) {
  const { saved, version, ...others } = useVersions(plan, planValuesOf);
  const name = `insurance:${plan?.id ?? ""}:${version}`;
  // Here, because the fields are new ones with each version, and the photos stay chosen.
  const clearIfGone = usePhotosGo(name);
  return <Fields key={version} plan={saved} name={name} clearIfGone={clearIfGone} {...others} />;
}

/** What each fold has in it. */
const IN = {
  card: ["planName", "memberId", "groupNumber", "relationToHolder", "holderName"],
  phones: ["memberPhone", "providerPhone"],
  pharmacy: ["rxBin", "rxPcn", "pharmacyPhone"],
  dates: ["startsOn", "endsOn"],
  costs: ["deductible", "outOfPocketMax", "copays"],
} as const satisfies Record<string, readonly (keyof PlanValues)[]>;

/** Whether there is an answer. A date has its own parts. */
const isFilled = (value: PlanValues[keyof PlanValues]): boolean =>
  typeof value === "object" && value !== null
    ? Object.values(value).some(Boolean)
    : typeof value === "string" && value.trim() !== "";

function Fields({
  plan,
  name,
  clearIfGone,
  carried,
  onNewer,
}: {
  plan: InsurancePlan | null;
  /** Of the form, for this version of the plan. */
  name: string;
  clearIfGone: () => void;
  carried: Partial<PlanValues> | null;
  onNewer: (newer: InsurancePlan, values: PlanValues) => void;
}) {
  const go = useGo();
  /** The photos first, and then the plan with them. */
  const withPhotos = async (values: PlanValues, send: (ids: PhotoIds) => Promise<unknown>) => {
    try {
      await send(await uploadPhotos(values));
      throwAwayPhotos(values);
    } finally {
      clearIfGone();
    }
  };
  const form = useForm<PlanValues>({
    name,
    start: planValuesOf(plan),
    check: checkPlan,
    labels: PLAN_LABELS,
    save: (values, { draftId }) =>
      withPhotos(values, (ids) =>
        plan
          ? api.updateInsurancePlan(plan.id, {
              ...planChanges(values, plan, ids),
              ifUpdatedAt: plan.updatedAt,
            })
          : api.addInsurancePlan({ ...planToSend(values, ids), draftId }),
      ),
    update: (id, values) =>
      withPhotos(values, (ids) => api.updateInsurancePlan(id, planToSend(values, ids))),
    onSaved: () => {
      sayNext(t("en", "phone.help.plan.saved"));
      go.back();
    },
    explain: async (err) => {
      const known = await insurancePlanProblem(err);
      if (known === "too_many_entries") return t("en", "insurance.tooMany");
      if (known === "photo_not_found") return t("en", "insurance.photo.gone");
      if (plan && isNotFound(err)) return t("en", "insurance.notFound");
      const now = (await changedSince(err)) as InsurancePlan | null;
      if (!now) return null;
      onNewer(now, form.values);
      return t("en", "insurance.changedElsewhere");
    },
  });
  useCarried(form, carried);
  const { values, busy } = form;
  const start = planValuesOf(plan);
  // A name that is there keeps its field, also while they clear it to type another one. Only a new
  // answer to who holds the plan can take an empty field away.
  const [keepsHolder, setKeepsHolder] = useState(false);
  if (values.holderName && !keepsHolder) setKeepsHolder(true);
  const isHeldByOther = values.relationToHolder !== null && values.relationToHolder !== "self";
  /** A fold says how much is in it, but not what. It opens for what is not saved yet. */
  const fold = (name: keyof typeof IN) => {
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const holds = IN[name];
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    const count = holds.filter((one) => isFilled(values[one])).length;
    const isTyped = holds.some(
      // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
      (one) => JSON.stringify(values[one]) !== JSON.stringify(start[one]),
    );
    return {
      title: t("en", `insurance.form.${name}`),
      summary: count > 0 ? t("en", "phone.help.filled", { count }) : undefined,
      holds,
      mustOpen: isTyped,
    };
  };
  const field = (name: PlanText, next?: PlanText) => ({
    name,
    next,
    label: planLabel(name),
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    value: values[name],
    onChange: (value: string) => form.set({ [name]: value }),
    problem: form.problemOf(name),
    disabled: busy,
    autoCorrect: false,
  });
  /** A number on a card, which must stay as it is typed. */
  const code = (name: PlanText, next?: PlanText) => ({
    ...field(name, next),
    autoCapitalize: "none" as const,
  });
  const phone = (name: PlanText, next?: PlanText) => ({
    ...field(name, next),
    keyboardType: "phone-pad" as const,
  });
  const date = (name: "startsOn" | "endsOn") => ({
    name,
    label: planLabel(name),
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    value: values[name],
    onChange: (value: PlanValues["startsOn"]) => form.set({ [name]: value }),
    problem: form.problemOf(name),
    needsDay: true,
    disabled: busy,
  });
  return (
    <Screen
      head="compact"
      title={t("en", plan ? "insurance.edit" : "insurance.add")}
      intro={t("en", "insurance.form.needed")}
      foot={<SaveFoot form={form} label={t("en", "action.save")} />}
    >
      {carried ? (
        <Note>
          <Said text={t("en", "insurance.changedElsewhere")} />
        </Note>
      ) : null}
      <OneChoice
        name="type"
        label={planLabel("type")}
        choices={TYPES.map((value) => ({ value, label: t("en", `insurance.type.${value}`) }))}
        value={values.type}
        onChange={(type) => form.set({ type: type ?? null })}
        problem={form.problemOf("type")}
        disabled={busy}
      />
      <TextField {...field("insurer")} hint={t("en", "insurance.insurer.hint")} />
      <Rows>
        {/* For a new plan it is open, because the number is what a counter asks for. */}
        <Fold {...fold("card")} startsOpen={!plan || plan.memberIdUnreadable}>
          <View style={styles.fields}>
            <TextField {...field("planName", "memberId")} />
            <TextField
              {...code("memberId", "groupNumber")}
              hint={t(
                "en",
                plan?.memberIdUnreadable
                  ? "insurance.memberId.unreadable"
                  : "insurance.memberId.hint",
              )}
            />
            <TextField {...code("groupNumber")} />
            <OneChoice
              name="relationToHolder"
              label={t("en", "insurance.relationToHolder")}
              choices={RELATIONS.map((value) => ({
                value,
                label: t("en", `insurance.holder.${value}`),
              }))}
              value={values.relationToHolder}
              onChange={(relation) => {
                setKeepsHolder(values.holderName !== "");
                form.set({ relationToHolder: relation ?? null });
              }}
              disabled={busy}
            />
            {/* Not for who holds it themselves, unless there is a name already. */}
            {isHeldByOther || keepsHolder ? <TextField {...field("holderName")} /> : null}
          </View>
        </Fold>
        <Fold {...fold("phones")}>
          <TextField {...phone("memberPhone", "providerPhone")} />
          <TextField {...phone("providerPhone")} />
        </Fold>
        <Fold {...fold("pharmacy")}>
          <TextField {...code("rxBin", "rxPcn")} hint={t("en", "insurance.rxBin.hint")} />
          <TextField {...code("rxPcn", "pharmacyPhone")} hint={t("en", "insurance.rxPcn.hint")} />
          <TextField {...phone("pharmacyPhone")} />
        </Fold>
        <Fold {...fold("dates")}>
          <DateField {...date("startsOn")} />
          <DateField {...date("endsOn")} />
        </Fold>
        <Fold {...fold("costs")}>
          <TextField
            {...field("deductible", "outOfPocketMax")}
            hint={t("en", "insurance.deductible.hint")}
          />
          <TextField
            {...field("outOfPocketMax", "copays")}
            hint={t("en", "insurance.outOfPocketMax.hint")}
          />
          <TextField {...field("copays")} hint={t("en", "insurance.copays.hint")} lines={3} />
        </Fold>
      </Rows>
      {plan?.isPrimary ? (
        <Text>{t("en", "insurance.main.is")}</Text>
      ) : (
        <ManyChoices
          label={t("en", "insurance.main")}
          hint={t("en", "insurance.main.hint")}
          stacked
          choices={[{ value: "yes", label: t("en", "insurance.main.label") }]}
          values={values.makeMain ? ["yes"] : []}
          onChange={(on) => form.set({ makeMain: on.length > 0 })}
          disabled={busy}
        />
      )}
      <PlanPhotos
        form={form}
        plan={plan}
        saved={(planId, side) => <Photo isPreview {...{ planId, side }} />}
        chosen={(uri, side) => (
          <Pictured isPreview uri={uri} name={t("en", `insurance.photo.${side}`)} />
        )}
      />
      <SavedAlready form={form} />
      {form.isChanged ? (
        <Button
          look="quiet"
          label={t("en", "form.discard")}
          disabled={busy}
          onPress={() => {
            throwAwayPhotos(form.now());
            form.discard();
          }}
        />
      ) : null}
    </Screen>
  );
}
