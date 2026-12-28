"use client";

import { type CopyKey, t } from "@familia/copy";
import { connectProblem } from "@familia/sdk";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_LINK } from "@/lib/buttons";
import { CONNECT_PAGE } from "@/lib/connect/pages";
import { whyFailed } from "@/lib/why-failed";

const REASONS: Record<string, CopyKey> = {
  attempt_over: "connect.return.over",
  no_patient: "connect.return.noPatient",
};

/** Where the other system sends people back, with a code in the address that works once. */
export function ConnectReturn() {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const begun = useRef(false);

  useEffect(() => {
    // React runs effects twice while we develop.
    if (begun.current) return;
    begun.current = true;
    const params = new URLSearchParams(window.location.search);
    // Nobody finds the code in the history, and loading the page again does not send it again.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    const [state, code] = [params.get("state"), params.get("code")];
    if (!state || !code) return setProblem(t("en", "connect.return.refused"));
    api.finishConnection({ state, code }).then(
      () => router.replace(CONNECT_PAGE),
      async (err: unknown) => {
        const reason = REASONS[(await connectProblem(err)) ?? ""] ?? "connect.return.failed";
        setProblem(whyFailed(err, t("en", reason)));
      },
    );
  }, [router]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "connect.return.title")}</Heading>
      <Text role="status" className="mt-4">
        {problem ? "" : t("en", "connect.return.working")}
      </Text>
      {problem ? (
        <>
          <Text role="alert">{problem}</Text>
          <p className="mt-4">
            <Link href={CONNECT_PAGE} className={SECOND_LINK}>
              {t("en", "connect.return.back")}
            </Link>
          </p>
        </>
      ) : null}
    </main>
  );
}
