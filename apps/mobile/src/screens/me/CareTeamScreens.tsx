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
import { changedSince, isCareTeamFull, isNotFound, mayHaveWorked } from "@familia/sdk";
import { Card, Text } from "@familia/ui-mobile";
import { Alert, Linking } from "react-native";

import { api } from "../../lib/api";
import { callNumber } from "../../lib/me/call";
import { useDates } from "../../lib/me/dates";
import { whyWrongText } from "../../lib/me/fields";
import { changedIn, useCarried, useVersions } from "../../lib/me/versions";
import { useForm } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Empty,
  Heading,
  ManyChoices,
  SaveButton,
  Screen,
  TextField,
  WhenLoaded,
} from "../../ui";

import { AskFirst, Known, Said, styles } from "./parts";

import type { ScreenProps } from "../../features/types";

/** Calls it, or shows it as text if it isn't clear what to dial. */
export function Phone({ phone, name }: { phone: string; name?: string }) {
  const number = phoneLink(phone)?.slice("tel:".length);
  if (!number) return <Text selectable>{phone}</Text>;
  const label = t("en", "careTeam.phone.call", { phone });
  return (
    <Button
      look="second"
      role="link"
      label={label}
      {...(name && { accessibilityLabel: `${label}, ${name}` })}
      onPress={() => void callNumber(number)}
    />
  );
}

export function CareTeamScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listCareTeam(), t("en", "careTeam.loadFailed"));
  return (
    <Screen intro={t("en", "careTeam.intro")}>
      <Button label={t("en", "careTeam.add")} onPress={() => go.to("CareTeamEdit", {})} />
      <WhenLoaded of={loaded}>
        {(team) =>
          team.length === 0 ? (
            <Empty text={t("en", "careTeam.none")} />
          ) : (
            <>
              {[...team].sort(byCareTeamOrder).map((member) => (
                <Member key={member.id} member={member} />
              ))}
            </>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Member({
  member: { id, name, role, practice, phone, isPrimary },
}: {
  member: CareTeamMember;
}) {
  const go = useGo();
  const about = [isPrimary ? t("en", "careTeam.primary") : null, role, practice].filter(Boolean);
  return (
    <Card style={styles.gap}>
      <Heading>{shownName(name)}</Heading>
      {about.length > 0 ? <Text>{about.join(" · ")}</Text> : null}
      {phone ? <Phone phone={phone} name={name} /> : null}
      <Button
        look="quiet"
        label={t("en", "phone.open")}
        accessibilityLabel={`${t("en", "phone.open")}: ${name}`}
        onPress={() => go.to("CareTeamMember", { id })}
      />
    </Card>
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
  return (
    <Screen>
      <WhenLoaded of={loaded}>
        {({ member }) =>
          member ? <Details member={member} /> : <Text>{t("en", "careTeam.notFound")}</Text>
        }
      </WhenLoaded>
    </Screen>
  );
}

function Details({ member }: { member: CareTeamMember }) {
  const go = useGo();
  const { day } = useDates();
  const { id, name, role, practice, phone, address, notes, isPrimary, createdAt } = member;
  // Once more, because it is opened.
  const portal = member.portalUrl ? webAddress(member.portalUrl) : null;
  async function onPortal(address: string) {
    try {
      await Linking.openURL(address);
    } catch {
      Alert.alert(t("en", "phone.openSite.failed"));
    }
  }
  return (
    <>
      <Heading>{shownName(name)}</Heading>
      {isPrimary ? <Text>{t("en", "careTeam.primary")}</Text> : null}
      {phone ? <Phone phone={phone} /> : null}
      <Card style={styles.gap}>
        <Known name={t("en", "careTeam.role")} value={role} />
        <Known name={t("en", "careTeam.practice")} value={practice} />
        <Known name={t("en", "careTeam.phone")} value={phone} copies />
        <Known name={t("en", "careTeam.address")} value={address} copies />
        <Known name={t("en", "field.notes")} value={notes} />
        <Known name={t("en", "record.added")} value={day(createdAt)} />
        {portal ? (
          <Button
            look="second"
            role="link"
            label={t("en", "phone.openSite", { site: new URL(portal).host })}
            onPress={() => void onPortal(portal)}
          />
        ) : null}
      </Card>
      <Button
        look="second"
        label={t("en", "record.change")}
        onPress={() => go.to("CareTeamEdit", { id })}
      />
      <AskFirst
        open={t("en", "record.remove")}
        title={t("en", "careTeam.remove.title")}
        text={t("en", "careTeam.remove.about")}
        yes={t("en", "record.removeYes")}
        no={t("en", "record.removeNo")}
        why={(err) =>
          mayHaveWorked(err)
            ? t("en", "careTeam.remove.unsure")
            : whyFailed(err, t("en", "record.removeFailed"))
        }
        onYes={async () => {
          try {
            await api.deleteCareTeamMember(id);
          } catch (err) {
            // Gone already is what they want.
            if (!isNotFound(err)) throw err;
          }
          go.back();
        }}
      />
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
  return (
    <Screen intro={t("en", "form.onlyName")}>
      <WhenLoaded of={loaded}>
        {({ member }) =>
          id && !member ? (
            <Text>{t("en", "careTeam.notFound")}</Text>
          ) : (
            <MemberForm member={member} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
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
    onSaved: go.back,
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
  const field = (name: (typeof TEXTS)[number]) => ({
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    label: t("en", LABELS[name]),
    // eslint-disable-next-line security/detect-object-injection -- likewise
    value: form.values[name],
    onChange: (value: string) => form.set({ [name]: value }),
    problem: form.problemOf(name),
    disabled: form.busy,
  });
  return (
    <>
      <TextField {...field("name")} autoCapitalize="words" />
      <TextField {...field("role")} hint={t("en", "careTeam.role.hint")} />
      <TextField {...field("phone")} keyboardType="phone-pad" />
      <TextField {...field("practice")} />
      <TextField {...field("address")} lines={3} />
      <TextField
        {...field("portalUrl")}
        hint={t("en", "careTeam.portalUrl.hint")}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextField {...field("notes")} lines={4} />
      <ManyChoices
        label={t("en", "careTeam.primary")}
        hint={t("en", "careTeam.isPrimary.hint")}
        choices={[{ value: "yes", label: t("en", "careTeam.isPrimary") }]}
        values={form.values.isPrimary ? ["yes"] : []}
        disabled={form.busy}
        onChange={(on) => form.set({ isPrimary: on.length > 0 })}
      />
      <Said text={carried ? t("en", "form.changedElsewhere") : null} />
      <SaveButton form={form} label={t("en", "action.save")} />
      {form.isChanged ? (
        <Button
          look="quiet"
          label={t("en", "form.discard")}
          disabled={form.busy}
          onPress={form.discard}
        />
      ) : null}
    </>
  );
}
