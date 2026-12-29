"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { SharedKinds } from "@/lib/sharing/shared-kinds";

import type { SharedKind } from "@familia/domain";

/** "What Ben shares with you", on the page of a family: also that it is nothing. */
export function SharedFrom({ userId, name }: { userId: string; name: string }) {
  const [kinds, setKinds] = useState<SharedKind[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const all = await api.sharedWithMe();
      setKinds(all.find((one) => one.userId === userId)?.kinds ?? []);
    } catch {
      setFailed(true);
    }
  }, [userId]);
  useEffect(() => void load(), [load]);

  return (
    <section className="flex w-full flex-col gap-2">
      <Heading level={3} className="break-words !text-base">
        {t("en", "shared.from", { name })}
      </Heading>
      {failed ? (
        <LoadFailed message={t("en", "shared.loadFailed")} onRetry={() => void load()} />
      ) : kinds === null ? (
        <Text emphasis="secondary" className="text-sm">
          {t("en", "state.loading")}
        </Text>
      ) : (
        <SharedRecords userId={userId} name={name} kinds={kinds} />
      )}
    </section>
  );
}

/** Read only, and with who can see that this person looked. */
export function SharedRecords({
  userId,
  name,
  kinds,
}: {
  userId: string;
  name: string;
  kinds: SharedKind[];
}) {
  if (kinds.length === 0) {
    return <Text className="text-sm">{t("en", "shared.from.nothing", { name })}</Text>;
  }
  return (
    <>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "shared.from.about", { name })} {t("en", "shared.from.keep", { name })}
      </Text>
      <SharedKinds
        kinds={kinds}
        load={(kind) => api.readShared(userId, kind)}
        gone={t("en", "shared.gone", { name })}
      />
    </>
  );
}
