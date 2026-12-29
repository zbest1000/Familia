import { t, type CopyKey } from "@familia/copy";
import { todayHere } from "@familia/domain";
import { mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useNavigation } from "@react-navigation/native";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import {
  aboutOf,
  addressToRead,
  everyInWords,
  hearAdded,
  isUnanswered,
  missingInWords,
  nameOf,
  reasonInWords,
  tellAdded,
  timesInWords,
} from "../../lib/me/checkups";
import { useDates, type Dates } from "../../lib/me/dates";
import { useLoad } from "../../lib/use-load";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Add,
  Button,
  colors,
  Empty,
  OneChoice,
  Part,
  Problem,
  Rows,
  Screen,
  Text,
  useLargeText,
  WhenLoaded,
  Whole,
  type TagLook,
  InRows,
} from "../../ui";
import { VERY_LARGE } from "../../ui/Row";

import { AskQuietly, CareFold, Lines, SaidHere, useHasDraft, useWhenLeft } from "./care-parts";
import { AddForm, DoneForm, NextForm, whyRefused } from "./CheckupForms";
import { Folded, styles } from "./parts";

import type { ScreenProps } from "../../features/types";
import type { Checkup, Checkups, CheckupStatus, SexualHealthChanges } from "@familia/domain";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

/** Within a group, what comes first. What needs an answer or a doctor has no date, so it is later. */
const DUE: CheckupStatus[] = ["overdue", "due"];
const LATER: CheckupStatus[] = ["upcoming", "discuss", "up_to_date", "no_schedule"];
/** It may well be due: nobody knows before they answer. */
const UNKNOWN: CheckupStatus[] = ["needs_info"];

const INTRO = {
  shown: null,
  not_reviewed: "checkups.noSuggestions",
  other_country: "checkups.otherCountry",
} as const;

/** Where on the screen something is said: at a checkup by its id, or at one of these. */
type Place = string;
const [TOP, SEXUAL] = ["#top", "#sexual"];
type Asked = "isSexuallyActive" | "hasHigherChance";
/** At a question about sexual health, which stands below all of those checkups. */
const atQuestion = (name: Asked): Place => `${SEXUAL}:${name}`;
/** Takes the list as it is after a change, what to say about it, and where. */
type OnChanged = (checkups: Checkups, said: CopyKey, place: Place) => void;
/** `turn` is another one each time: two dates can be removed one after the other. */
type Said = { text: string; place: Place; turn: number } | null;

type Params = {
  /** The page where one is added, for the list with this name. Without it, a list. */
  addFor?: string;
};

/**
 * The list, or over it the page where they add one of their own. That is one more page in the
 * navigator, so the arrow of the header and the swipe of an iPhone lead back to the list.
 */
export function CheckupsScreen({ route }: Partial<ScreenProps<Params>>) {
  // The navigator gives no `params` to a page that was opened without any.
  const addFor = (route?.params as Params | undefined)?.addFor;
  return addFor ? <AddPage list={addFor} /> : <ListPage />;
}

function AddPage({ list }: { list: string }) {
  const go = useGo();
  const [isLeft, setLeft] = useState(false);
  const isGone = useRef(false);
  // The name alone can be sensitive. What they typed is kept, and is there when they add again.
  useWhenLeft(() => {
    // A phone says more than once that they leave. Going back twice would also close the list.
    if (isGone.current) return;
    isGone.current = true;
    // At once: the page may still be seen while it moves away.
    setLeft(true);
    go.back();
  });
  if (isLeft) return <Screen head="none">{null}</Screen>;
  return (
    <AddForm
      onSaved={(next) => {
        tellAdded(list, next);
        go.back();
      }}
      onCancel={go.back}
    />
  );
}

/**
 * What may be due, why, and when it was done last. Only the person sees it. The API decides
 * which suggestions there are: those that no doctor has reviewed come only in the test version.
 */
function ListPage() {
  const navigation = useNavigation<NativeStackNavigationProp<{ Checkups: Params }>>();
  const id = useId();
  const loaded = useLoad(() => api.getCheckups(), t("en", "checkups.failed"));
  /** The newer of the two: what was loaded, or the answer to a change here. */
  const [changed, setChanged] = useState<{ from: Checkups; to: Checkups } | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const turn = useRef(0);
  /** How many were added here. The list begins anew with each, at the new one. */
  const [added, setAdded] = useState(0);
  const { data, failed } = loaded;
  const list = changed && changed.from === data ? changed.to : data;
  const add = () => {
    setSaid(null);
    // Not `navigate`, which would only change this page.
    navigation.push("Checkups", { addFor: id });
  };
  // Where there is nothing yet, the page has a main button for it. Until we know, it stands here.
  const canAdd = list ? !isEmpty(list) : !failed;
  const onChanged: OnChanged = (checkups, text, place) => {
    if (data) setChanged({ from: data, to: checkups });
    turn.current++;
    setSaid({ text: t("en", text), place, turn: turn.current });
  };
  const hear = useRef((_: Checkups) => {});
  hear.current = (next) => {
    const one = list && next.checkups.find(({ id }) => !list.checkups.some((old) => old.id === id));
    // At the new one, which is open then. One that is covered stays so.
    const isShown = one && !isCovered(one) && !isSexual(one);
    onChanged(next, "checkups.add.saved", isShown ? one.id : TOP);
    setAdded((count) => count + 1);
  };
  useEffect(() => hearAdded(id, (next) => hear.current(next)), [id]);
  return (
    <Screen
      parts
      intro={t("en", "checkups.subtitle")}
      action={
        canAdd ? (
          <Add label={t("en", "phone.ui.add")} name={t("en", "checkups.add.open")} onPress={add} />
        ) : undefined
      }
    >
      <WhenLoaded of={loaded}>
        {(all) => (
          <All
            key={added}
            all={changed?.from === all ? changed.to : all}
            said={said}
            onAdd={add}
            reload={loaded.reload}
            onQuiet={() => setSaid(null)}
            onChanged={onChanged}
          />
        )}
      </WhenLoaded>
    </Screen>
  );
}

type FormName = "done" | "next";
/** One may have a name that others should not see. Of those about sexual health, all have. */
const isCovered = ({ section, isSensitive }: Checkup) => section === "own" && isSensitive;
const isSexual = ({ section }: Checkup) => section === "sexual";
/** Those about sexual health are on their own, and say nothing here. */
const isEmpty = ({ checkups }: Checkups) => checkups.every(isSexual);

function All({
  all,
  said,
  onAdd,
  reload,
  onQuiet,
  onChanged,
}: {
  all: Checkups;
  said: Said;
  onAdd: () => void;
  reload: () => Promise<void>;
  /** They go on with something else. */
  onQuiet: () => void;
  onChanged: OnChanged;
}) {
  const { checkups } = all;
  const go = useGo();
  const hasDraft = useHasDraft();
  const formOf = (id: string): FormName | null =>
    hasDraft(`checkup:done:${id}`) ? "done" : hasDraft(`checkup:next:${id}`) ? "next" : null;
  // What they had begun is there again, but nothing sensitive before they ask for it.
  const [begun] = useState(
    () => checkups.find((one) => !isCovered(one) && !isSexual(one) && formOf(one.id))?.id ?? null,
  );
  // One that they just added comes first.
  const [first] = useState(
    () => checkups.find(({ id }) => id === said?.place && said.place !== TOP)?.id ?? begun,
  );
  const [open, setOpen] = useState(first);
  const [form, setForm] = useState(() => (first === null ? null : formOf(first)));
  const [groups, setGroups] = useState<readonly string[]>([]);
  /** One closed when another one opened, so the page moved. */
  const [hasMoved, setMoved] = useState(false);

  function show(id: string | null) {
    onQuiet();
    setMoved(open !== null);
    setOpen(id);
    setForm(id === null ? null : formOf(id));
  }
  function showGroup(name: string, isOpen: boolean, some: Checkup[] = []) {
    setGroups((before) => [...before.filter((one) => one !== name), ...(isOpen ? [name] : [])]);
    if (!isOpen && some.some(({ id }) => id === open)) show(null);
  }
  useWhenLeft(() => {
    showGroup(SEXUAL, false, checkups.filter(isSexual));
    if (checkups.some((one) => one.id === open && isCovered(one))) show(null);
  });
  const change: OnChanged = (next, text, place) => {
    setMoved(false);
    setForm(null);
    if (place === TOP) setOpen(null);
    onChanged(next, text, place);
  };
  const saidAt = (place: Place) =>
    said?.place === place ? <SaidHere key={said.turn} text={said.text} /> : null;

  /** `isSaid`: the title above them says their status. */
  const lines = (some: Checkup[], isSaid = false) =>
    some.map((one) => (
      <CheckupFold
        key={one.id}
        checkup={one}
        isSaid={isSaid}
        isOpen={open === one.id}
        onOpen={(isOpen) => show(isOpen ? one.id : null)}
        comes={hasMoved && form === null}
        said={saidAt(one.id)}
        form={form}
        setForm={(next) => {
          onQuiet();
          setForm(next);
        }}
        onChanged={change}
        reload={reload}
      />
    ));
  const inGroup = (some: Checkup[], has: CheckupStatus[]) =>
    some
      .filter(({ status, isHidden }) => !isHidden && has.includes(status))
      .sort((a, b) => has.indexOf(a.status) - has.indexOf(b.status));
  /** What they don't need to see each time. */
  const foldedGroups = (some: Checkup[], of: string) =>
    (
      [
        ["checkups.group.notForYou", inGroup(some, ["not_applicable"])],
        ["checkups.group.hidden", some.filter(({ isHidden }) => isHidden)],
      ] as const
    ).flatMap(([title, theirs]) => {
      const name = `${of}${title}`;
      return theirs.length === 0
        ? []
        : [
            <CareFold
              key={name}
              title={`${t("en", title)} (${theirs.length})`}
              isOpen={groups.includes(name) || theirs.some(({ id }) => id === open)}
              onOpen={(isOpen) => showGroup(name, isOpen, theirs)}
              flush
            >
              <Lines>{lines(theirs, title === "checkups.group.notForYou")}</Lines>
            </CareFold>,
          ];
    });

  // In one place, whatever their status is: a group would tell it before they open one.
  const covered = checkups.filter(isCovered);
  const others = checkups.filter((one) => !isSexual(one) && !isCovered(one));
  const sexual = checkups.filter(isSexual);
  const due = inGroup(others, DUE);
  const unknown = inGroup(others, UNKNOWN);
  const unanswered = unknown.filter(isUnanswered);
  /** They said that they don't know, or would rather not say. Nobody asks them again. */
  const cantTell = unknown.filter((one) => !isUnanswered(one));
  const later = inGroup(others, LATER);
  const folded = foldedGroups(others, "");
  const intro = INTRO[all.suggestions];
  // Whatever is due in there, or not. So it says no more than the closed lines do.
  const hasUncounted =
    all.sexualHealth.isOn || covered.length > 0 || others.some(({ isHidden }) => isHidden);
  return (
    <>
      {saidAt(TOP)}
      <View style={styles.gap}>
        {intro ? <Text>{t("en", intro)}</Text> : null}
        {all.hasUnreviewed ? (
          <View style={styles.line}>
            <Text strong>{t("en", "checkups.notReviewed")}</Text>
            <Text>{t("en", "checkups.notReviewedMore")}</Text>
          </View>
        ) : null}
        <Text>{t("en", "phone.care.feelsWrong")}</Text>
      </View>
      {due.length > 0 || all.suggestions === "shown" ? (
        <Part title={t("en", "checkups.group.due")}>
          {due.length > 0 ? (
            <Rows>{lines(due)}</Rows>
          ) : (
            <Text>
              {unknown.length > 0
                ? [
                    t("en", "phone.care.dueNone.known"),
                    ...(hasUncounted ? [t("en", "phone.care.dueNone.uncounted")] : []),
                  ].join(" ")
                : t("en", hasUncounted ? "phone.care.dueNone.others" : "checkups.group.dueNone")}
            </Text>
          )}
        </Part>
      ) : null}
      {unanswered.length > 0 ? (
        <Part title={t("en", "phone.care.needsInfo")}>
          <Text>{t("en", "phone.care.needsInfo.about")}</Text>
          {unanswered.some(isAsked) ? (
            <Button
              look="second"
              label={t("en", "phone.care.answerNow")}
              onPress={() => go.to("Health")}
            />
          ) : null}
          <Rows>{lines(unanswered, true)}</Rows>
        </Part>
      ) : null}
      {cantTell.length > 0 ? (
        <Part title={t("en", "phone.care.cantTell")}>
          <Text>{t("en", "phone.care.cantTell.about")}</Text>
          <Rows>{lines(cantTell, true)}</Rows>
        </Part>
      ) : null}
      {isEmpty(all) ? (
        <Empty text={t("en", "phone.care.noCheckups")}>
          <Button label={t("en", "checkups.add.open")} onPress={onAdd} />
        </Empty>
      ) : null}
      {later.length > 0 ? (
        <Part title={t("en", "phone.care.later")}>
          <Rows>{lines(later)}</Rows>
        </Part>
      ) : null}
      {folded.length > 0 ? <Rows>{folded}</Rows> : null}
      <SexualHealth
        all={all}
        covered={lines(covered)}
        saidAt={saidAt}
        isOpen={groups.includes(SEXUAL)}
        onOpen={(isOpen) => {
          onQuiet();
          showGroup(SEXUAL, isOpen, sexual);
        }}
        onChanged={change}
      >
        {lines(inGroup(sexual, [...DUE, ...UNKNOWN, ...LATER]))}
        {foldedGroups(sexual, SEXUAL)}
      </SexualHealth>
      {intro ? null : (
        <View style={styles.gap}>
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "checkups.notAll")} {t("en", "checkups.answersHint")}
          </Text>
          <Button look="quiet" label={t("en", "health.title")} onPress={() => go.to("Health")} />
        </View>
      )}
    </>
  );
}

/** Its status, or the day that it is planned for. Nothing here is red: late is no danger. */
function tagOf(
  checkup: Checkup,
  dates: Dates,
  isSaid: boolean,
): { text: string; look: TagLook } | undefined {
  const { next } = checkup;
  // No "Answer needed" where they gave one, such as "I'd rather not say".
  const isAnswered = checkup.status === "needs_info" && !isUnanswered(checkup);
  const status = isAnswered ? "discuss" : checkup.status;
  const isDue = DUE.includes(status);
  const hasDay = !isDue && status !== "not_applicable" && next !== null && next >= todayHere();
  if (isSaid && !hasDay) return undefined;
  return {
    text: hasDay ? dates.date(next) : t("en", `checkups.status.${status}`),
    look: isDue ? "soon" : "quiet",
  };
}

type FoldProps = {
  checkup: Checkup;
  isSaid: boolean;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  comes: boolean;
  said: ReactNode;
  form: FormName | null;
  setForm: (form: FormName | null) => void;
  onChanged: OnChanged;
  reload: () => Promise<void>;
};

function CheckupFold({ isSaid, isOpen, onOpen, comes, ...inside }: FoldProps) {
  const dates = useDates();
  const { checkup } = inside;
  // Not its name, nor its status or date, until they open it.
  if (isCovered(checkup) && !isOpen) {
    return (
      <CareFold
        kind="covered"
        title={t("en", "checkups.sensitive")}
        note={t("en", "checkups.sensitiveHint")}
        label={t("en", "checkups.sensitiveOpen")}
        isOpen={false}
        onOpen={onOpen}
      >
        {null}
      </CareFold>
    );
  }
  return (
    <CareFold
      title={nameOf(checkup)}
      tag={tagOf(checkup, dates, isSaid)}
      {...{ isOpen, onOpen, comes }}
    >
      <Inside {...inside} />
    </CareFold>
  );
}

/** The two questions about sexual health are on this screen. All others are health answers. */
const isAsked = ({ missing }: Checkup) =>
  missing.some(
    ({ fact, answer }) =>
      answer === "not_answered" && fact !== "sexually_active" && fact !== "higher_chance",
  );

function Inside({
  checkup,
  said,
  form,
  setForm,
  onChanged,
  reload,
}: Omit<FoldProps, "isSaid" | "isOpen" | "onOpen" | "comes">) {
  const go = useGo();
  const dates = useDates();
  const name = nameOf(checkup);
  const about = aboutOf(checkup);
  const { id, status } = checkup;
  const formProps = {
    checkup,
    onCancel: () => setForm(null),
    onSaved: (all: Checkups) => onChanged(all, "checkups.done.saved", id),
  };
  return (
    <>
      {said}
      <View style={styles.gap}>
        {about ? <Text>{about}</Text> : null}
        {timesInWords(checkup, dates).map((line) => (
          <Text key={line}>{line}</Text>
        ))}
      </View>
      <Why checkup={checkup} />
      {form === "done" ? <DoneForm {...formProps} /> : null}
      {form === "next" ? <NextForm {...formProps} /> : null}
      {form ? null : (
        <>
          {isAsked(checkup) ? (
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
          {/* In a frame of its own, so that it doesn't look like one more checkup. */}
          <InRows value={false}>
            <Folded
              title={t("en", "phone.care.checkup.more")}
              label={`${t("en", "phone.care.checkup.more")}: ${name}`}
            >
              <More {...{ checkup, onChanged, reload }} onChange={() => setForm("next")} />
            </Folded>
          </InRows>
        </>
      )}
    </>
  );
}

/** The answers that match it and how often, where the rule is from, and that nobody reviewed it. */
function Why({ checkup }: { checkup: Checkup }) {
  const { sources, isReviewed, reasons, missing } = checkup;
  const every = everyInWords(checkup.every, checkup.tests.length > 0);
  const why = [
    ...reasons.map((one) => reasonInWords(one)),
    ...missing.map((one) => missingInWords(one)),
    ...(every ? [every] : []),
  ];
  if (sources.length === 0) return why.map((line) => <Text key={line}>{line}</Text>);
  return (
    <>
      <View style={styles.line}>
        <Text strong>{t("en", "checkups.why")}</Text>
        {why.map((line) => (
          <Text key={line}>{line}</Text>
        ))}
      </View>
      <View style={styles.line}>
        {sources.map(({ organization, url, date }) => {
          const source = t("en", "checkups.source", { organization, year: date.slice(0, 4) });
          const address = url.replace("https://", "");
          return (
            // Not a link: the app doesn't lead to other sites.
            <Text
              key={url}
              variant="bodySmall"
              emphasis="secondary"
              accessibilityLabel={`${source} ${address}`}
            >
              {source} {addressToRead(address)}
            </Text>
          );
        })}
        {isReviewed ? null : (
          <Text variant="bodySmall" strong>
            {t("en", "checkups.notReviewed")}
          </Text>
        )}
      </View>
    </>
  );
}

const whyNotChanged = (err: unknown) =>
  whyNotSurelySaved(err, { failed: t("en", "form.failed"), unsure: t("en", "vault.switchUnsure") });
const whyNotRemoved = (err: unknown) =>
  whyNotSurelySaved(err, {
    failed: t("en", "health.relatives.removeFailed"),
    unsure: t("en", "health.relatives.removeUnsure"),
  });

function More({
  checkup,
  onChanged,
  onChange,
  reload,
}: {
  checkup: Checkup;
  onChanged: OnChanged;
  reload: () => Promise<void>;
  onChange: () => void;
}) {
  const dates = useDates();
  const isLarge = useLargeText();
  const { busy, problem, isUnsure, send } = useSend();
  const { id, isHidden, done, section } = checkup;
  const name = nameOf(checkup);
  const again = (err: unknown) =>
    mayHaveWorked(err)
      ? { label: t("en", "record.lookAgain"), onPress: () => void reload() }
      : undefined;
  return (
    <>
      {done.length > 0 ? (
        <View>
          <Text strong>{t("en", "checkups.done.all")}</Text>
          {done.map(({ id: dateId, on, test }) => {
            const date = dates.date(on.value);
            return (
              <View key={dateId} style={[own.date, !isLarge && own.beside]}>
                <Text style={isLarge ? {} : own.words}>
                  {test ? `${date}, ${t("en", `checkups.test.${test}`)}` : date}
                </Text>
                <AskQuietly
                  open={t("en", "checkups.done.remove")}
                  label={t("en", "checkups.done.removeFor", { date, name })}
                  title={t("en", "checkups.done.removeTitle")}
                  text={date}
                  yes={t("en", "checkups.done.remove")}
                  no={t("en", "checkups.delete.no")}
                  why={whyNotRemoved}
                  again={again}
                  onYes={async () =>
                    onChanged(await api.deleteCheckupDate(dateId), "checkups.done.removed", id)
                  }
                />
              </View>
            );
          })}
        </View>
      ) : null}
      <View style={styles.buttons}>
        <Button
          look="quiet"
          label={t("en", "checkups.change.title")}
          accessibilityLabel={`${t("en", "checkups.change.title")}: ${name}`}
          onPress={onChange}
        />
        <Button
          look="quiet"
          label={t("en", isHidden ? "checkups.showIt" : "checkups.hideIt")}
          accessibilityLabel={t("en", isHidden ? "checkups.showItFor" : "checkups.hideItFor", {
            name,
          })}
          busy={busy}
          onPress={() =>
            void send(
              () => api.changeCheckup({ checkup: id, isHidden: !isHidden }),
              (all) =>
                isHidden
                  ? onChanged(all, "checkups.shown", id)
                  : onChanged(
                      all,
                      isCovered(checkup) ? "phone.care.hidden.sensitive" : "checkups.hidden",
                      section === "sexual" ? SEXUAL : TOP,
                    ),
            )
          }
        />
        {section === "own" ? (
          <AskQuietly
            open={t("en", "checkups.delete.open")}
            label={t("en", "checkups.delete.openFor", { name })}
            title={t("en", "checkups.delete.title")}
            text={t("en", "phone.care.checkup.delete")}
            yes={t("en", "checkups.delete.open")}
            no={t("en", "checkups.delete.no")}
            why={whyNotRemoved}
            again={again}
            onYes={async () => onChanged(await api.deleteCheckup(id), "checkups.delete.done", TOP)}
          />
        ) : null}
      </View>
      <Problem {...{ text: problem, isUnsure }} />
    </>
  );
}

/** Sends one choice, and says why if that fails, or if nobody knows. */
function useSend() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isUnsure, setUnsure] = useState(false);
  async function send(request: () => Promise<Checkups>, onSaved: (all: Checkups) => void) {
    setBusy(true);
    setProblem(null);
    try {
      onSaved(await request());
    } catch (err) {
      setUnsure(mayHaveWorked(err));
      setProblem((await whyRefused(err)) ?? whyNotChanged(err));
    }
    setBusy(false);
  }
  return { busy, problem, isUnsure, send };
}

const ANSWERS = [
  { value: true, label: "checkups.sexual.yes" },
  { value: false, label: "checkups.sexual.no" },
] as const;

/**
 * Nothing of it is there until the person asks for it, and after that it is covered: its answers
 * and its checkups. The questions come only with the suggestions, which alone need them.
 */
function SexualHealth({
  all,
  covered,
  saidAt,
  isOpen,
  onOpen,
  onChanged,
  children,
}: {
  all: Checkups;
  /** Others that are covered too, which stand in the same frame. */
  covered: ReactNode[];
  saidAt: (place: Place) => ReactNode;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  onChanged: OnChanged;
  children: ReactNode[][];
}) {
  const isVeryLarge = useLargeText(VERY_LARGE);
  const { busy, problem, isUnsure, send } = useSend();
  const { isOn, isSexuallyActive, hasHigherChance } = all.sexualHealth;
  const title = t("en", "checkups.sexual.title");
  const said = saidAt(SEXUAL);
  const choose = (changes: SexualHealthChanges, text: CopyKey, place: Place = SEXUAL) =>
    void send(
      () => api.chooseCheckups(changes),
      (checkups) => {
        // They asked for it now, or don't want it any more.
        if (changes.isOn !== undefined) onOpen(changes.isOn);
        onChanged(checkups, text, place);
      },
    );
  const turn = (
    <Button
      look={isOn ? "quiet" : "second"}
      label={t("en", isOn ? "checkups.sexual.turnOff" : "checkups.sexual.turnOn")}
      busy={busy}
      onPress={() =>
        choose({ isOn: !isOn }, isOn ? "checkups.sexual.isOff" : "checkups.sexual.isOn")
      }
    />
  );
  if (!isOn) {
    return (
      <>
        {covered.length > 0 ? <Rows>{covered}</Rows> : null}
        {/* What is said is seen together with the title. */}
        <Whole>
          <Part title={title}>
            {said}
            <Text>{t("en", "checkups.sexual.offer")}</Text>
            {turn}
            <Problem {...{ text: problem, isUnsure }} />
          </Part>
        </Whole>
      </>
    );
  }
  const question = (name: Asked, label: CopyKey, answer: boolean | null, hint?: CopyKey) => {
    const place = atQuestion(name);
    const answered = (next: boolean | null) =>
      choose({ [name]: next }, "checkups.sexual.saved", place);
    const saved = saidAt(place);
    return (
      // What was saved is seen together with its question, and not with the title of the card.
      <Whole>
        <OneChoice<boolean>
          label={t("en", label)}
          hint={hint && t("en", hint)}
          choices={ANSWERS.map((one) => ({ value: one.value, label: t("en", one.label) }))}
          value={answer}
          onChange={(next) => answered(next ?? null)}
          disabled={busy}
        />
        {saved ? <View style={own.saved}>{saved}</View> : null}
        {answer === null ? null : (
          <Button
            look="quiet"
            label={t("en", "phone.care.clearAnswer")}
            accessibilityLabel={t("en", "phone.care.clearAnswer.for", { question: t("en", label) })}
            disabled={busy}
            onPress={() => answered(null)}
          />
        )}
      </Whole>
    );
  };
  const block = [own.block, isVeryLarge && own.close];
  const lines = children.flat();
  return (
    <Rows>
      {covered}
      <CareFold
        kind="covered"
        title={title}
        note={t("en", "health.hidden")}
        label={`${t("en", isOpen ? "health.hide" : "health.show")}: ${title}`}
        isOpen={isOpen}
        onOpen={onOpen}
        flush
      >
        {said ? <View style={block}>{said}</View> : null}
        <Lines>{lines}</Lines>
        <View style={[block, lines.length > 0 && own.under]}>
          {all.suggestions === "shown" ? (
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
          <Problem {...{ text: problem, isUnsure }} />
          <View style={styles.line}>
            {turn}
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "checkups.sexual.offHint")}
            </Text>
          </View>
        </View>
      </CareFold>
    </Rows>
  );
}

const own = StyleSheet.create({
  date: { borderBottomWidth: 1, borderBottomColor: colors.hairline, paddingVertical: space.s1 },
  beside: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  words: { flex: 1 },
  saved: { paddingTop: space.s3 },
  block: { gap: space.s5, padding: space.s4 },
  // As the lines of `CareFold`.
  close: { paddingHorizontal: space.s3 },
  under: { borderTopWidth: 1, borderTopColor: colors.hairline },
});
