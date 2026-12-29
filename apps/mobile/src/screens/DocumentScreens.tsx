import { t, type CopyKey } from "@familia/copy";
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
import { AccessibilityInfo, Linking, StyleSheet } from "react-native";

import { api } from "../lib/api";
import { useDrafts } from "../lib/drafts";
import { whyFailed, whyNotSurelySaved } from "../lib/why-failed";
import { useGo } from "../navigation/go";
import { Cover } from "../records/Cover";
import { Known, knownStyles } from "../records/Known";
import {
  asUpload,
  hasCamera,
  pick,
  throwAway,
  throwAwayAll,
  titleOf,
  type Picked,
  type Way,
} from "../records/picked";
import { DOCUMENTS } from "../records/routes";
import { SavedCard } from "../records/SavedCard";
import { SensitiveSwitch } from "../records/SensitiveSwitch";
import { useDates } from "../records/use-dates";
import { useShown } from "../records/use-shown";
import {
  Button,
  Card,
  Empty,
  Heading,
  OneChoice,
  Problem,
  Row,
  Rows,
  SaveButton,
  Screen,
  Text,
  TextField,
  useForm,
  useLoad,
  WhenLoaded,
} from "../ui";

import type { ScreenProps } from "../features/types";

export function DocumentListScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listDocuments(), t("en", "vault.loadFailed"));
  return (
    <Screen intro={t("en", "vault.intro")}>
      <Button label={t("en", "vault.uploadTitle")} onPress={() => go.to(DOCUMENTS.add)} />
      <WhenLoaded of={loaded}>
        {(documents) =>
          documents.length === 0 ? (
            <Empty text={t("en", "vault.empty")} />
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

/** Of a sensitive one, only that there is one, and when it was uploaded. */
function Item({ document }: { document: StoredDocument }) {
  const go = useGo();
  const { day, moment } = useDates();
  const { id, title, createdAt } = document;
  const isHidden = isSensitive(document);
  const { state, isPartial } = readingOf(document);
  const note = isHidden
    ? [t("en", "records.addedOn", { date: day(createdAt) })]
    : [
        kindOf(document),
        t("en", "vault.uploaded", { file: fileOf(document), time: moment(createdAt), state }),
        isPartial && t("en", "vault.savedWhole"),
      ];
  return (
    <Row
      title={isHidden ? t("en", "vault.sensitive") : title}
      note={note.filter(Boolean).join(" · ")}
      onPress={() => go.to(DOCUMENTS.one, { id })}
    />
  );
}

export function DocumentScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const loaded = useLoad<{ document: StoredDocument | null }>(
    async () => {
      try {
        return { document: await api.getDocument(id) };
      } catch (err) {
        if (isNotFound(err)) return { document: null };
        throw err;
      }
    },
    t("en", "vault.oneLoadFailed"),
  );
  return (
    <Screen head="own">
      <WhenLoaded of={loaded}>
        {({ document }) =>
          document ? (
            <Details document={document} reload={loaded.reload} />
          ) : (
            <Empty text={t("en", "vault.notFound")} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Details({ document, reload }: { document: StoredDocument; reload: () => Promise<void> }) {
  const { day, moment } = useDates();
  const isHidden = isSensitive(document);
  const { isShown, show, hide } = useShown(isHidden);
  if (!isShown) {
    return (
      <Cover
        title="vault.sensitive"
        about="phone.documents.hidden"
        addedOn={day(document.createdAt)}
        onShow={show}
      />
    );
  }
  const { state, isPartial } = readingOf(document);
  const kind = kindOf(document);
  return (
    <>
      <Heading level={1}>{document.title}</Heading>
      {isHidden ? (
        <Button look="second" label={t("en", "phone.records.hide")} onPress={hide} />
      ) : null}
      <Card style={knownStyles.list}>
        {kind ? <Known name="vault.kind" value={kind} /> : null}
        <Known name="vault.size" value={fileOf(document)} />
        <Known name="vault.uploadedOn" value={moment(document.createdAt)} />
        <Known
          name="vault.text"
          value={state}
          {...(isPartial && { more: t("en", "vault.savedWhole") })}
        />
        {isHidden ? (
          <Known name="record.isSensitive" value={t("en", "record.isSensitive.yes")} />
        ) : null}
      </Card>
      <OpenFile id={document.id} />
      <Sensitivity document={document} reload={reload} onMarked={show} />
    </>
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
    <>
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
    </>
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
  const [said, setSaid] = useState<{ text: string; isProblem: boolean } | null>(null);
  const { id, sensitivity } = document;
  const isHidden = isSensitive(document);
  if (sensitivity === "highly_sensitive") {
    return (
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "sensitive.always")}
      </Text>
    );
  }

  function tell(text: string, isProblem: boolean) {
    setSaid({ text, isProblem });
    AccessibilityInfo.announceForAccessibility(text);
  }

  async function onSwitch() {
    setBusy(true);
    setSaid(null);
    try {
      await api.setDocumentSensitivity(id, isHidden ? "standard" : "sensitive");
      onMarked();
      await reload();
      tell(t("en", isHidden ? "vault.shown" : "vault.hidden"), false);
    } catch (err) {
      tell(
        isNotFound(err)
          ? t("en", "vault.gone")
          : mayHaveWorked(err)
            ? t("en", "vault.switchUnsure")
            : whyFailed(err, t("en", "vault.switchFailed")),
        true,
      );
    }
    setBusy(false);
  }

  return (
    <>
      <Button
        look="second"
        label={t("en", isHidden ? "vault.show" : "vault.hide")}
        busy={busy}
        onPress={() => void onSwitch()}
      />
      {said?.isProblem ? <Problem text={said.text} /> : null}
      {said && !said.isProblem ? <Text>{said.text}</Text> : null}
    </>
  );
}

const DRAFT = "document:new";

const tooLarge = () =>
  t("en", "vault.tooLarge", { megabytes: String(MAX_DOCUMENT_BYTES / 1024 / 1024) });

const WAYS: { way: Way; label: CopyKey }[] = [
  { way: "camera", label: "phone.documents.camera" },
  { way: "photos", label: "phone.documents.photos" },
  { way: "files", label: "phone.documents.files" },
];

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
      <Screen>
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
  return (
    <Screen intro={t("en", "vault.intro")}>
      <Card style={styles.fields}>
        <PickFile
          file={values.file}
          problem={form.problemOf("file")}
          disabled={busy}
          onPick={(file) => {
            // The one that is there now, also if it was picked while they were in the camera.
            const before = drafts.latest(DRAFT).values as DocumentForm<Picked> | undefined;
            if (before?.file && before.file.uri !== file?.uri) throwAway(before.file);
            setUnsure(false);
            set({ file });
          }}
        />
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
          disabled={busy}
          onChange={(sensitive) => set({ sensitive, chosen: true })}
        />
      </Card>
      <SaveButton
        form={{
          ...form,
          problem: form.problem ?? form.problemOf("file") ?? form.problemOf("title"),
        }}
        label={t("en", "vault.upload")}
      />
      {isUnsure && form.problem ? (
        <Button
          look="second"
          label={t("en", "left.document.page")}
          disabled={busy}
          onPress={() => go.to(DOCUMENTS.list)}
        />
      ) : null}
    </Screen>
  );
}

/** The ways to a file, and what is chosen. */
function PickFile({
  file,
  problem,
  disabled,
  onPick,
}: {
  file: Picked | null;
  problem: string | null;
  disabled: boolean;
  onPick: (file: Picked | null) => void;
}) {
  const [isPicking, setPicking] = useState(false);
  const [why, setWhy] = useState<CopyKey | null>(null);
  const isOff = disabled || isPicking;

  async function onWay(way: Way) {
    setPicking(true);
    setWhy(null);
    let failed: CopyKey | null = null;
    try {
      const answer = await pick(way);
      if (answer === "noCamera") failed = "phone.documents.noCamera";
      else if (answer === "wrongType") failed = "phone.documents.wrongType";
      else if (answer !== "nothing") onPick(answer);
    } catch {
      failed = "phone.documents.notPicked";
    }
    if (failed) AccessibilityInfo.announceForAccessibility(t("en", failed));
    setWhy(failed);
    setPicking(false);
  }

  const name = file && (file.hasName ? file.name : t("en", "phone.documents.photo"));
  return (
    <>
      <Text variant="bodySmall" style={styles.label}>
        {t("en", "vault.fileLabel")}
      </Text>
      {name ? <Text>{t("en", "phone.documents.chosen", { name })}</Text> : null}
      <Problem text={why ? t("en", why) : problem} />
      {why === "phone.documents.noCamera" ? (
        <Button
          look="second"
          label={t("en", "phone.documents.settings")}
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
      {WAYS.filter(({ way }) => way !== "camera" || hasCamera()).map(({ way, label }) => (
        <Button
          key={way}
          look="second"
          label={t("en", label)}
          disabled={isOff}
          onPress={() => void onWay(way)}
        />
      ))}
      {file ? (
        <Button
          look="quiet"
          label={t("en", "phone.documents.takeBack")}
          disabled={isOff}
          onPress={() => onPick(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fields: { gap: space.s4 },
  label: { fontWeight: "500" },
});
