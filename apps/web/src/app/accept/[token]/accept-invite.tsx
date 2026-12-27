"use client";

import { t } from "@familia/copy";
import { isConflict, isNotFound, isUnauthorized } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode, type Ref } from "react";

import { api } from "@/lib/api";
import { BloodQuestion, saidByBlood, type BloodAnswer } from "@/lib/blood-question";
import { LoadFailed } from "@/lib/load-failed";
import { NewPageLink } from "@/lib/new-page-link";
import { useRefocus } from "@/lib/refocus";
import { WithOrWithoutSession } from "@/lib/session";
import { whyFailed } from "@/lib/why-failed";

import type { RelationshipType } from "@familia/domain";

type Preview = Awaited<ReturnType<typeof api.previewInvite>>;

/** What the sender says that this person is to them. */
function whatTheySay(relationship: RelationshipType): string {
  if (relationship === "not_said") return t("en", "invite.notSaid");
  if (relationship === "custom") return t("en", "invite.other");
  if (relationship === "care_recipient") return t("en", "invite.theyCare");
  return t("en", "invite.youAre", {
    relationship: t("en", `relationship.${relationship}`).toLowerCase(),
  });
}

export function AcceptInvite() {
  return (
    <WithOrWithoutSession>{(signedIn) => <Invitation signedIn={signedIn} />}</WithOrWithoutSession>
  );
}

/** Starts afresh when someone signs in or out. */
function Invitation({ signedIn }: { signedIn: boolean }) {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [preview, setPreview] = useState<Preview | null>(null);
  /** Nothing more to do here, and why. */
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The invites that this person made. */
  const [mine, setMine] = useState<string[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [blood, setBlood] = useState<BloodAnswer>("");
  const [done, setDone] = useState<"accepted" | "declined" | null>(null);

  const { area, refocus } = useRefocus<HTMLElement>();

  const load = useCallback(() => {
    setLoadFailed(false);
    api.previewInvite(token).then(setPreview, (err: unknown) => {
      if (isNotFound(err)) setOver(t("en", "invite.notValid"));
      else setLoadFailed(true);
    });
  }, [token]);

  useEffect(load, [load]);

  useEffect(() => {
    if (!signedIn) return;
    api.listInvites().then(
      (invites) => setMine(invites.map(({ id }) => id)),
      () => undefined, // The API refuses to accept one's own invite too.
    );
  }, [signedIn]);

  function goToSignIn() {
    window.location.assign(`/signin?next=${encodeURIComponent(`/accept/${token}`)}`);
  }

  async function answer(accepted: boolean) {
    if (!signedIn) return goToSignIn();
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    const biologicalLink = saidByBlood(blood);
    try {
      if (accepted) {
        await api.acceptInvite(token, biologicalLink === undefined ? {} : { biologicalLink });
      } else {
        await api.declineInvite(token);
      }
      setDone(accepted ? "accepted" : "declined");
    } catch (err) {
      // Signed out meanwhile, and this page has started afresh.
      if (isUnauthorized(err)) return accepted ? goToSignIn() : undefined;
      // Answered, cancelled or ended since the page was opened.
      if (isConflict(err) || isNotFound(err)) setOver(t("en", "invite.ended"));
      else setError(whyFailed(err, t("en", "invite.failed")));
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  if (done) {
    return (
      <Page
        ref={area}
        title={t("en", done === "accepted" ? "invite.connected" : "invite.declined")}
      >
        <Card role="status" className="mt-6">
          <Text emphasis="secondary">
            {t("en", done === "accepted" ? "invite.connectedIntro" : "invite.declinedIntro")}
          </Text>
          <NewPageLink
            href={done === "accepted" ? "/family" : "/home"}
            className="mt-4 inline-block rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
          >
            {t("en", done === "accepted" ? "home.openFamily" : "page.goHome")}
          </NewPageLink>
        </Card>
      </Page>
    );
  }
  const own = preview !== null && mine.includes(preview.id);
  if (over || own) {
    return (
      <Page ref={area} title={t("en", "invite.title")}>
        <Card className="mt-6">
          <Text role="status" emphasis="secondary">
            {over ?? t("en", "invite.own")}
          </Text>
          <NewPageLink href="/home" className="mt-4 inline-block text-sm underline">
            {t("en", "page.goHome")}
          </NewPageLink>
        </Card>
      </Page>
    );
  }
  if (loadFailed) {
    return (
      <Page ref={area} title={t("en", "invite.title")}>
        <LoadFailed className="mt-6" message={t("en", "invite.loadFailed")} onRetry={load} />
      </Page>
    );
  }
  if (!preview) {
    return (
      <Page ref={area} title={t("en", "invite.title")}>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </Page>
    );
  }

  return (
    <Page ref={area} title={t("en", "invite.invited")}>
      <Text emphasis="secondary" className="mt-2 break-words">
        {t("en", "invite.intro", { name: preview.senderFirstName || t("en", "invite.someone") })}
      </Text>

      <Card className="mt-6">
        <Text>{whatTheySay(preview.proposedRelationship)}</Text>
        <Text className="mt-3">{t("en", "family.connecting")}</Text>
        {/* Signed out, the answer would be lost on the way through sign-in. */}
        {signedIn ? (
          <div className="mt-4">
            <BloodQuestion value={blood} onChange={setBlood} />
          </div>
        ) : null}
        <Text emphasis="secondary" className="mt-4 text-sm">
          {t("en", "invite.endLater")}{" "}
          {t("en", "invite.expires", { time: new Date(preview.expiresAt).toLocaleTimeString() })}
        </Text>
        {error ? (
          <Text role="alert" emphasis="error" className="mt-3 text-sm">
            {error}
          </Text>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            disabled={busy}
            onClick={() => void answer(true)}
            className="flex-1 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t("en", busy ? "invite.working" : "invite.accept")}
          </button>
          {!signedIn ? null : (
            <button
              disabled={busy}
              onClick={() => void answer(false)}
              className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {t("en", "invite.decline")}
            </button>
          )}
        </div>
      </Card>

      {!signedIn ? (
        <Text emphasis="secondary" className="mt-4 text-center text-sm">
          {t("en", "invite.signInFirst")} {t("en", "invite.declineSignedOut")}
        </Text>
      ) : null}
    </Page>
  );
}

function Page({
  ref,
  title,
  children,
}: {
  ref: Ref<HTMLElement>;
  title: string;
  children: ReactNode;
}) {
  return (
    <main ref={ref} className="mx-auto max-w-lg px-4 py-12">
      <Heading level={1} data-focus tabIndex={-1} className="outline-none">
        {title}
      </Heading>
      {children}
    </main>
  );
}
