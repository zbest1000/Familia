"use client";

import { t } from "@familia/copy";
import { isConflict, isNotFound, isUnauthorized } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { api } from "@/lib/api";
import { BloodQuestion, saidByBlood, type BloodAnswer } from "@/lib/blood-question";

import type { RelationshipType } from "@familia/domain";

type Preview = Awaited<ReturnType<typeof api.previewInvite>>;

/** What the sender says that this person is to them. */
function whatTheySay(relationship: RelationshipType): string {
  if (relationship === "not_said" || relationship === "custom") return t("en", "invite.notSaid");
  if (relationship === "care_recipient") return t("en", "invite.theyCare");
  return t("en", "invite.youAre", {
    relationship: t("en", `relationship.${relationship}`).toLowerCase(),
  });
}

export function AcceptInvite() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;

  const [preview, setPreview] = useState<Preview | null>(null);
  /** Nothing more to do here, and why. */
  const [over, setOver] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // Undefined until we know, and null when signed out.
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [blood, setBlood] = useState<BloodAnswer>("");
  const [done, setDone] = useState<"accepted" | "declined" | null>(null);

  useEffect(() => {
    if (!token) return;
    api.previewInvite(token).then(setPreview, () => setOver(t("en", "invite.notValid")));
  }, [token]);

  useEffect(() => {
    api.me().then(
      (user) => setMe(user.id),
      (err: unknown) => setMe(isUnauthorized(err) ? null : undefined),
    );
  }, []);

  function goToSignIn() {
    router.push(`/signin?next=${encodeURIComponent(`/accept/${token}`)}`);
  }

  async function answer(accepted: boolean) {
    if (me === null) return goToSignIn();
    setBusy(true);
    setFailed(false);
    const biologicalLink = saidByBlood(blood);
    try {
      if (accepted) {
        await api.acceptInvite(token, biologicalLink === undefined ? {} : { biologicalLink });
      } else {
        await api.declineInvite(token);
      }
      setDone(accepted ? "accepted" : "declined");
    } catch (err) {
      if (isUnauthorized(err)) return goToSignIn();
      // Answered, cancelled or ended since the page was opened.
      if (isConflict(err) || isNotFound(err)) setOver(t("en", "invite.ended"));
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Page title={t("en", done === "accepted" ? "invite.connected" : "invite.declined")}>
        <Card className="mt-6">
          <Text emphasis="secondary">
            {t("en", done === "accepted" ? "invite.connectedIntro" : "invite.declinedIntro")}
          </Text>
          <a
            href={done === "accepted" ? "/family" : "/home"}
            className="mt-4 inline-block rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
          >
            {t("en", done === "accepted" ? "home.openFamily" : "page.goHome")}
          </a>
        </Card>
      </Page>
    );
  }
  const own = preview !== null && preview.sender.id === me;
  if (over || own) {
    return (
      <Page title={t("en", "invite.title")}>
        <Card className="mt-6">
          <Text emphasis="secondary">{over ?? t("en", "invite.own")}</Text>
          <a href="/home" className="mt-4 inline-block text-sm underline">
            {t("en", "page.goHome")}
          </a>
        </Card>
      </Page>
    );
  }
  if (!preview) {
    return (
      <Page title={t("en", "invite.title")}>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </Page>
    );
  }

  return (
    <Page title={t("en", "invite.invited")}>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "invite.intro")}
      </Text>

      <Card className="mt-6">
        <Text>{whatTheySay(preview.proposedRelationship)}</Text>
        <Text className="mt-3">{t("en", "family.connecting")}</Text>
        {/* Signed out, the answer would be lost on the way through sign-in. */}
        {me ? (
          <div className="mt-4">
            <BloodQuestion value={blood} onChange={setBlood} />
          </div>
        ) : null}
        <Text emphasis="secondary" className="mt-4 text-sm">
          {t("en", "invite.endLater")}{" "}
          {t("en", "invite.expires", { time: new Date(preview.expiresAt).toLocaleTimeString() })}
        </Text>
        {failed ? (
          <Text role="alert" emphasis="error" className="mt-3 text-sm">
            {t("en", "invite.failed")}
          </Text>
        ) : null}

        <div className="mt-5 flex gap-2">
          <button
            disabled={busy}
            onClick={() => void answer(true)}
            className="flex-1 rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t("en", busy ? "invite.working" : "invite.accept")}
          </button>
          <button
            disabled={busy}
            onClick={() => void answer(false)}
            className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm font-semibold disabled:opacity-50"
          >
            {t("en", "invite.decline")}
          </button>
        </div>
      </Card>

      {me === null ? (
        <Text emphasis="secondary" className="mt-4 text-center text-sm">
          {t("en", "invite.signInFirst")}
        </Text>
      ) : null}
    </Page>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <Heading level={1}>{title}</Heading>
      {children}
    </main>
  );
}
