"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useState } from "react";
import { flushSync } from "react-dom";

import { isNewer, type Kind, KINDS, newestTexts, type Texts } from "@/lib/legal-texts";

import type { AccountConsent } from "@familia/domain";
import type { Agreements } from "@familia/sdk";

const LABEL: Record<Kind, CopyKey> = { terms: "agree.terms", health_data: "agree.health_data" };
const MISSING: Record<Kind, CopyKey> = {
  terms: "agree.terms.missing",
  health_data: "agree.health_data.missing",
};

const goTo = (kind: Kind | undefined) => document.getElementById(`agree-${kind}`)?.focus();

/** The kinds that this person agreed to before, in whatever version. */
export const agreedBefore = (consents: AccountConsent[]): Kind[] =>
  KINDS.filter((kind) => consents.some((consent) => consent.kind === kind));

/**
 * The boxes for these agreements, and what they say. A box starts empty and belongs to one
 * version of its text: a newer text empties it. What is agreed to is the version that the
 * box shows, or that its link names. Put them in `Settled`.
 *
 * `shown`: the texts to begin with. `changedBefore`: those to show in full, because the
 * person agreed to an older version.
 */
export function useAgreements(
  kinds: readonly Kind[],
  shown: Texts,
  changedBefore: readonly Kind[] = [],
) {
  const [texts, setTexts] = useState(shown);
  const [ticked, setTicked] = useState<readonly Kind[]>([]);
  const [changed, setChanged] = useState(changedBefore);
  const [missing, setMissing] = useState<readonly Kind[]>([]);

  /** The versions they agreed to. Null if a box is empty, and then it says which. */
  function agreed(): Agreements | null {
    const empty = kinds.filter((kind) => !ticked.includes(kind));
    flushSync(() => setMissing(empty));
    if (empty.length > 0) {
      goTo(empty[0]);
      return null;
    }
    return { terms: texts.terms.version, health_data: texts.health_data.version };
  }

  /** After the API said that a text is newer: shows it. False if there is none to show yet. */
  async function showNewer(): Promise<boolean> {
    const newest = await newestTexts();
    if (!newest) return false;
    const newer = kinds.filter((kind) => isNewer(kind, newest, texts));
    if (newer.length === 0) return false;
    flushSync(() => {
      setTexts({
        terms: newer.includes("terms") ? newest.terms : texts.terms,
        health_data: newer.includes("health_data") ? newest.health_data : texts.health_data,
      });
      setChanged((some) => [...some, ...newer]);
      setTicked((some) => some.filter((kind) => !newer.includes(kind)));
    });
    goTo(newer[0]);
    return true;
  }

  const boxes = (
    <div className="flex flex-col gap-4">
      {kinds.map((kind) => {
        // eslint-disable-next-line security/detect-object-injection -- one of two names
        const [{ title, body, version }, label, needed] = [texts[kind], LABEL[kind], MISSING[kind]];
        const isMissing = missing.includes(kind);
        const id = `agree-${kind}`;
        return (
          <Card key={kind} className="flex flex-col gap-2">
            {changed.includes(kind) ? (
              <div className="space-y-3">
                <Text className="text-sm font-semibold">{t("en", "agree.changed")}</Text>
                <Heading level={2} className="!text-xl">
                  {title}
                </Heading>
                {body.map((paragraph) => (
                  <Text key={paragraph} className="text-sm">
                    {paragraph}
                  </Text>
                ))}
              </div>
            ) : null}
            <label htmlFor={id} className="flex items-start gap-3 py-1 text-sm font-medium">
              <input
                id={id}
                type="checkbox"
                checked={ticked.includes(kind)}
                onChange={(e) => {
                  const now = e.target.checked;
                  setTicked((some) => (now ? [...some, kind] : some.filter((k) => k !== kind)));
                  if (now) setMissing((some) => some.filter((k) => k !== kind));
                }}
                aria-invalid={isMissing ? true : undefined}
                aria-describedby={isMissing ? `${id}-problem` : undefined}
                className="mt-0.5 h-5 w-5 shrink-0"
              />
              <span>{t("en", label)}</span>
            </label>
            {isMissing ? (
              <Text id={`${id}-problem`} role="alert" emphasis="error" className="text-sm">
                {t("en", needed)}
              </Text>
            ) : null}
            <Link
              href={`/legal/${kind}?version=${version}`}
              target="_blank"
              rel="noreferrer"
              className="self-start py-1 text-sm underline"
            >
              {t("en", "agree.read", { title })}
            </Link>
          </Card>
        );
      })}
    </div>
  );

  return { agreed, showNewer, boxes };
}
