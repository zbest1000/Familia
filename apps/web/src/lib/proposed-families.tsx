"use client";

import { LEGAL, t } from "@familia/copy";
import { accountProblem, isNotFound, type ProposedFamily } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { Block } from "@/lib/block";
import { Settled } from "@/lib/settled";
import { whyNoFamily } from "@/lib/why-no-family";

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

  async function onAgree({ id, firstName: name }: ProposedFamily) {
    setBusy(true);
    try {
      const { state } = await api.agreeToFamily(id, { family_name_age: version });
      const done = state === "open" ? "family.proposed.opened" : "family.proposed.waiting";
      onDone(null, t("en", done, { name }));
    } catch (err) {
      const isOpen = (await accountProblem(err)) === "already_open";
      if (isOpen) onDone(null, t("en", "family.proposed.opened", { name }));
      else onDone(await whyNot(err), null);
    }
    setBusy(false);
  }

  async function onDecline({ id, firstName: name }: ProposedFamily) {
    try {
      await api.declineProposedFamily(id);
      onDone(null, t("en", "family.proposed.declined"));
    } catch (err) {
      const isOpen = (await accountProblem(err)) === "already_open";
      onDone(isOpen ? t("en", "family.proposed.openedFirst", { name }) : await whyNot(err), null);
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
      {/* A new one when a family goes, because the next one moves to where it was. */}
      <Settled key={families.map(({ id }) => id).join()}>
        <ul className="mt-4 space-y-3">
          {families.map((family) => {
            const { id, userId, name, firstName, lastName, iAgreed } = family;
            const person = [firstName, lastName].filter(Boolean).join(" ");
            return (
              <li key={id}>
                <Card className="break-words">
                  <Text>
                    <strong>{person}</strong>
                  </Text>
                  <Text emphasis="secondary" className="text-sm">
                    {t("en", "family.proposed.name", { name })}
                  </Text>
                  {iAgreed ? (
                    <Text className="mt-2 text-sm">
                      {t("en", "family.proposed.waiting", { name: firstName })}
                    </Text>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {iAgreed ? null : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onAgree(family)}
                        aria-label={`${t("en", "family.proposed.agree")}: ${person}`}
                        className="min-h-11 rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {t("en", "family.proposed.agree")}
                      </button>
                    )}
                    <AskFirst
                      open={t("en", "family.proposed.decline")}
                      label={`${t("en", "family.proposed.decline")}: ${person}`}
                      title={t("en", "family.proposed.declineTitle", { name: firstName })}
                      yes={t("en", "family.proposed.decline")}
                      no={t("en", "action.cancel")}
                      failed={t("en", "family.proposed.failed")}
                      onYes={() => onDecline(family)}
                    >
                      <Text className="text-sm">
                        {t("en", "family.proposed.declineDoes", { name: firstName })}
                      </Text>
                    </AskFirst>
                    <Block
                      userId={userId}
                      name={firstName}
                      onBlocked={() => onDone(null, t("en", "block.done", { name: firstName }))}
                    />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      </Settled>
    </section>
  );
}

async function whyNot(err: unknown): Promise<string> {
  const failed = t("en", isNotFound(err) ? "family.proposed.gone" : "family.proposed.failed");
  return whyNoFamily(err, failed);
}
