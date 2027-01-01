"use client";

import { type CopyKey, doseOf, t } from "@familia/copy";
import { localeOf, toDial } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";

import { SECOND_LINK } from "@/lib/buttons";
import { dateInWords } from "@/lib/details-form";
import { shownName } from "@/lib/names";

import type { EmergencyView } from "@familia/domain";
import type { ReactNode } from "react";

/** Nothing for "active", which is what everyone expects. */
const statusOf = (status: string): string | null => {
  if (status === "active") return null;
  if (status === "unknown") return t("en", "record.statusNotStated");
  return t("en", `record.status.${status}` as CopyKey);
};

/** Of a record that a doctor wrote through a visit share. The words of `recordMarks`. */
export const originOf = ({ fromClinician }: { fromClinician?: true }): string | null =>
  fromClinician ? t("en", "record.fromClinician") : null;

const severityOf = (severity: string | null): string | null =>
  severity && severity !== "unknown" ? t("en", `field.severity.${severity}` as CopyKey) : null;

/**
 * The emergency card, the same for everyone: the preview, the page behind the code and the copy
 * on a device all show it with this. The most urgent comes first.
 */
export function CardView({ card }: { card: EmergencyView }) {
  const { name, birthDate, bloodType, allergies, medications, conditions, contacts } = card;
  const moment = new Intl.DateTimeFormat(localeOf(card.country), {
    dateStyle: "long",
    timeStyle: "short",
  });
  return (
    <Card className="flex flex-col gap-5" data-testid="emergency-card">
      <div>
        <Heading level={2}>{name ? shownName(name) : t("en", "emergency.card.noName")}</Heading>
        {birthDate ? (
          <Text className="mt-1">
            {t("en", "emergency.card.born", { date: dateInWords(birthDate) })}
          </Text>
        ) : null}
      </div>
      <Part title="emergency.card.allergies" none="emergency.card.noAllergies">
        {allergies.map((one, i) => (
          <Line
            key={i}
            name={one.name}
            details={[one.reaction, severityOf(one.severity), statusOf(one.status), originOf(one)]}
          />
        ))}
      </Part>
      <Part title="emergency.card.medications" none="emergency.card.noMedications">
        {medications.map((one, i) => (
          <Line
            key={i}
            name={one.name}
            details={[doseOf(one), one.frequency, statusOf(one.status), originOf(one)]}
          />
        ))}
      </Part>
      {conditions.length > 0 ? (
        <Part title="emergency.card.conditions">
          {conditions.map((one, i) => (
            <Line key={i} name={one.name} details={[statusOf(one.status), originOf(one)]} />
          ))}
        </Part>
      ) : null}
      {bloodType ? (
        <Part title="emergency.card.bloodType">
          <Line name={bloodType} details={[]} />
        </Part>
      ) : null}
      {contacts.length > 0 ? (
        <Part title="emergency.card.contacts">
          {contacts.map((one, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <strong className="block text-lg font-medium">{shownName(one.name)}</strong>
                <span className="text-ink-600">
                  {[one.relation, one.phone].filter(Boolean).join(" · ")}
                </span>
              </span>
              <a
                href={`tel:${toDial(one.phone)}`}
                className={`max-w-full [overflow-wrap:anywhere] ${SECOND_LINK}`}
              >
                {t("en", "emergency.card.call", { name: shownName(one.name) })}
              </a>
            </li>
          ))}
        </Part>
      ) : null}
      <div className="border-t border-ink-200 pt-4 text-sm">
        <Text className="font-medium">{t("en", "emergency.card.notVerified")}</Text>
        <Text>{t("en", "emergency.card.incomplete")}</Text>
        <Text emphasis="secondary">
          {t("en", "emergency.card.updated", { time: moment.format(new Date(card.updatedAt)) })}
        </Text>
      </div>
    </Card>
  );
}

function Part({
  title,
  none,
  children,
}: {
  title: CopyKey;
  /** What to say without any, where people could take silence for "no". */
  none?: CopyKey;
  children: ReactNode;
}) {
  const isEmpty = Array.isArray(children) && children.length === 0;
  return (
    <section aria-label={t("en", title)}>
      <Heading level={3} className="!text-base !font-semibold text-ink-600">
        {t("en", title)}
      </Heading>
      {isEmpty && none ? (
        <Text className="mt-1">{t("en", none)}</Text>
      ) : (
        <ul className="mt-1 flex flex-col gap-3">{children}</ul>
      )}
    </section>
  );
}

function Line({ name, details }: { name: string; details: (string | null)[] }) {
  const more = details.filter(Boolean).join(" · ");
  return (
    <li className="[overflow-wrap:anywhere]">
      <strong className="block text-lg font-medium">{name}</strong>
      {more ? <span className="text-ink-600">{more}</span> : null}
    </li>
  );
}
