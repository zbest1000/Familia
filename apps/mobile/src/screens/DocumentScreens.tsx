import { t } from "@familia/copy";
import { isSensitive, TEXT_LIMITS } from "@familia/domain";
import {
  DOCUMENT_KINDS,
  documentSwitch,
  fileOf,
  kindOf,
  NO_DOCUMENT,
  problemOfText,
  readingOf,
  type DocumentForm,
} from "@familia/records";
import {
  isNotFound,
  isTooLarge,
  MAX_DOCUMENT_BYTES,
  mayHaveWorked,
  type StoredDocument,
} from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Linking, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { useDrafts } from "../lib/drafts";
import { inOneLine } from "../lib/one-line";
import { whyFailed, whyNotSurelySaved } from "../lib/why-failed";
import { useGo } from "../navigation/go";
import { OnePage } from "../records/OnePage";
import { asUpload, throwAway, throwAwayAll, titleOf, type Picked } from "../records/picked";
import { Chosen, PickFile } from "../records/PickFile";
import { DOCUMENTS } from "../records/routes";
import { SavedCard } from "../records/SavedCard";
import { SensitiveSwitch } from "../records/SensitiveSwitch";
import { useDates } from "../records/use-dates";
import { useShown } from "../records/use-shown";
import {
  Add,
  Button,
  Closing,
  Empty,
  Fact,
  Facts,
  IntoView,
  type Loaded,
  OneChoice,
  Problem,
  Said,
  Row,
  Rows,
  SaveFoot,
  Screen,
  Text,
  TextField,
  useForm,
  useLargeText,
  useLoad,
  WhenLoaded,
} from "../ui";

import type { ScreenProps } from "../features/types";

type Found = { document: StoredDocument | null };

export function DocumentListScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listDocuments(), t("en", "phone.rec.failed.documents"));
  const onAdd = () => go.to(DOCUMENTS.add);
  return (
    <Screen
      intro={t("en", "vault.intro")}
      refresh={loaded.refresh}
      action={
        <Add
          label={t("en", "phone.ui.add")}
          name={t("en", "phone.rec.document.add")}
          onPress={onAdd}
        />
      }
    >
      <WhenLoaded of={loaded}>
        {(documents) =>
          documents.length === 0 ? (
            <Empty kind="documents" text={t("en", "vault.empty")}>
              <Button label={t("en", "vault.uploadTitle")} onPress={onAdd} />
            </Empty>
          ) : (
            <Rows>
              {documents.map((document) => (
                <Item key={document.id} document={document} />
              ))}
            </Rows>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** Its kind and its day. Of a sensitive one, only that there is one, and when it was uploaded. */
function Item({ document }: { document: StoredDocument }) {
  const go = useGo();
  const { day } = useDates();
  const isLarge = useLargeText();
  const { id, title, createdAt } = document;
  const added = t("en", "records.addedOn", { date: day(createdAt) });
  const onPress = () => go.to(DOCUMENTS.one, { id });
  if (isSensitive(document)) {
    return <Row kind="covered" title={t("en", "vault.sensitive")} note={added} onPress={onPress} />;
  }
  const known = [kindOf(document) ?? [], added].flat();
  const missing = missingOf(document);
  // With large text a dot would be lost at the end of a line, as in the lists of records.
  const lines = isLarge ? known : [inOneLine(known)];
  const note = isLarge || missing ? [...lines, ...(missing ?? [])] : lines[0];
  return <Row title={title} note={note} onPress={onPress} />;
}

/**
 * If a part of its text could not be read, or all of it. That we read it, or that we don't read
 * such files, is only on its page: in a list it would be the same in nearly every row.
 */
function missingOf(document: StoredDocument): string[] | null {
  const { state, isPartial } = readingOf(document);
  if (isPartial) return [inOneLine([state]), t("en", "vault.savedWhole")];
  return document.extractionState === "extraction_unavailable" ? [state] : null;
}

export function DocumentScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const loaded = useLoad<Found>(
    async () => {
      try {
        return { document: await api.getDocument(id) };
      } catch (err) {
        if (isNotFound(err)) return { document: null };
        throw err;
      }
    },
    t("en", "phone.rec.failed.document"),
  );
  const document = loaded.data?.document;
  if (document) return <OneDocument document={document} loaded={loaded} />;
  return (
    <Screen head="own">
      <WhenLoaded of={loaded}>{() => <Empty text={t("en", "vault.notFound")} />}</WhenLoaded>
    </Screen>
  );
}

/** Before that there is nothing to say about its text, only about how we work. */
const HAS_READING = [
  "review_pending",
  "review_accepted",
  "review_rejected",
  "extraction_unavailable",
];

function OneDocument({ document, loaded }: { document: StoredDocument; loaded: Loaded<Found> }) {
  const { day, moment } = useDates();
  const isHidden = isSensitive(document);
  const shown = useShown(isHidden);
  const { state, isPartial } = readingOf(document);
  const added = day(document.createdAt);
  // Not the date of what is in it, so it says what it is.
  const addedOn = t("en", "records.addedOn", { date: added });
  return (
    <OnePage
      about={{
        kind: "documents",
        title: document.title,
        line: inOneLine([kindOf(document) ?? [], addedOn].flat()),
      }}
      cover={{ title: "vault.sensitive", about: "phone.documents.hidden", addedOn: added }}
      isSensitive={isHidden}
      shown={shown}
    >
      <WhenLoaded of={loaded}>
        {() => (
          <>
            <OpenFile id={document.id} />
            <Facts>
              <Fact name={t("en", "vault.size")} value={fileOf(document)} />
              <Fact
                name={t("en", "vault.text")}
                value={HAS_READING.includes(document.extractionState) ? inOneLine([state]) : null}
                about={isPartial ? t("en", "vault.savedWhole") : undefined}
              />
              <Fact
                name={t("en", "record.isSensitive")}
                value={isHidden ? t("en", "phone.rec.document.isSensitive") : null}
              />
            </Facts>
            <Sensitivity document={document} reload={loaded.reload} onMarked={shown.show} />
            <Closing>
              {t("en", "phone.rec.addedByYou", { date: moment(document.createdAt) })}
            </Closing>
          </>
        )}
      </WhenLoaded>
    </OnePage>
  );
}

/** The file is at the storage service, whose address works only for a few minutes. */
function OpenFile({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function onOpen() {
    setBusy(true);
    setProblem(null);
    let why: string | null = null;
    try {
      const { url } = await api.documentLink(id);
      if (url) await Linking.openURL(url);
      else why = t("en", "vault.noStorage");
    } catch (err) {
      why = isNotFound(err) ? t("en", "vault.gone") : whyFailed(err, t("en", "vault.openFailed"));
    }
    if (why) AccessibilityInfo.announceForAccessibility(why);
    setProblem(why);
    setBusy(false);
  }

  return (
    <View style={styles.together}>
      <Problem text={problem} />
      <Button
        role="link"
        label={t("en", "vault.open")}
        busy={busy}
        busyLabel={t("en", "vault.opening")}
        accessibilityHint={t("en", "phone.onWebsite.hint")}
        onPress={() => void onOpen()}
      />
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "phone.documents.copyStays")}
      </Text>
    </View>
  );
}

/** Whether lists hide its title. One about mental health is always sensitive. */
function Sensitivity({
  document,
  reload,
  onMarked,
}: {
  document: StoredDocument;
  reload: () => Promise<void>;
  /** It was open, so it stays open. */
  onMarked: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);
  const { id, sensitivity } = document;
  const isHidden = isSensitive(document);
  if (sensitivity === "highly_sensitive") {
    return (
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "sensitive.always")}
      </Text>
    );
  }

  async function onSwitch() {
    setBusy(true);
    setSaid(null);
    setProblem(null);
    try {
      await api.setDocumentSensitivity(id, isHidden ? "standard" : "sensitive");
      onMarked();
      await reload();
      // What lists show stands above it already, while it is sensitive.
      setSaid(t("en", isHidden ? "vault.shown" : "phone.rec.document.marked"));
    } catch (err) {
      const isUnsure = mayHaveWorked(err);
      const text = isNotFound(err)
        ? t("en", "vault.gone")
        : isUnsure
          ? t("en", "vault.switchUnsure")
          : whyFailed(err, t("en", "vault.switchFailed"));
      setProblem({ text, isUnsure });
      AccessibilityInfo.announceForAccessibility(text);
    }
    setBusy(false);
  }

  return (
    <View style={styles.together}>
      <Button
        look="second"
        label={t("en", isHidden ? "vault.show" : "vault.hide")}
        busy={busy}
        onPress={() => void onSwitch()}
      />
      <Problem text={problem?.text ?? null} isUnsure={problem?.isUnsure ?? false} />
      <Said text={said} />
    </View>
  );
}

const DRAFT = "document:new";

const tooLarge = () =>
  t("en", "vault.tooLarge", { megabytes: String(MAX_DOCUMENT_BYTES / 1024 / 1024) });

/** Uploads a photo or a file. What was chosen and typed stays while they look at other screens. */
export function AddDocumentScreen() {
  const go = useGo();
  const drafts = useDrafts();
  const [isDone, setDone] = useState(false);
  const [isUnsure, setUnsure] = useState(false);

  const form = useForm<DocumentForm<Picked>>({
    name: DRAFT,
    start: NO_DOCUMENT,
    check({ file, title }) {
      if (!file) return { field: "file", message: t("en", "vault.noFile") };
      if (file.size > MAX_DOCUMENT_BYTES) return { field: "file", message: tooLarge() };
      const label = t("en", "vault.titleLabel");
      const message = problemOfText({ label, value: title, limit: TEXT_LIMITS.documentTitle });
      return message ? { field: "title", message } : null;
    },
    async save(values) {
      const { file, kind, title } = values;
      if (!file) return;
      setUnsure(false);
      await api.uploadDocument({
        file: asUpload(file),
        kind: kind || undefined,
        title: title.trim() || titleOf(file),
        sensitivity: documentSwitch(values).on ? "sensitive" : "standard",
      } as Parameters<typeof api.uploadDocument>[0]);
      throwAway(file);
    },
    explain(err) {
      if (isTooLarge(err)) return tooLarge();
      setUnsure(mayHaveWorked(err));
      return whyNotSurelySaved(err, {
        failed: t("en", "vault.uploadFailed"),
        unsure: t("en", "left.document.unsure"),
      });
    },
    onSaved: () => setDone(true),
  });
  const { values, set, busy } = form;
  const { on, suggested, isFixed } = documentSwitch(values);

  // What an upload that nobody finished has left on the phone, if there is none now.
  const hasFile = useRef(values.file !== null);
  useEffect(() => {
    if (!hasFile.current) throwAwayAll();
  }, []);

  if (isDone) {
    return (
      <Screen head="own">
        <SavedCard
          // Without its title, which may be one to hide.
          text={t("en", "left.document.saved")}
          next={[
            { label: t("en", "left.document.page"), onPress: () => go.to(DOCUMENTS.list) },
            { label: t("en", "phone.documents.another"), onPress: () => setDone(false) },
          ]}
        />
      </Screen>
    );
  }
  const choose = (file: Picked | null) => {
    // The one that is there now, also if it was picked while they were in the camera.
    const before = drafts.latest(DRAFT).values as DocumentForm<Picked> | undefined;
    if (before?.file && before.file.uri !== file?.uri) throwAway(before.file);
    setUnsure(false);
    set({ file });
  };
  return (
    <Screen
      head="compact"
      title={t("en", "vault.uploadTitle")}
      intro={t("en", "vault.intro")}
      foot={<SaveFoot form={form} label={t("en", "vault.upload")} />}
    >
      <PickFile name="file" problem={form.problemOf("file")} disabled={busy} onPick={choose}>
        {values.file ? (
          <Chosen file={values.file} disabled={busy} onDrop={() => choose(null)} />
        ) : null}
      </PickFile>
      <OneChoice
        label={t("en", "vault.kindLabel")}
        choices={DOCUMENT_KINDS.map((one) => ({
          value: one,
          label: t("en", `vault.kind.${one}`),
        }))}
        value={values.kind || undefined}
        onChange={(kind) => set({ kind: kind ?? "" })}
        disabled={busy}
      />
      <TextField
        name="title"
        label={t("en", "vault.titleLabel")}
        autoComplete="off"
        value={values.title}
        onChange={(title) => set({ title })}
        problem={form.problemOf("title")}
        disabled={busy}
      />
      <SensitiveSwitch
        on={on}
        suggested={suggested}
        isFixed={isFixed}
        about="phone.rec.document.sensitive"
        disabled={busy}
        onChange={(sensitive) => set({ sensitive, chosen: true })}
      />
      {isUnsure && form.problem ? (
        // The foot says that nobody knows. This is where they can see it.
        <IntoView>
          <Button
            look="second"
            label={t("en", "left.document.page")}
            disabled={busy}
            onPress={() => go.to(DOCUMENTS.list)}
          />
        </IntoView>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ together: { gap: space.s3 } });
