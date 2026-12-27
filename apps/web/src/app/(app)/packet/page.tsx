"use client";

import { t } from "@familia/copy";
import {
  PACKET_SECTION_OF,
  type PacketChoices,
  type PacketItemRef,
  PacketSection,
  TEXT_LIMITS,
} from "@familia/domain";
import { type PacketProblem, packetProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { download } from "@/lib/download";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useFreshAuth } from "@/lib/fresh-auth";
import { LoadFailed } from "@/lib/load-failed";
import { PacketProblemText } from "@/lib/packet/problem";
import { isPrinted, SensitiveItems } from "@/lib/packet/sensitive-items";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { useSession } from "@/lib/session";
import { whyNotSaved } from "@/lib/why-failed";

const refOf = ({ kind, id }: PacketItemRef): PacketItemRef => ({ kind, id });

/** What goes into the PDF is what is not in `left`. Nothing sensitive is chosen beforehand. */
const EMPTY = { reason: "", left: [] as PacketSection[], chosen: [] as string[] };

export default function PacketPage() {
  const [draft, setDraft, forget] = useDraft("packet", EMPTY);
  const { reason, left, chosen } = draft;
  const set = (some: Partial<typeof EMPTY>) => {
    setDraft({ ...draft, ...some });
    setMade(null);
  };
  /** What was said about the last one that was made. */
  const [made, setMade] = useState<string | null>(null);
  const [choices, setChoices] = useState<PacketChoices | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const { busy, begin, end, isHere, tell } = useSaving("packet");
  const [error, setError] = useState<PacketProblem | string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { shown } = useSession();
  const { withFreshAuth, freshAuthDialog } = useFreshAuth();
  const button = useRef<HTMLButtonElement>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setChoices(await api.getPacketChoices());
    } catch {
      setChoices(null);
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const items = choices?.items ?? [];
  const unchecked = choices?.unchecked ?? [];
  const isWanted = (section: PacketSection | null) => !section || !left.includes(section);
  const included = items.filter((item) => isPrinted(item, { left, chosen }));
  const isIncomplete = left.length > 0 || included.length < items.length || unchecked.length > 0;

  async function onGenerate(e: FormEvent) {
    e.preventDefault();
    if (!choices) return;
    setError(null);
    setMade(null);
    const label = t("en", "packet.reason");
    const found = findProblem([
      { id: "reason", label, value: reason, limit: TEXT_LIMITS.packetReason },
    ]);
    setProblem(found);
    if (found) return goToProblem(found);
    if (!begin()) return;
    const page = { href: "/packet", name: t("en", "left.packet.page") } as const;
    let isMade = false;
    let wrong: FieldProblem | null = null;
    try {
      const packet = await withFreshAuth(() =>
        api.generateDoctorPacket({
          ...(reason.trim() && { reason: reason.trim() }),
          sections: PacketSection.options.filter((section) => !left.includes(section)),
          includeSensitive: included.map(refOf),
          // What this page says is missing. Without exactly that by now, no PDF is made.
          leftOut: [
            ...items.filter((item) => !included.includes(item) && isWanted(item.section)),
            ...unchecked.filter(
              ({ kind }) => kind !== "answer" && isWanted(PACKET_SECTION_OF[kind]),
            ),
          ].map(refOf),
          nameByHand: choices.nameByHand,
        }),
      );
      if (!packet) {
        if (!isHere()) tell({ failed: true, text: t("en", "left.packet.notYet"), page });
        return;
      }
      // Someone else may be signed in now. Then this page closes, or is closed already.
      await shown();
      const date = new Date().toISOString().slice(0, 10);
      const file = { blob: packet.result, name: t("en", "packet.fileName", { date }) };
      isMade = true;
      forget();
      if (!isHere()) return tell({ text: t("en", "left.packet.ready"), file });
      download(file.blob, file.name);
      setMade(t("en", isIncomplete ? "packet.madeIncomplete" : "packet.made"));
    } catch (err) {
      if (!isHere()) {
        // Not why, which could say something about their records.
        const text = whyNotSaved(err, t("en", "left.packet.failed"));
        return tell({ failed: true, text, page });
      }
      const why = await packetProblem(err);
      if (why?.is === "choiceChanged") await load();
      if (why?.is !== "unprintable") {
        return setError(why ?? whyNotSaved(err, t("en", "packet.failed")));
      }
      // The reason has its own message, below the field.
      const places = why.places.filter(({ kind }) => kind !== "reason");
      if (places.length > 0) setError({ ...why, places });
      if (places.length < why.places.length) {
        wrong = { id: "reason", message: t("en", "packet.unprintable.reason") };
        setProblem(wrong);
      }
    } finally {
      end(isMade);
      refocus(isMade ? null : wrong ? document.getElementById(wrong.id) : button.current);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.packet")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "packet.intro")}
      </Text>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "packet.neverIn")}
      </Text>

      <Card className="mt-6">
        <form onSubmit={(e) => void onGenerate(e)} className="flex flex-col gap-3">
          {/* Not while it works: the PDF has what is on the page. */}
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-6">
            <Field
              id="reason"
              label={t("en", "packet.reason")}
              hint={t("en", "packet.reason.hint")}
              value={reason}
              onChange={(v) => set({ reason: v })}
              problem={problem}
            />
            <Sections left={left} onChange={(next) => set({ left: next })} />
            {loadFailed ? (
              <LoadFailed message={t("en", "packet.loadFailed")} onRetry={() => void load()} />
            ) : choices ? (
              <SensitiveItems
                items={items}
                left={left}
                chosen={chosen}
                onChange={(next) => set({ chosen: next })}
              />
            ) : (
              <Text emphasis="secondary" className="text-sm">
                {t("en", "state.loading")}
              </Text>
            )}
          </fieldset>

          {unchecked.length > 0 ? (
            <Text className="text-sm">{t("en", "packet.unchecked")}</Text>
          ) : null}
          {choices?.nameByHand ? (
            <Text className="text-sm">{t("en", "packet.nameByHand")}</Text>
          ) : null}
          {error ? (
            <div role="alert" className="flex flex-col gap-1 break-words">
              {typeof error === "string" ? (
                <Text emphasis="error" className="text-sm">
                  {error}
                </Text>
              ) : (
                <PacketProblemText problem={error} />
              )}
            </div>
          ) : null}

          {/* Only once the page can say what will be left out. */}
          <button ref={button} type="submit" disabled={busy || !choices} className={MAIN_BUTTON}>
            {t("en", busy ? "packet.making" : "packet.make")}
          </button>
          <div ref={area}>
            <Said className="">{made}</Said>
          </div>
        </form>

        <Text emphasis="tertiary" className="mt-4 text-xs">
          {t("en", "packet.logged")}
        </Text>
      </Card>
      {freshAuthDialog}
    </main>
  );
}

function Sections({
  left,
  onChange,
}: {
  left: PacketSection[];
  onChange: (left: PacketSection[]) => void;
}) {
  return (
    <fieldset aria-describedby="sections-hint" className="min-w-0">
      <legend className="font-semibold">{t("en", "packet.sections")}</legend>
      <Text id="sections-hint" emphasis="secondary" className="text-sm">
        {t("en", "packet.sections.hint")}
      </Text>
      {PacketSection.options.map((section) => (
        <label key={section} className="flex min-h-11 items-center gap-3 py-1 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0"
            checked={!left.includes(section)}
            onChange={(e) =>
              onChange(
                e.target.checked ? left.filter((other) => other !== section) : [...left, section],
              )
            }
          />
          {t("en", `packet.section.${section}`)}
        </label>
      ))}
      <div aria-live="polite">
        {left.includes("allergies") ? (
          <Text className="text-sm font-medium">{t("en", "packet.noAllergies")}</Text>
        ) : null}
      </div>
    </fieldset>
  );
}
