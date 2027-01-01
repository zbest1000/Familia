import { t } from "@familia/copy";
import { useMemo } from "react";

import { api } from "../../lib/api";
import { readRefillValues, refillValuesOf, type RefillValues } from "../../lib/doses/form";
import { useLocale } from "../../lib/signed-in";
import { DateField, OneChoice, SaveFoot, Screen, Text, TextField, useForm } from "../../ui";

import { explainDoses, OfMedication, RemoveSet, useDone, WhatIsSet } from "./form-parts";
import { refillInWords, zoneHere } from "./words";

import type { ScreenProps } from "../../features/types";
import type { DayMedication } from "@familia/domain";

/** When they need more of one medication: a date, or how many they have. */
export const DoseRefillScreen = ({
  route: {
    params: { id },
  },
}: ScreenProps<{ id: string }>) => (
  <OfMedication key={id} id={id}>
    {(medication) => <Refill medication={medication} />}
  </OfMedication>
);

const KINDS = ["date", "amount"] as const;

function Refill({ medication }: { medication: DayMedication }) {
  const locale = useLocale();
  const done = useDone();
  const { id, refill } = medication;
  const start = useMemo(() => refillValuesOf(refill), [refill]);
  const form = useForm<RefillValues>({
    name: `refill:${id}`,
    start,
    check: (values) => {
      const read = readRefillValues(values);
      return "wrong" in read ? read.wrong : null;
    },
    save: async (values) => {
      const read = readRefillValues(values);
      if ("wrong" in read) return;
      await api.setRefill({ medicationId: id, refill: read.value, timeZone: zoneHere() });
    },
    explain: explainDoses,
    onSaved: () => done("doses.set.refill.saved"),
  });
  const { values, set, busy, problemOf } = form;
  const { kind } = values;
  return (
    <Screen head="compact" foot={<SaveFoot form={form} label={t("en", "doses.set.refill.save")} />}>
      <WhatIsSet medication={medication} set={refill && refillInWords(locale, refill)} />
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "doses.set.refill.about")}
      </Text>
      <OneChoice
        needed
        name="kind"
        label={t("en", "doses.set.refill.kind")}
        choices={KINDS.map((value) => ({
          value,
          label: t("en", `doses.set.refill.kind.${value}`),
        }))}
        value={kind}
        onChange={(value) => set({ kind: value ?? kind })}
        problem={problemOf("kind")}
        disabled={busy}
      />
      {kind === "date" ? (
        <DateField
          needsDay
          name="on"
          label={t("en", "doses.set.refill.on")}
          value={values.on}
          onChange={(on) => set({ on })}
          problem={problemOf("on")}
          disabled={busy}
        />
      ) : null}
      {kind === "amount" ? (
        <>
          <TextField
            name="onHand"
            next="perDose"
            label={t("en", "doses.set.refill.onHand")}
            hint={t("en", "doses.set.refill.onHand.hint")}
            value={values.onHand}
            onChange={(onHand) => set({ onHand })}
            problem={problemOf("onHand")}
            inputMode="decimal"
            autoComplete="off"
            disabled={busy}
          />
          <TextField
            name="perDose"
            label={t("en", "doses.set.refill.perDose")}
            hint={t("en", "doses.set.refill.perDose.hint")}
            value={values.perDose}
            onChange={(perDose) => set({ perDose })}
            problem={problemOf("perDose")}
            inputMode="decimal"
            autoComplete="off"
            disabled={busy}
          />
        </>
      ) : null}
      {refill ? (
        <RemoveSet
          label="doses.set.refill.remove"
          title="phone.doses.refill.remove.title"
          text="phone.doses.refill.remove.does"
          disabled={busy}
          onYes={async () => {
            await api.setRefill({ medicationId: id, refill: null, timeZone: zoneHere() });
            form.discard();
            done("doses.set.refill.removed");
          }}
        />
      ) : null}
    </Screen>
  );
}
