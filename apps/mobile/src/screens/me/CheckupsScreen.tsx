import { t, type CopyKey } from "@familia/copy";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import {
  aboutOf,
  everyInWords,
  missingInWords,
  nameOf,
  reasonInWords,
  timesInWords,
} from "../../lib/me/checkups";
import { useDates } from "../../lib/me/dates";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Heading, LoadFailed, Loading, OneChoice, Problem, Screen } from "../../ui";

import { AddForm, DoneForm, NextForm, whyRefused } from "./CheckupForms";
import { AskFirst, Folded, Said, styles } from "./parts";

import type { Checkup, Checkups, CheckupStatus, SexualHealthChanges } from "@familia/domain";

/** In the order of the screen. Within one, the status that waited longest comes first. */
const GROUPS: { title: CopyKey; has: CheckupStatus[] }[] = [
  { title: "checkups.group.due", has: ["overdue", "due"] },
  { title: "checkups.group.upcoming", has: ["upcoming"] },
  { title: "checkups.group.discuss", has: ["discuss"] },
  { title: "checkups.group.needsInfo", has: ["needs_info"] },
  { title: "checkups.group.upToDate", has: ["up_to_date"] },
  { title: "checkups.group.own", has: ["no_schedule"] },
];

const INTRO = {
  shown: null,
  not_reviewed: "checkups.noSuggestions",
  other_country: "checkups.otherCountry",
} as const;

/** Takes the list as it is after a change, and what to say about it. */
type OnChanged = (checkups: Checkups, said: CopyKey) => void;

/**
 * What may be due, why, and when it was done last. Only the person sees it. The API decides
 * which suggestions there are: those that no doctor has reviewed come only in the test version.
 */
export function CheckupsScreen() {
  const loaded = useLoad(() => api.getCheckups(), t("en", "checkups.failed"));
  /** The newer of the two: what was loaded, or the answer to a change here. */
  const [changed, setChanged] = useState<{ from: Checkups; to: Checkups } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { data, failed, reload } = loaded;
  const all = data && changed?.from === data ? changed.to : data;
  const onChanged: OnChanged = (checkups, text) => {
    if (data) setChanged({ from: data, to: checkups });
    setSaid(t("en", text));
  };
  return (
    <Screen intro={t("en", "checkups.subtitle")}>
      {failed ? (
        <LoadFailed message={failed} onRetry={() => void reload()} />
      ) : !all ? (
        <Loading />
      ) : (
        <>
          <Said text={said} />
          <All all={all} onChanged={onChanged} />
        </>
      )}
    </Screen>
  );
}

function All({ all, onChanged }: { all: Checkups; onChanged: OnChanged }) {
  const go = useGo();
  const [adds, setAdds] = useState(false);
  const isOpen = ({ status, isHidden }: Checkup) => status !== "not_applicable" && !isHidden;
  const others = all.checkups.filter(({ section }) => section !== "sexual");
  const sexual = all.checkups.filter(({ section }) => section === "sexual");
  const intro = INTRO[all.suggestions];
  const cards = (some: Checkup[]) =>
    some.map((one) => <CheckupCard key={one.id} checkup={one} onChanged={onChanged} />);
  /** What they don't need to see each time. */
  const folded = (title: CopyKey, some: Checkup[]) =>
    some.length === 0 ? null : (
      <Folded title={`${t("en", title)} (${some.length})`}>{cards(some)}</Folded>
    );
  const foldedParts = (some: Checkup[]) => (
    <>
      {folded(
        "checkups.group.notForYou",
        some.filter(({ status, isHidden }) => status === "not_applicable" && !isHidden),
      )}
      {folded(
        "checkups.group.hidden",
        some.filter(({ isHidden }) => isHidden),
      )}
    </>
  );
  return (
    <>
      <Card style={styles.gap}>
        {intro ? <Text>{t("en", intro)}</Text> : null}
        {all.hasUnreviewed ? (
          <>
            <Text style={styles.strong}>{t("en", "checkups.notReviewed")}</Text>
            <Text>{t("en", "checkups.notReviewedMore")}</Text>
          </>
        ) : null}
        {intro ? null : (
          <>
            <Text>{t("en", "checkups.notAll")}</Text>
            <Text>{t("en", "checkups.answersHint")}</Text>
            <Button
              look="second"
              label={t("en", "checkups.answersLink")}
              onPress={() => go.to("Health")}
            />
          </>
        )}
        <Text>{t("en", "checkups.symptoms")}</Text>
      </Card>
      {GROUPS.map(({ title, has }) => {
        const some = others
          .filter((one) => isOpen(one) && has.includes(one.status))
          .sort((a, b) => has.indexOf(a.status) - has.indexOf(b.status));
        const saysNone = has.includes("due") && all.suggestions === "shown";
        if (some.length === 0 && !saysNone) return null;
        return (
          <View key={title} style={styles.gap}>
            <Heading>{t("en", title)}</Heading>
            {some.length > 0 ? cards(some) : <Text>{t("en", "checkups.group.dueNone")}</Text>}
          </View>
        );
      })}
      {adds ? (
        <Card>
          <AddForm
            onSaved={(checkups) => {
              setAdds(false);
              onChanged(checkups, "checkups.add.saved");
            }}
            onCancel={() => setAdds(false)}
          />
        </Card>
      ) : (
        <Button look="second" label={t("en", "checkups.add.open")} onPress={() => setAdds(true)} />
      )}
      {foldedParts(others)}
      <SexualHealth all={all} onChanged={onChanged} />
      {all.sexualHealth.isOn ? (
        <>
          {cards(sexual.filter(isOpen))}
          {foldedParts(sexual)}
        </>
      ) : null}
    </>
  );
}

/**
 * One that the person added may have a name that others should not see. Then only its status is
 * there, until they open it.
 */
function CheckupCard({ checkup, onChanged }: { checkup: Checkup; onChanged: OnChanged }) {
  const go = useGo();
  const dates = useDates();
  const [isOpen, setIsOpen] = useState(checkup.section !== "own" || !checkup.isSensitive);
  const [form, setForm] = useState<"done" | "next" | null>(null);
  const name = nameOf(checkup);
  const { status, missing, sources } = checkup;
  const about = aboutOf(checkup);
  // The two questions about sexual health are on this screen. All others are health answers.
  const isAsked = missing.some(
    ({ fact, answer }) =>
      answer === "not_answered" && fact !== "sexually_active" && fact !== "higher_chance",
  );
  const formProps = {
    checkup,
    onCancel: () => setForm(null),
    onSaved: (all: Checkups) => {
      setForm(null);
      onChanged(all, "checkups.done.saved");
    },
  };
  const head = (
    <View style={styles.line}>
      <Heading level={3}>{isOpen ? name : t("en", "checkups.sensitive")}</Heading>
      <Text variant="bodySmall">{t("en", `checkups.status.${status}`)}</Text>
    </View>
  );
  if (!isOpen) {
    return (
      <Card style={styles.gap}>
        {head}
        <Text variant="bodySmall">{t("en", "checkups.sensitiveHint")}</Text>
        <Button
          look="second"
          label={t("en", "checkups.sensitiveOpen")}
          onPress={() => setIsOpen(true)}
        />
      </Card>
    );
  }
  return (
    <Card style={styles.gap}>
      {head}
      {about ? <Text>{about}</Text> : null}
      {timesInWords(checkup, dates).map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {missing.map((one) => (
        <Text key={one.fact}>{missingInWords(one)}</Text>
      ))}
      {sources.length > 0 ? <Why checkup={checkup} name={name} /> : null}
      {form === "done" ? <DoneForm {...formProps} /> : null}
      {form === "next" ? <NextForm {...formProps} /> : null}
      {form ? null : (
        <>
          {isAsked ? (
            <Button
              look="second"
              label={t("en", "checkups.answerNow")}
              onPress={() => go.to("Health")}
            />
          ) : null}
          {status === "not_applicable" ? null : (
            <Button
              look="second"
              label={t("en", "checkups.done.open")}
              accessibilityLabel={t("en", "checkups.done.openFor", { name })}
              onPress={() => setForm("done")}
            />
          )}
          <Folded title={t("en", "checkups.more")} label={`${t("en", "checkups.more")}: ${name}`}>
            <More checkup={checkup} onChanged={onChanged} onChange={() => setForm("next")} />
          </Folded>
        </>
      )}
    </Card>
  );
}

/** Where the rule is from, that nobody reviewed it, the answers that match it and how often. */
function Why({ checkup, name }: { checkup: Checkup; name: string }) {
  const { sources, isReviewed, reasons, missing } = checkup;
  const every = everyInWords(checkup.every, checkup.tests.length > 0);
  return (
    <>
      {sources.map(({ organization, url, date }) => (
        // Not a link: the app doesn't lead to other sites.
        <Text key={url} variant="bodySmall" emphasis="secondary">
          {t("en", "checkups.source", { organization, year: date.slice(0, 4) })}{" "}
          {url.replace("https://", "")}
        </Text>
      ))}
      {isReviewed ? null : (
        <Text variant="bodySmall" style={styles.strong}>
          {t("en", "checkups.notReviewed")}
        </Text>
      )}
      <Folded title={t("en", "checkups.why")} label={`${t("en", "checkups.why")} ${name}`}>
        {reasons.map((reason) => (
          <Text key={reason.fact}>{reasonInWords(reason)}</Text>
        ))}
        {missing.map((one) => (
          <Text key={one.fact}>{missingInWords(one)}</Text>
        ))}
        {every ? <Text>{every}</Text> : null}
      </Folded>
    </>
  );
}

function More({
  checkup,
  onChanged,
  onChange,
}: {
  checkup: Checkup;
  onChanged: OnChanged;
  onChange: () => void;
}) {
  const dates = useDates();
  const { busy, problem, send } = useSend();
  const { id, isHidden, done, section } = checkup;
  const name = nameOf(checkup);
  const why = (err: unknown) => whyFailed(err, t("en", "form.failed"));
  return (
    <>
      {done.length > 0 ? <Text style={styles.strong}>{t("en", "checkups.done.all")}</Text> : null}
      {done.map(({ id: dateId, on, test }) => {
        const date = dates.date(on.value);
        return (
          <View key={dateId} style={styles.gap}>
            <Text>{test ? `${date}, ${t("en", `checkups.test.${test}`)}` : date}</Text>
            <AskFirst
              open={t("en", "checkups.done.remove")}
              label={t("en", "checkups.done.removeFor", { date, name })}
              title={t("en", "checkups.done.removeTitle")}
              text={date}
              yes={t("en", "checkups.done.remove")}
              no={t("en", "checkups.delete.no")}
              why={why}
              onYes={async () =>
                onChanged(await api.deleteCheckupDate(dateId), "checkups.done.removed")
              }
            />
          </View>
        );
      })}
      <Button
        look="second"
        label={t("en", "checkups.change.open")}
        accessibilityLabel={t("en", "checkups.change.openFor", { name })}
        onPress={onChange}
      />
      <Button
        look="second"
        label={t("en", isHidden ? "checkups.showIt" : "checkups.hideIt")}
        accessibilityLabel={t("en", isHidden ? "checkups.showItFor" : "checkups.hideItFor", {
          name,
        })}
        busy={busy}
        onPress={() =>
          void send(
            () => api.changeCheckup({ checkup: id, isHidden: !isHidden }),
            (all) => onChanged(all, isHidden ? "checkups.shown" : "checkups.hidden"),
          )
        }
      />
      {section === "own" ? (
        <AskFirst
          open={t("en", "checkups.delete.open")}
          label={t("en", "checkups.delete.openFor", { name })}
          title={t("en", "checkups.delete.title")}
          text={t("en", "checkups.delete.body")}
          yes={t("en", "checkups.delete.open")}
          no={t("en", "checkups.delete.no")}
          why={why}
          onYes={async () => onChanged(await api.deleteCheckup(id), "checkups.delete.done")}
        />
      ) : null}
      <Problem text={problem} />
    </>
  );
}

/** Sends one choice, and says why if that fails. */
function useSend() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function send(request: () => Promise<Checkups>, onSaved: (all: Checkups) => void) {
    setBusy(true);
    setProblem(null);
    try {
      onSaved(await request());
    } catch (err) {
      setProblem((await whyRefused(err)) ?? whyFailed(err, t("en", "form.failed")));
    }
    setBusy(false);
  }
  return { busy, problem, send };
}

const ANSWERS = [
  { value: "yes", label: "checkups.sexual.yes" },
  { value: "no", label: "checkups.sexual.no" },
  { value: "skip", label: "checkups.sexual.skip" },
] as const;

/**
 * Nothing of it is there until the person asks for it. The questions come only with the
 * suggestions, which are the only thing that needs them.
 */
function SexualHealth({ all, onChanged }: { all: Checkups; onChanged: OnChanged }) {
  const { busy, problem, send } = useSend();
  const { isOn, isSexuallyActive, hasHigherChance } = all.sexualHealth;
  const choose = (changes: SexualHealthChanges, text: CopyKey) =>
    void send(
      () => api.chooseCheckups(changes),
      (checkups) => onChanged(checkups, text),
    );
  const question = (
    name: "isSexuallyActive" | "hasHigherChance",
    label: CopyKey,
    answer: boolean | null,
    hint?: CopyKey,
  ) => (
    <OneChoice<"yes" | "no" | "skip">
      label={t("en", label)}
      hint={hint && t("en", hint)}
      needed
      choices={ANSWERS.map((one) => ({ value: one.value, label: t("en", one.label) }))}
      value={answer === null ? "skip" : answer ? "yes" : "no"}
      onChange={(next) =>
        choose({ [name]: next === "skip" ? null : next === "yes" }, "checkups.sexual.saved")
      }
      disabled={busy}
    />
  );
  return (
    <Card style={{ gap: 16 }}>
      <Heading>{t("en", "checkups.sexual.title")}</Heading>
      {isOn ? null : <Text>{t("en", "checkups.sexual.offer")}</Text>}
      {isOn && all.suggestions === "shown" ? (
        <>
          {question("isSexuallyActive", "checkups.sexual.active", isSexuallyActive)}
          {question(
            "hasHigherChance",
            "checkups.sexual.chance",
            hasHigherChance,
            "checkups.sexual.chanceHint",
          )}
        </>
      ) : null}
      {isOn ? <Text variant="bodySmall">{t("en", "checkups.sexual.offHint")}</Text> : null}
      <Button
        look="second"
        label={t("en", isOn ? "checkups.sexual.turnOff" : "checkups.sexual.turnOn")}
        busy={busy}
        onPress={() =>
          choose({ isOn: !isOn }, isOn ? "checkups.sexual.isOff" : "checkups.sexual.isOn")
        }
      />
      <Problem text={problem} />
    </Card>
  );
}
