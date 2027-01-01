"use client";

import { type CopyKey, t } from "@familia/copy";
import { AutomaticReminderKind, type Reminders } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { zoneHere } from "@/lib/doses/words";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { AutomaticCard, ReminderCard } from "@/lib/reminders/reminder-card";
import { ReminderForm } from "@/lib/reminders/reminder-form";
import { useSend } from "@/lib/reminders/use-send";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

/** What the person wants to be reminded of, when, and whether by email. */
export default function RemindersPage() {
  const [all, setAll] = useState<Reminders | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [adds, setAdds] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const adding = useRefocus<HTMLDivElement>();
  const settings = useSend("reminders:settings");

  const load = useCallback(async () => {
    setFailed(null);
    try {
      setAll(await api.getReminders(zoneHere()));
    } catch (err) {
      setFailed(whyFailed(err, t("en", "reminders.loadFailed")));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const onChanged = (now: Reminders) => {
    setAll(now);
    setSaid(null);
  };
  /** The message is at the top, with the focus. */
  const onMoved = (now: Reminders, text: CopyKey) => {
    setAll(now);
    setSaid(t("en", text));
    refocus();
  };
  async function change(input: { timeZone?: string; emails?: false }, done: CopyKey) {
    const opener = document.activeElement;
    setSaid(null);
    const now = await settings.send(() => api.changeReminderSettings(input));
    if (now) onMoved(now, done);
    else refocus(opener);
  }

  if (failed) {
    return (
      <Page>
        <LoadFailed className="mt-6" message={failed} onRetry={() => void load()} />
      </Page>
    );
  }
  if (!all) {
    return (
      <Page>
        <Text className="mt-6">{t("en", "state.loading")}</Text>
      </Page>
    );
  }
  const mine = all.reminders.filter(({ schedule }) => schedule !== null);
  const here = zoneHere();
  return (
    <Page>
      <div ref={area}>
        <Said>{said}</Said>
        <Said failed>{settings.error}</Said>
      </div>
      <Text className="mt-4">{t("en", "reminders.zone", { zone: all.timeZone })}</Text>
      {all.timeZone === here ? null : (
        <Card className="mt-3 flex flex-col items-start gap-3">
          <Text>{t("en", "reminders.zone.other", { zone: here })}</Text>
          <button
            type="button"
            disabled={settings.busy}
            onClick={() => void change({ timeZone: here }, "reminders.zone.changed")}
            className={SECOND_BUTTON}
          >
            {t("en", "reminders.zone.change")}
          </button>
        </Card>
      )}

      <Section title="reminders.mine">
        {mine.length === 0 ? (
          <Text className="mt-2">{t("en", "reminders.none")}</Text>
        ) : (
          <ul className="mt-3 flex flex-col gap-4">
            {mine.map((reminder) => (
              <ReminderCard key={reminder.id} {...{ reminder, onChanged, onMoved }} />
            ))}
          </ul>
        )}
        <div ref={adding.area} className="mt-4">
          {adds ? (
            <Card>
              <ReminderForm
                saved={null}
                onSaved={(now) => {
                  setAdds(false);
                  onMoved(now, "reminders.saved");
                }}
                onCancel={() => {
                  setAdds(false);
                  adding.refocus();
                }}
              />
            </Card>
          ) : (
            <button
              type="button"
              data-focus
              onClick={() => {
                setAdds(true);
                adding.refocus();
              }}
              className={SECOND_BUTTON}
            >
              {t("en", "reminders.add")}
            </button>
          )}
        </div>
      </Section>

      <Section title="reminders.automatic">
        <Text className="mt-2">{t("en", "reminders.automatic.about")}</Text>
        <ul className="mt-3 flex flex-col gap-4">
          {AutomaticReminderKind.options.map((kind) => (
            <AutomaticCard
              key={kind}
              reminder={all.reminders.find((one) => one.kind === kind)}
              {...{ kind, onChanged }}
            />
          ))}
        </ul>
      </Section>

      {all.reminders.some(({ byEmail }) => byEmail) ? (
        <Card className="mt-8 flex flex-col items-start gap-3">
          <Text>{t("en", "reminders.stop.about")}</Text>
          <button
            type="button"
            disabled={settings.busy}
            onClick={() => void change({ emails: false }, "reminders.stopped")}
            className={SECOND_BUTTON}
          >
            {t("en", "reminders.stop")}
          </button>
        </Card>
      ) : null}
    </Page>
  );
}

const Section = ({ title, children }: { title: CopyKey; children: ReactNode }) => (
  <section aria-label={t("en", title)} className="mt-8">
    <Heading level={2} className="!text-xl">
      {t("en", title)}
    </Heading>
    {children}
  </section>
);

const Page = ({ children }: { children: ReactNode }) => (
  <main className="mx-auto max-w-3xl px-4 py-8">
    <Heading level={1}>{t("en", "reminders.title")}</Heading>
    <Text emphasis="secondary" className="mt-1">
      {t("en", "reminders.intro")}
    </Text>
    {children}
  </main>
);
