import { t } from "@familia/copy";
import { isNotFound } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";

import { api } from "../../lib/api";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import { useHere } from "../../lib/use-here";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Loading, LoadFailed, Screen, Text } from "../../ui";

import { Handover } from "./Handover";

import type { ScreenProps } from "../../features/types";
import type { DoctorShareSecret } from "@familia/domain";

type Now = { is: "loading" | "gone" } | { is: "failed"; why: string } | DoctorShareSecret;

/**
 * The link and the code of one that is open, once more. It is opened with the ID, and asks for them
 * itself: in the route, they could end up in a log.
 */
export function DoctorReadyScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const go = useGo();
  const { withFreshAuth, freshAuth } = useFreshAuth();
  const [now, setNow] = useState<Now>({ is: "loading" });
  const isHere = useHere();

  const load = useCallback(async () => {
    setNow({ is: "loading" });
    try {
      const shown = await withFreshAuth(() => api.showDoctorShare(id));
      if (shown) setNow(shown.result);
      // They didn't want to say who they are, or have left already.
      else if (isHere()) go.back();
    } catch (err) {
      setNow(
        isNotFound(err)
          ? { is: "gone" }
          : { is: "failed", why: whyFailed(err, t("en", "doctor.ready.failed")) },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only for this one
  }, [id, withFreshAuth]);
  useEffect(() => void load(), [load]);

  return (
    <Screen resetOn={"url" in now ? "ready" : "asked"}>
      {freshAuth ??
        ("url" in now ? (
          <Handover secret={now} onClose={go.back} />
        ) : now.is === "failed" ? (
          <LoadFailed message={now.why} onRetry={() => void load()} />
        ) : now.is === "gone" ? (
          <>
            <Text>{t("en", "doctor.ready.gone")}</Text>
            <Button label={t("en", "phone.doctor.new.look")} onPress={go.back} />
          </>
        ) : (
          <Loading as="lines" />
        ))}
    </Screen>
  );
}
