import { t } from "@familia/copy";
import { withCareTeamMember, type CareTeamMember } from "@familia/domain";
import { space } from "@familia/tokens";
import { useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { Button, LoadFailed, Rows, Text } from "../ui";

import { PickRow } from "./PickRow";

import type { FieldSpec } from "@familia/records";

/** Below these fields of a visit and a medication. */
const FIELDS = ["providerName", "prescriber", "pharmacy"];

type Props = {
  field: FieldSpec;
  texts: Record<string, string>;
  onPick: (texts: Record<string, string>) => void;
  disabled: boolean;
};

/**
 * For a pharmacy, those that call themselves one come first, and else last. All of them stay: what a
 * role says is what the person typed.
 */
function likelyFirst(team: CareTeamMember[], field: string): CareTeamMember[] {
  const isPharmacy = ({ name, role }: CareTeamMember) => /pharmac/i.test(`${name} ${role ?? ""}`);
  const fits = (member: CareTeamMember) => isPharmacy(member) === (field === "pharmacy");
  return [...team.filter(fits), ...team.filter((member) => !fits(member))];
}

/**
 * Fills in a name from the care team, so that they needn't type it, and it is the same in both
 * places. The team is loaded when they ask for it.
 */
export function FromCareTeam(props: Props) {
  return FIELDS.includes(props.field.name) ? <Pick {...props} /> : null;
}

function Pick({ field, texts, onPick, disabled }: Props) {
  const [isOpen, setOpen] = useState(false);
  const [team, setTeam] = useState<CareTeamMember[] | "loading" | "failed">("loading");
  const [isFilled, setFilled] = useState(false);
  /** Whom they picked before, so that nothing of that one is left if they pick another. */
  const [last, setLast] = useState<CareTeamMember>();

  async function load() {
    setTeam("loading");
    try {
      setTeam(await api.listCareTeam());
    } catch {
      setTeam("failed");
    }
  }

  function onOpen() {
    setOpen(!isOpen);
    setFilled(false);
    if (!isOpen) void load();
  }

  function onChoose(member: CareTeamMember) {
    const known = Array.isArray(team) ? team : [];
    onPick(withCareTeamMember(texts, field.name, member, { known, last }));
    setLast(member);
    setOpen(false);
    setFilled(true);
    AccessibilityInfo.announceForAccessibility(t("en", "careTeam.pick.filled"));
  }

  return (
    <View style={styles.pick}>
      <Button
        look="quiet"
        label={t("en", "careTeam.pick")}
        accessibilityLabel={t("en", "careTeam.pick.for", { field: t("en", field.label) })}
        disabled={disabled}
        onPress={onOpen}
      />
      {isFilled ? <Text variant="bodySmall">{t("en", "careTeam.pick.filled")}</Text> : null}
      {/* While it is saved, nothing can be changed. */}
      {!isOpen || disabled ? null : team === "failed" ? (
        <LoadFailed message={t("en", "careTeam.loadFailed")} onRetry={() => void load()} />
      ) : team === "loading" || team.length === 0 ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", team === "loading" ? "state.loading" : "careTeam.none")}
        </Text>
      ) : (
        <Rows>
          {likelyFirst(team, field.name).map((member) => (
            <PickRow
              key={member.id}
              label={member.name}
              note={member.role}
              onPress={() => onChoose(member)}
            />
          ))}
        </Rows>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ pick: { gap: space.s2 } });
