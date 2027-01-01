"use client";

import { t } from "@familia/copy";
import { isTeen } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_LINK } from "@/lib/buttons";
import { ConnectionCard } from "@/lib/connect/connection-card";
import { CHECK_PAGE } from "@/lib/connect/pages";
import { StartButton } from "@/lib/connect/start-button";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSession } from "@/lib/session";

import type { HealthConnections } from "@familia/sdk";

/** The systems that can be connected, the ones that are, and what waits to be checked. */
export function Connections() {
  const [all, setAll] = useState<HealthConnections | null>(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const load = useCallback(async () => {
    try {
      setAll(await api.listConnections());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const taken = new Set(all?.connections.map(({ system }) => system));
  const open = all?.systems.filter(({ id }) => !taken.has(id)) ?? [];
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "connect.title")}</Heading>
      <div ref={area}>
        <Said>{said}</Said>
      </div>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "connect.loadFailed")}
          onRetry={() => {
            setFailed(false);
            void load();
          }}
        />
      ) : null}
      {!all ? (
        failed ? null : (
          <Text emphasis="secondary" className="mt-4">
            {t("en", "state.loading")}
          </Text>
        )
      ) : (
        <>
          {all.toCheck > 0 ? <ToCheck count={all.toCheck} /> : null}
          {all.systems.length === 0 && all.connections.length === 0 ? (
            <Nothing />
          ) : (
            <div className="mt-2 space-y-2">
              <Text emphasis="secondary">{t("en", "connect.intro")}</Text>
              <Text emphasis="secondary">{t("en", "connect.kinds")}</Text>
            </div>
          )}
          {all.connections.length > 0 ? (
            <section aria-labelledby="yours" className="mt-6">
              <Heading level={2} id="yours" className="!text-xl">
                {t("en", "connect.yours")}
              </Heading>
              <ul className="mt-3 space-y-3">
                {all.connections.map((connection) => (
                  <li key={connection.id}>
                    <ConnectionCard
                      connection={connection}
                      reload={load}
                      onDisconnected={() => {
                        setSaid(t("en", "connect.disconnected"));
                        void load().then(() => refocus());
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {open.length > 0 ? (
            <section aria-labelledby="available" className="mt-6">
              <Heading level={2} id="available" className="!text-xl">
                {t("en", "connect.available")}
              </Heading>
              <ul className="mt-3 space-y-3">
                {open.map(({ id, name }) => (
                  <li key={id}>
                    <Card>
                      <Heading level={3} className="!text-lg [overflow-wrap:anywhere]">
                        {name}
                      </Heading>
                      <StartButton system={id} name={name} />
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
      <Link href="/records" className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "nav.records")}
      </Link>
    </main>
  );
}

function ToCheck({ count }: { count: number }) {
  const text = count === 1 ? "connect.check.count.one" : "connect.check.count.many";
  return (
    <Card className="mt-6">
      <Text>{t("en", text, { count })}</Text>
      <p className="mt-3">
        <Link href={CHECK_PAGE} className={MAIN_LINK}>
          {t("en", count === 1 ? "connect.check.goOne" : "connect.check.go")}
        </Link>
      </p>
    </Card>
  );
}

function Nothing() {
  const { user } = useSession();
  return (
    <Card className="mt-6">
      {isTeen(user) ? (
        <Text>{t("en", "teen.connect.off")}</Text>
      ) : (
        <>
          <Text>{t("en", "connect.none")}</Text>
          <Text emphasis="secondary" className="mt-1">
            {t("en", "connect.none.about")}
          </Text>
        </>
      )}
      <p className="mt-3">
        <Link href="/add" className={SECOND_LINK}>
          {t("en", "connect.none.add")}
        </Link>
      </p>
    </Card>
  );
}
