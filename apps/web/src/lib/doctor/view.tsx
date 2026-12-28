import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

import type { DoctorView, DoctorViewBlock } from "@familia/domain";

/** What the doctor reads. Everything in it is text that the API wrote. */
export function SharedView({ view }: { view: DoctorView }) {
  const { name, dateOfBirth, madeOn, openUntil, isIncomplete, sections } = view;
  return (
    <div data-testid="doctor-view" className="flex flex-col gap-4 [overflow-wrap:anywhere]">
      <div>
        <Heading level={1} data-focus tabIndex={-1} className="outline-none">
          {name}
        </Heading>
        {dateOfBirth ? (
          <Text className="mt-1">{t("en", "doctor.view.born", { date: dateOfBirth })}</Text>
        ) : null}
        <Text emphasis="secondary" className="mt-1 text-sm">
          {t("en", "doctor.view.asOf", { time: madeOn })}
        </Text>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "doctor.view.until", { time: openUntil })}
        </Text>
      </div>
      <Card>
        {isIncomplete ? (
          <Text className="font-medium">{t("en", "doctor.view.incomplete")}</Text>
        ) : null}
        <Text className="text-sm">{t("en", "doctor.view.kept")}</Text>
      </Card>
      {sections.map(({ title, blocks }, i) => (
        <section key={i} aria-labelledby={`part-${i}`}>
          <Heading level={2} id={`part-${i}`} className="!text-xl">
            {title}
          </Heading>
          {blocks.map((block, j) => (
            <Block key={j} block={block} />
          ))}
        </section>
      ))}
    </div>
  );
}

function Block({ block }: { block: DoctorViewBlock }) {
  if (block.type !== "list") {
    return (
      <Text className={`mt-2 ${block.type === "statement" ? "font-medium" : ""}`}>
        {block.text}
      </Text>
    );
  }
  return (
    <Card className="mt-3 !p-0">
      <ul className="divide-y divide-ink-200">
        {block.entries.map(({ name, details, marks, notes }, i) => (
          <li key={i} className="px-4 py-3">
            <p className="font-medium">{name}</p>
            {details.length > 0 ? <p className="text-sm">{details.join(" · ")}</p> : null}
            {marks.length > 0 ? <p className="text-sm text-ink-600">{marks.join(" · ")}</p> : null}
            {notes ? <p className="mt-1 whitespace-pre-wrap text-sm">{notes}</p> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
