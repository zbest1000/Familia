"use client";

import { LEGAL, t } from "@familia/copy";
import { accountProblem, isConflict, isNotFound, type ProposedFamily } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { whyFailed } from "@/lib/why-failed";

const { title, body, version } = LEGAL.family_name_age;

/** Why it could not be saved, or else what was done. The families may have changed. */
type OnDone = (problem: string | null, done: string | null) => void;

/**
 * People whom an invite once connected this person with. Agreeing shows them this person's
 * name and age, so the text about that is right here, in the version that is saved.
 */
export function ProposedFamilies({
  families,
  onDone,
}: {
  families: ProposedFamily[];
  onDone: OnDone;
}) {
  const [busy, setBusy] = useState(false);

  async function answer(family: ProposedFamily, agree: boolean) {
    const name = family.firstName;
    if (!agree && !confirm(t("en", "family.proposed.declineConfirm", { name }))) return;
    setBusy(true);
    try {
      if (!agree) {
        await api.declineProposedFamily(family.id);
        onDone(null, t("en", "family.proposed.declined"));
      } else {
        const { state } = await api.agreeToFamily(family.id, { family_name_age: version });
        const done = state === "open" ? "family.proposed.opened" : "family.proposed.waiting";
        onDone(null, t("en", done, { name }));
      }
    } catch (err) {
      const isOpen = (await accountProblem(err)) === "already_open";
      if (isOpen && agree) onDone(null, t("en", "family.proposed.opened", { name }));
      else if (isOpen) onDone(t("en", "family.proposed.openedFirst", { name }), null);
      else onDone(await problemWith(err), null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="proposed" className="mt-8">
      <Heading level={2} id="proposed" className="!text-xl">
        {t("en", "family.proposed.title")}
      </Heading>
      <Text className="mt-2">{t("en", "family.proposed.intro")}</Text>
      <Card className="mt-4 space-y-3">
        <Heading level={3}>{title}</Heading>
        {body.map((paragraph) => (
          <Text key={paragraph} className="text-sm">
            {paragraph}
          </Text>
        ))}
      </Card>
      <ul className="mt-4 space-y-3">
        {families.map((family) => {
          const person = [family.firstName, family.lastName].filter(Boolean).join(" ");
          const button = (action: "agree" | "decline") => (
            <button
              disabled={busy}
              onClick={() => void answer(family, action === "agree")}
              aria-label={`${t("en", `family.proposed.${action}`)}: ${person}`}
              className={
                action === "agree"
                  ? "rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  : "rounded-md border border-zinc-300 px-3 py-2 text-sm"
              }
            >
              {t("en", `family.proposed.${action}`)}
            </button>
          );
          return (
            <li key={family.id}>
              <Card className="break-words">
                <Text>
                  <strong>{person}</strong>
                </Text>
                <Text emphasis="secondary" className="text-sm">
                  {t("en", "family.proposed.name", { name: family.name })}
                </Text>
                {family.iAgreed ? (
                  <Text className="mt-2 text-sm">
                    {t("en", "family.proposed.waiting", { name: family.firstName })}
                  </Text>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {family.iAgreed ? null : button("agree")}
                  {button("decline")}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function problemWith(err: unknown): Promise<string> {
  if ((await accountProblem(err)) === "text_changed") {
    return t("en", "family.proposed.textChanged");
  }
  if (isConflict(err)) return t("en", "family.proposed.tooMany");
  if (isNotFound(err)) return t("en", "family.proposed.gone");
  return whyFailed(err, t("en", "family.proposed.failed"));
}
