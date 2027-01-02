import { t } from "@familia/copy";
import { addDays, todayHere } from "@familia/domain";
import { isNotFound, type SessionSummary } from "@familia/sdk";

import { api } from "../../lib/api";
import { dayOf, useDayInWords } from "../../lib/dates";
import { useDates } from "../../lib/me/dates";
import { notice } from "../../lib/notice";
import { keepTime } from "../../lib/one-line";
import { useLoad } from "../../lib/use-load";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { Part, Row, Rows, Screen, Text, WhenLoaded } from "../../ui";

import { AskFirst } from "./parts";

export function deviceLabel({ kind, browser, system }: SessionSummary): string {
  const what = kind === "app" ? t("en", "sessions.app") : (browser ?? t("en", "sessions.browser"));
  return system ? t("en", "sessions.deviceOn", { what, system }) : what;
}

/**
 * Where they are signed in. Another device can be signed out here. This phone can't: that is in
 * Me, which also removes what the phone keeps.
 */
export function DevicesScreen() {
  const loaded = useLoad(() => api.listSessions(), t("en", "sessions.loadFailed"));
  const { refresh } = loaded;
  return (
    <Screen intro={t("en", "phone.acct.devices")} refresh={refresh} parts>
      <WhenLoaded of={loaded}>
        {(sessions) => {
          const here = sessions.filter(({ current }) => current);
          const others = sessions.filter(({ current }) => !current);
          return (
            <>
              {here.length > 0 ? <Devices sessions={here} refresh={refresh} /> : null}
              {others.length > 0 ? (
                <Part title={t("en", "phone.acct.otherDevices")}>
                  <Devices sessions={others} refresh={refresh} />
                </Part>
              ) : null}
            </>
          );
        }}
      </WhenLoaded>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "sessions.widgets")}
      </Text>
    </Screen>
  );
}

function Devices({
  sessions,
  refresh,
}: {
  sessions: SessionSummary[];
  refresh: () => Promise<void>;
}) {
  const { locale } = useDates();
  const inWords = useDayInWords();
  const format = (options: Intl.DateTimeFormatOptions) => {
    const words = new Intl.DateTimeFormat(locale, options);
    return (time: string) => keepTime(words.format(new Date(time)));
  };
  const clock = format({ timeStyle: "short" });
  const minute = format({ dateStyle: "medium", timeStyle: "short" });
  const second = format({ dateStyle: "medium", timeStyle: "medium" });
  const near = (time: string) => {
    const at = new Date(time);
    const isNear = [todayHere(), addDays(todayHere(), -1)].includes(dayOf(at));
    return isNear ? `${inWords(at)}, ${clock(time)}` : minute(time);
  };
  const asWords = (one: SessionSummary) =>
    [deviceLabel(one), near(one.lastSeenAt), near(one.signedInAt)].join();
  const said = sessions.map(asWords);
  /** The seconds only where two would read the same: then they are all that tells them apart. */
  const isTwice = (one: SessionSummary) =>
    said.filter((other) => other === asWords(one)).length > 1;
  return (
    <Rows>
      {sessions.map((one) => {
        const inTime = isTwice(one) ? second : near;
        const [lastUsed, signedIn] = [inTime(one.lastSeenAt), inTime(one.signedInAt)];
        return (
          <Row
            key={one.id}
            title={deviceLabel(one)}
            note={[
              t("en", "phone.acct.lastUsed", { time: lastUsed }),
              t("en", "phone.acct.signedIn", { time: signedIn }),
            ]}
            {...(one.current
              ? { tag: { text: t("en", "phone.acct.thisPhone"), look: "done" as const } }
              : {
                  beside: (
                    <SignOut
                      id={one.id}
                      device={deviceLabel(one)}
                      times={t("en", "phone.devices.times", { lastUsed, signedIn })}
                      refresh={refresh}
                    />
                  ),
                })}
          />
        );
      })}
    </Rows>
  );
}

const SignOut = ({
  id,
  device,
  times,
  refresh,
}: {
  id: string;
  device: string;
  /** Two can be of the same kind. */
  times: string;
  refresh: () => Promise<void>;
}) => (
  <AskFirst
    compact
    open={t("en", "action.signOut")}
    label={t("en", "sessions.signOutDevice", { device, times })}
    title={t("en", "phone.devices.ask", { device })}
    text={`${times}\n\n${t("en", "phone.devices.ask.does")}`}
    yes={t("en", "action.signOut")}
    no={t("en", "action.cancel")}
    look="main"
    why={(err) =>
      whyNotSurelySaved(err, {
        failed: t("en", "sessions.signOutFailed"),
        unsure: t("en", "privacy.withdraw.unsure"),
      })
    }
    onYes={async () => {
      let said = t("en", "sessions.signedOut", { device });
      try {
        await api.revokeSession(id);
      } catch (err) {
        // It ended by itself, or the other phone has renewed it under a new ID.
        if (!isNotFound(err)) throw err;
        said = t("en", "sessions.changed");
      }
      notice.show(said);
      await refresh();
    }}
  />
);
