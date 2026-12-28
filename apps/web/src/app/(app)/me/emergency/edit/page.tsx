"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { EditCard } from "@/lib/emergency/edit-card";
import { ToCheck } from "@/lib/emergency/to-check";
import { LoadFailed } from "@/lib/load-failed";

import type { EmergencyCard } from "@familia/sdk";

export default function EditEmergencyPage() {
  const [data, setData] = useState<EmergencyCard | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await api.emergencyCard());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "emergency.edit.title")}</Heading>
      {data ? (
        <>
          <ToCheck {...data.toCheck} />
          <EditCard data={data} />
        </>
      ) : failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "emergency.loadFailed")}
          onRetry={() => void load()}
        />
      ) : (
        <Text className="mt-6">{t("en", "state.loading")}</Text>
      )}
    </main>
  );
}
