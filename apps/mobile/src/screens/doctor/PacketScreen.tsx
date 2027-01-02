import { t } from "@familia/copy";
import { PacketSection, type PacketChoices } from "@familia/domain";
import {
  isPacketIncomplete,
  isPrinted,
  NO_PACKET,
  packetToSend,
  unprintableRecords,
  type PacketDraft,
} from "@familia/records";
import { packetProblem, type PacketProblem } from "@familia/sdk";
import { useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { api } from "../../lib/api";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import { canShareFiles, keepSummary, shareSummary, throwAwaySummary } from "../../lib/summary";
import { useHere } from "../../lib/use-here";
import { openWebsite } from "../../lib/website";
import { whyFailed, whyTooLong } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import {
  Button,
  IntoView,
  ManyChoices,
  Note,
  Part,
  Problem,
  Row,
  Rows,
  Said,
  Screen,
  Text,
  TextField,
  useLoad,
  usePage,
  WhenLoaded,
} from "../../ui";

import { styles } from "./parts";
import { SensitiveChoices } from "./SensitiveChoices";

const REASON = "reason";

/** A summary as a PDF, to print or to send: what goes in, what is left out, and where it goes. */
export function PacketScreen() {
  const loaded = useLoad(() => api.getPacketChoices(), t("en", "packet.loadFailed"));
  const { withFreshAuth, freshAuth } = useFreshAuth();
  // The copy of the app goes when they leave, and never just because the sheet closed.
  useEffect(() => throwAwaySummary, []);
  return (
    <Screen intro={[t("en", "packet.intro"), t("en", "packet.neverIn")].join(" ")}>
      {freshAuth}
      <View style={freshAuth ? styles.away : undefined}>
        <WhenLoaded of={loaded}>
          {(choices) => (
            <Form choices={choices} reload={loaded.reload} withFreshAuth={withFreshAuth} />
          )}
        </WhenLoaded>
      </View>
    </Screen>
  );
}

type Made = { uri: string; isIncomplete: boolean };
type Wrong = PacketProblem | string;

function Form({
  choices,
  reload,
  withFreshAuth,
}: {
  choices: PacketChoices;
  reload: () => Promise<void>;
  withFreshAuth: ReturnType<typeof useFreshAuth>["withFreshAuth"];
}) {
  const [draft, setDraft] = useState<PacketDraft>(NO_PACKET);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [reasonProblem, setReasonProblem] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [notShared, setNotShared] = useState(false);
  const [canShare, setCanShare] = useState(true);
  const { showField } = usePage();
  const isHere = useHere();
  useEffect(() => {
    void canShareFiles().then(setCanShare);
  }, []);

  const { left, chosen } = draft;
  /** What was made is not what the page shows any more. */
  function set(some: Partial<PacketDraft>) {
    setDraft({ ...draft, ...some });
    setMade(null);
  }

  function wrongReason(text: string) {
    setReasonProblem(text);
    showField(REASON, text);
  }

  async function share(uri: string) {
    setNotShared(false);
    try {
      await shareSummary(uri);
    } catch {
      setNotShared(true);
    }
  }

  async function explain(err: unknown) {
    const why = await packetProblem(err);
    if (why?.is === "choiceChanged") await reload();
    if (why?.is !== "unprintable") {
      return setWrong(why ?? whyFailed(err, t("en", "packet.failed")));
    }
    // The reason has its own message, below the field.
    const places = why.places.filter(({ kind }) => kind !== "reason");
    if (places.length > 0) setWrong({ ...why, places });
    if (places.length < why.places.length) wrongReason(t("en", "packet.unprintable.reason"));
  }

  async function onMake() {
    setWrong(null);
    setMade(null);
    setNotShared(false);
    setReasonProblem(null);
    const tooLong = whyTooLong(t("en", "packet.reason"), draft.reason, "packetReason");
    if (tooLong) return wrongReason(tooLong);
    setBusy(true);
    let uri: string | null = null;
    try {
      const date = new Date().toISOString().slice(0, 10);
      uri = await keepSummary(t("en", "packet.fileName", { date }), async () => {
        const answer = await withFreshAuth(() =>
          api.generateDoctorPacket(packetToSend(choices, draft)),
        );
        return answer?.result ?? null;
      });
    } catch (err) {
      await explain(err);
    }
    if (!isHere()) return;
    setBusy(false);
    if (!uri) return;
    setMade({ uri, isIncomplete: isPacketIncomplete(choices, draft) });
    await share(uri);
  }

  return (
    <View style={styles.parts}>
      <TextField
        label={t("en", "packet.reason")}
        hint={t("en", "packet.reason.hint")}
        value={draft.reason}
        onChange={(reason) => {
          setReasonProblem(null);
          set({ reason });
        }}
        problem={reasonProblem}
        name={REASON}
        disabled={busy}
      />
      <View style={styles.part}>
        <ManyChoices
          stacked
          label={t("en", "packet.sections")}
          hint={t("en", "packet.sections.hint")}
          choices={PacketSection.options.map((section) => ({
            value: section,
            label: t("en", `packet.section.${section}`),
          }))}
          values={PacketSection.options.filter((section) => !left.includes(section))}
          onChange={(wanted) =>
            set({ left: PacketSection.options.filter((section) => !wanted.includes(section)) })
          }
          disabled={busy}
        />
        {left.includes("allergies") ? (
          <Note>
            <Text strong>{t("en", "packet.noAllergies")}</Text>
          </Note>
        ) : null}
      </View>
      <Sensitive
        {...{ choices, left, chosen }}
        onChange={(next) => set({ chosen: next })}
        disabled={busy}
      />
      {choices.unchecked.length > 0 ? <Text>{t("en", "packet.unchecked")}</Text> : null}
      {choices.nameByHand ? <Text>{t("en", "packet.nameByHand")}</Text> : null}
      <View style={styles.part}>
        {wrong ? <WhyNone key={typeof wrong === "string" ? wrong : wrong.is} why={wrong} /> : null}
        {canShare ? (
          <Button
            label={t("en", "packet.make")}
            busy={busy}
            busyLabel={t("en", "packet.making")}
            onPress={() => void onMake()}
          />
        ) : (
          <>
            <Text>{t("en", "phone.packet.cantShare")}</Text>
            <Button
              role="link"
              label={t("en", "phone.openWebsite")}
              onPress={() => void openWebsite("/packet")}
            />
          </>
        )}
        {made ? (
          <IntoView key={made.uri}>
            <View style={styles.part}>
              <Said
                text={t(
                  "en",
                  made.isIncomplete ? "phone.packet.madeIncomplete" : "phone.packet.made",
                )}
              />
              <Text>{t("en", "phone.packet.about")}</Text>
              <Problem text={notShared ? t("en", "phone.card.shareFailed") : null} />
              <Button
                look="second"
                label={t("en", "phone.packet.share")}
                onPress={() => void share(made.uri)}
              />
            </View>
          </IntoView>
        ) : null}
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "packet.logged")}
        </Text>
      </View>
    </View>
  );
}

/** What is sensitive, and always how much of it is left out. */
function Sensitive({
  choices: { items },
  left,
  chosen,
  onChange,
  disabled,
}: {
  choices: PacketChoices;
  left: PacketSection[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
  disabled: boolean;
}) {
  if (items.length === 0) {
    return (
      <Part title={t("en", "packet.sensitive")}>
        <Text emphasis="secondary">{t("en", "packet.sensitive.none")}</Text>
      </Part>
    );
  }
  const missing = items.filter((item) => !isPrinted(item, { left, chosen }));
  const count = missing.length;
  const isAllergyMissing =
    !left.includes("allergies") && missing.some(({ kind }) => kind === "allergy");
  return (
    <View style={styles.part}>
      <SensitiveChoices
        items={items}
        about={t("en", "packet.sensitive.about")}
        isOff={({ section }) => section !== null && left.includes(section)}
        offText={t("en", "packet.sensitive.sectionOff")}
        withNotes={!left.includes("notes")}
        {...{ chosen, onChange, disabled }}
      />
      {count > 0 ? (
        <Text strong accessibilityLiveRegion="polite">
          {count === 1
            ? t("en", "packet.sensitive.leftOut.one")
            : t("en", "packet.sensitive.leftOut.many", { count })}
        </Text>
      ) : null}
      {isAllergyMissing ? <Text>{t("en", "packet.sensitive.allergyLeftOut")}</Text> : null}
    </View>
  );
}

/** Why there is no PDF. Where records have to be changed, each is a way to its page. */
function WhyNone({ why }: { why: Wrong }) {
  const go = useGo();
  const text = typeof why === "string" ? why : textOf(why);
  useEffect(() => AccessibilityInfo.announceForAccessibility(text), [text]);
  const places = typeof why !== "string" && why.is === "unprintable" ? why.places : [];
  const records = unprintableRecords(places);
  return (
    <IntoView>
      <View style={styles.part}>
        <Problem text={text} />
        {records.length > 0 ? (
          <Rows>
            {records.map(({ kind, id, text: title }) => (
              <Row
                key={id}
                title={title}
                onPress={() => go.to(recordRoutes(kind).one, { kind, id })}
              />
            ))}
          </Rows>
        ) : null}
        {places.some(({ kind }) => kind === "answer") ? (
          <Rows>
            <Row title={t("en", "packet.unprintable.answer")} onPress={() => go.to("Health")} />
          </Rows>
        ) : null}
        {places.some(({ sensitive }) => sensitive) ? (
          <Text>{t("en", "packet.unprintable.sensitive")}</Text>
        ) : null}
      </View>
    </IntoView>
  );
}

function textOf(problem: PacketProblem): string {
  switch (problem.is) {
    case "unprintable":
      return t("en", "packet.unprintable");
    case "choiceChanged":
      return t("en", "packet.choiceChanged");
    case "tooLarge":
      return t("en", "packet.tooLarge");
    case "tooMany":
      return problem.seconds > 60
        ? t("en", "phone.packet.tooMany", { minutes: Math.ceil(problem.seconds / 60) })
        : t("en", "packet.oneAtATime");
  }
}
