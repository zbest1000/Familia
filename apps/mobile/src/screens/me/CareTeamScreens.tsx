import { t, type CopyKey } from "@familia/copy";
import {
  byCareTeamOrder,
  CARE_TEAM_LIMITS,
  phoneLink,
  shownName,
  webAddress,
  type CareTeamFields,
  type CareTeamMember,
} from "@familia/domain";
import { changedSince, isCareTeamFull, isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { Linking, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { callNumber } from "../../lib/me/call";
import { useDates } from "../../lib/me/dates";
import { whyWrongText } from "../../lib/me/fields";
import { changedIn, useCarried, useVersions } from "../../lib/me/versions";
import { notice } from "../../lib/notice";
import { inOneLine } from "../../lib/one-line";
import { sayNext } from "../../lib/say-next";
import { useForm } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { Head } from "../../records/OnePage";
import { Removal } from "../../records/Removal";
import {
  Add,
  Button,
  Buttons,
  Closing,
  Empty,
  Fact,
  Facts,
  ICONS,
  ManyChoices,
  Note,
  RoundButton,
  Row,
  Rows,
  Said,
  SavedAlready,
  SaveFoot,
  Screen,
  TextField,
  WhenLoaded,
} from "../../ui";

import type { ScreenProps } from "../../features/types";

/** What to dial, or null if that isn't clear. Then the number is only shown. */
const numberOf = (phone: string) => phoneLink(phone)?.slice("tel:".length) ?? null;

export function CareTeamScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listCareTeam(), t("en", "careTeam.loadFailed"));
  const onAdd = () => go.to("CareTeamEdit", {});
  const isEmpty = loaded.data?.length === 0;
  return (
    <Screen
      intro={isEmpty ? undefined : t("en", "careTeam.intro")}
      action={
        isEmpty ? null : (
          <Add label={t("en", "phone.ui.add")} name={t("en", "careTeam.add")} onPress={onAdd} />
        )
      }
      refresh={loaded.refresh}
    >
      <WhenLoaded of={loaded}>
        {(team) =>
          team.length === 0 ? (
            <Empty text={t("en", "careTeam.none")}>
              <Button label={t("en", "careTeam.add")} onPress={onAdd} />
            </Empty>
          ) : (
            <Rows>
              {[...team].sort(byCareTeamOrder).map((member) => (
                <Member key={member.id} member={member} />
              ))}
            </Rows>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** Opens their page. The button beside it calls them, and its name says which number. */
function Member({
  member: { id, name, role, practice, phone, isPrimary },
}: {
  member: CareTeamMember;
}) {
  const go = useGo();
  const who = shownName(name);
  const about = [isPrimary && t("en", "careTeam.primary"), role, practice];
  const number = phone ? numberOf(phone) : null;
  return (
    <Row
      title={who}
      note={inOneLine(about) || undefined}
      onPress={() => go.to("CareTeamMember", { id })}
      beside={
        phone && number ? (
          <RoundButton
            icon={ICONS.phone}
            role="link"
            label={t("en", "phone.help.call", { name: who, phone })}
            onPress={() => void callNumber(number)}
          />
        ) : undefined
      }
    />
  );
}

const loadOne = async (id: string): Promise<{ member: CareTeamMember | null }> => {
  try {
    return { member: await api.getCareTeamMember(id) };
  } catch (err) {
    if (isNotFound(err)) return { member: null };
    throw err;
  }
};

export function CareTeamMemberScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const loaded = useLoad(() => loadOne(id), t("en", "careTeam.loadFailed"));
  const member = loaded.data?.member;
  return (
    // Their name is the title, once it is there.
    <Screen
      head={member ? "own" : "page"}
      parts
      top={
        member ? (
          <Head
            kind="careTeam"
            title={shownName(member.name)}
            line={inOneLine([member.isPrimary && t("en", "careTeam.primary"), member.role])}
          />
        ) : null
      }
    >
      <WhenLoaded of={loaded}>
        {({ member }) =>
          member ? <Details member={member} /> : <Empty text={t("en", "careTeam.notFound")} />
        }
      </WhenLoaded>
    </Screen>
  );
}

function Details({ member }: { member: CareTeamMember }) {
  const go = useGo();
  const { day } = useDates();
  const { id, practice, phone, address, notes, createdAt } = member;
  const number = phone ? numberOf(phone) : null;
  // Once more, because it is opened.
  const portal = member.portalUrl ? webAddress(member.portalUrl) : null;
  async function onPortal(address: string) {
    try {
      await Linking.openURL(address);
    } catch {
      notice.show(t("en", "phone.openSite.failed"));
    }
  }
  return (
    <>
      {(phone && number) || portal ? (
        <Buttons>
          {phone && number ? (
            <Button
              look="second"
              role="link"
              icon={ICONS.phone}
              label={t("en", "careTeam.phone.call", { phone })}
              onPress={() => void callNumber(number)}
            />
          ) : null}
          {portal ? (
            <Button
              look="second"
              role="link"
              icon={ICONS.website}
              label={t("en", "phone.openSite", { site: new URL(portal).host })}
              onPress={() => void onPortal(portal)}
            />
          ) : null}
        </Buttons>
      ) : null}
      {practice || phone || address || notes ? (
        <Facts>
          <Fact name={t("en", "careTeam.practice")} value={practice} />
          <Fact name={t("en", "careTeam.phone")} value={phone} copies />
          <Fact name={t("en", "careTeam.address")} value={address} copies />
          <Fact name={t("en", "field.notes")} value={notes} />
        </Facts>
      ) : null}
      {/* Removing is quiet, and below the button that changes it. */}
      <View style={styles.actions}>
        <Buttons>
          <Button label={t("en", "record.change")} onPress={() => go.to("CareTeamEdit", { id })} />
        </Buttons>
        <Removal
          words={{
            title: "careTeam.remove.title",
            about: "careTeam.remove.about",
            unsure: "careTeam.remove.unsure",
            done: "phone.help.member.removed",
          }}
          remove={() => api.deleteCareTeamMember(id)}
          look={() => api.getCareTeamMember(id)}
          onGone={go.back}
        />
      </View>
      <Closing>{t("en", "phone.rec.addedByYou", { date: day(createdAt) })}</Closing>
    </>
  );
}

// ─── Adding and changing ────────────────────────

const TEXTS = ["name", "role", "phone", "practice", "address", "portalUrl", "notes"] as const;
type Values = Record<(typeof TEXTS)[number], string> & { isPrimary: boolean };

const LABELS: Record<(typeof TEXTS)[number], CopyKey> = {
  name: "careTeam.name",
  role: "careTeam.role",
  phone: "careTeam.phone",
  practice: "careTeam.practice",
  address: "careTeam.address",
  portalUrl: "careTeam.portalUrl",
  notes: "field.notes",
};

const valuesOf = (member: CareTeamMember | null): Values => ({
  ...(Object.fromEntries(
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    TEXTS.map((name) => [name, member?.[name] ?? ""]),
  ) as Record<(typeof TEXTS)[number], string>),
  isPrimary: member?.isPrimary ?? false,
});

function check(values: Values) {
  if (!values.name.trim()) {
    return { field: "name" as const, message: t("en", "careTeam.name.needed") };
  }
  for (const field of TEXTS) {
    /* eslint-disable security/detect-object-injection -- a fixed set of names */
    const message = whyWrongText(t("en", LABELS[field]), values[field], CARE_TEAM_LIMITS[field]);
    /* eslint-enable security/detect-object-injection */
    if (message) return { field, message };
  }
  if (values.portalUrl.trim() && !webAddress(values.portalUrl)) {
    return { field: "portalUrl" as const, message: t("en", "careTeam.portalUrl.wrong") };
  }
  return null;
}

function toSend(values: Values): Partial<CareTeamFields> {
  const text = (value: string) => value.trim() || null;
  return {
    name: values.name.trim(),
    role: text(values.role),
    phone: text(values.phone),
    practice: text(values.practice),
    address: text(values.address),
    portalUrl: values.portalUrl.trim() ? webAddress(values.portalUrl) : null,
    notes: text(values.notes),
    isPrimary: values.isPrimary,
  };
}

/** Only what they changed: the rest may have been changed on another device. */
const changesOf = (values: Values, before: CareTeamMember): Partial<CareTeamFields> =>
  changedIn(toSend(values), toSend(valuesOf(before)));

export function CareTeamEditScreen({ route }: ScreenProps<{ id?: string }>) {
  const id = route.params.id;
  const loaded = useLoad(
    () => (id ? loadOne(id) : Promise.resolve({ member: null })),
    t("en", "careTeam.loadFailed"),
  );
  const { data } = loaded;
  if (!data || (id && !data.member)) {
    return (
      <Screen head="compact">
        <WhenLoaded of={loaded}>{() => <Empty text={t("en", "careTeam.notFound")} />}</WhenLoaded>
      </Screen>
    );
  }
  return <MemberForm member={data.member} />;
}

function MemberForm({ member }: { member: CareTeamMember | null }) {
  const { saved, version, ...others } = useVersions(member, valuesOf);
  return <Fields key={version} member={saved} version={version} {...others} />;
}

function Fields({
  member,
  version,
  carried,
  onNewer,
}: {
  member: CareTeamMember | null;
  version: string;
  carried: Partial<Values> | null;
  onNewer: (newer: CareTeamMember, values: Values) => void;
}) {
  const go = useGo();
  const form = useForm<Values>({
    name: `careTeam:${member?.id ?? ""}:${version}`,
    start: valuesOf(member),
    check,
    save: (values, { draftId }) =>
      member
        ? api.updateCareTeamMember(member.id, {
            ...changesOf(values, member),
            ifUpdatedAt: member.updatedAt,
          })
        : api.addCareTeamMember({ ...toSend(values), draftId }),
    update: (id, values) => api.updateCareTeamMember(id, toSend(values)),
    onSaved: () => {
      sayNext(t("en", "phone.help.member.saved"));
      go.back();
    },
    explain: async (err) => {
      if (await isCareTeamFull(err)) return t("en", "careTeam.tooMany");
      if (member && isNotFound(err)) return t("en", "careTeam.notFound");
      const now = (await changedSince(err)) as CareTeamMember | null;
      if (!now) return null;
      onNewer(now, form.values);
      return t("en", "form.changedElsewhere");
    },
  });
  useCarried(form, carried);
  /** `next`: where the keyboard goes on. */
  const field = (name: (typeof TEXTS)[number], next?: (typeof TEXTS)[number]) => ({
    name,
    next,
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    label: t("en", LABELS[name]),
    // eslint-disable-next-line security/detect-object-injection -- likewise
    value: form.values[name],
    onChange: (value: string) => form.set({ [name]: value }),
    problem: form.problemOf(name),
    disabled: form.busy,
  });
  return (
    <Screen
      head="compact"
      title={t("en", member ? "careTeam.edit" : "careTeam.add")}
      intro={t("en", "form.onlyName")}
      foot={<SaveFoot form={form} label={t("en", "action.save")} />}
    >
      {carried ? (
        <Note>
          <Said text={t("en", "form.changedElsewhere")} />
        </Note>
      ) : null}
      <TextField {...field("name", "role")} autoCapitalize="words" />
      <TextField {...field("role", "phone")} hint={t("en", "careTeam.role.hint")} />
      <TextField {...field("phone", "practice")} keyboardType="phone-pad" />
      <TextField {...field("practice", "address")} />
      <TextField {...field("address")} lines={3} />
      <TextField
        {...field("portalUrl", "notes")}
        hint={t("en", "careTeam.portalUrl.hint")}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextField {...field("notes")} lines={4} />
      <ManyChoices
        label={t("en", "careTeam.primary")}
        hint={t("en", "careTeam.isPrimary.hint")}
        stacked
        choices={[{ value: "yes", label: t("en", "careTeam.isPrimary") }]}
        values={form.values.isPrimary ? ["yes"] : []}
        disabled={form.busy}
        onChange={(on) => form.set({ isPrimary: on.length > 0 })}
      />
      <SavedAlready form={form} />
      {form.isChanged ? (
        <Button
          look="quiet"
          label={t("en", "form.discard")}
          disabled={form.busy}
          onPress={form.discard}
        />
      ) : null}
    </Screen>
  );
}

// As far apart as below a record.
const styles = StyleSheet.create({ actions: { gap: space.s3 } });
