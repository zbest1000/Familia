"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { type ReactNode, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { zoneHere } from "@/lib/doses/words";
import { useRefocus } from "@/lib/refocus";
import { ReminderForm } from "@/lib/reminders/reminder-form";
import { Switch } from "@/lib/reminders/switch";
import { useSend } from "@/lib/reminders/use-send";
import { nameOf, nextInWords, scheduleInWords } from "@/lib/reminders/words";
import { Said } from "@/lib/said";

import type { AutomaticReminderKind, Reminder, Reminders, ReminderSwitches } from "@familia/domain";

type Shown = {
  /** Takes the list as it is after a change. */
  onChanged: (all: Reminders) => void;
  /** The same, if the card is not there any more or stands somewhere else. */
  onMoved: (all: Reminders, said: CopyKey) => void;
};

/** One that the person made. */
export function ReminderCard({ reminder, ...props }: Shown & { reminder: Reminder }) {
  const { onChanged, onMoved } = props;
  const { locale } = useDates();
  const [changes, setChanges] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { id, schedule } = reminder;
  const name = nameOf(reminder);
  const when = schedule ? scheduleInWords(locale, schedule) : "";
  const label = t("en", "reminders.named", { name, schedule: when });

  if (changes) {
    return (
      <li>
        <Card>
          <div ref={area}>
            <ReminderForm
              saved={reminder}
              onSaved={(all) => {
                setChanges(false);
                onMoved(all, "reminders.saved");
              }}
              onCancel={() => {
                setChanges(false);
                refocus();
              }}
            />
          </div>
        </Card>
      </li>
    );
  }
  return (
    <li>
      <Card>
        <div ref={area} className="flex flex-col gap-2">
          <Heading
            level={3}
            data-focus
            tabIndex={-1}
            className="outline-none [overflow-wrap:anywhere]"
          >
            {name}
          </Heading>
          <Text>{when}</Text>
          <Switches
            {...{ reminder, label, onChanged }}
            send={(switches) => api.changeReminder(id, switches)}
          />
          <div className="mt-2 flex flex-wrap items-start gap-3">
            <button
              type="button"
              aria-label={t("en", "reminders.change.label", { name: label })}
              onClick={() => {
                setChanges(true);
                refocus();
              }}
              className={SECOND_BUTTON}
            >
              {t("en", "reminders.change")}
            </button>
            <AskFirst
              open={t("en", "reminders.delete")}
              label={t("en", "reminders.delete.label", { name: label })}
              title={t("en", "reminders.delete.title")}
              yes={t("en", "reminders.delete")}
              no={t("en", "reminders.delete.no")}
              failed={t("en", "reminders.failed")}
              onYes={async () => onMoved(await api.deleteReminder(id), "reminders.deleted")}
            >
              <Text>{t("en", "reminders.delete.about")}</Text>
            </AskFirst>
          </div>
        </div>
      </Card>
    </li>
  );
}

/** One that takes its times from the records. `reminder` is undefined before it was ever on. */
export function AutomaticCard({
  kind,
  reminder,
  onChanged,
}: {
  kind: AutomaticReminderKind;
  reminder: Reminder | undefined;
  onChanged: Shown["onChanged"];
}) {
  const name = t("en", `reminders.automatic.${kind}`);
  return (
    <li>
      <Card className="flex flex-col gap-2">
        <Heading level={3}>{name}</Heading>
        <Text>{t("en", `reminders.automatic.${kind}.about`)}</Text>
        <Switches
          {...{ reminder, label: name, onChanged }}
          send={(switches) =>
            api.switchAutomaticReminder({ ...switches, kind, timeZone: zoneHere() })
          }
        />
      </Card>
    </li>
  );
}

function Switches({
  reminder,
  label,
  send: request,
  onChanged,
}: {
  reminder: Reminder | undefined;
  label: string;
  send: (switches: ReminderSwitches) => Promise<Reminders>;
  onChanged: Shown["onChanged"];
}) {
  const { locale } = useDates();
  const { busy, error, send } = useSend(`reminder:switch:${reminder?.id ?? label}`);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { isOn = false, byEmail = false, next = null } = reminder ?? {};

  async function change(switches: ReminderSwitches) {
    const opener = document.activeElement;
    const all = await send(() => request(switches));
    if (all) onChanged(all);
    refocus(opener);
  }
  const one = (which: "isOn" | "byEmail", isChecked: boolean, text: CopyKey, about: CopyKey) => (
    <Switch
      label={t("en", about, { name: label })}
      checked={isChecked}
      disabled={busy}
      onChange={(checked) => void change({ [which]: checked })}
    >
      {t("en", text)}
    </Switch>
  );
  let state: ReactNode = null;
  if (isOn) {
    state = next
      ? t("en", "reminders.next", { when: nextInWords(locale, next) })
      : t("en", "reminders.noNext");
  } else if (reminder) state = t("en", "reminders.isOff");

  return (
    <div ref={area}>
      {state ? <Text emphasis="secondary">{state}</Text> : null}
      {one("isOn", isOn, "reminders.on", "reminders.on.label")}
      {isOn || byEmail ? one("byEmail", byEmail, "reminders.email", "reminders.email.label") : null}
      {isOn && !byEmail ? (
        <Text emphasis="secondary" className="text-sm">
          {t("en", "reminders.noEmail")}
        </Text>
      ) : null}
      <Said failed>{error}</Said>
    </div>
  );
}
