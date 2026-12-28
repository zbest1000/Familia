"use client";

import { t } from "@familia/copy";
import { withCareTeamMember } from "@familia/domain";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { useId, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { NEW } from "@/lib/care-team/pages";
import { LoadFailed } from "@/lib/load-failed";

import type { FieldSpec } from "@/lib/records/fields";
import type { CareTeamMember } from "@familia/domain";

/** Below these fields of a visit and a medication. */
const FIELDS = ["providerName", "prescriber", "pharmacy"];

type Props = {
  /** Of the box that gets the name, and then the focus. */
  id: string;
  field: FieldSpec;
  texts: Record<string, string>;
  onPick: (texts: Record<string, string>) => void;
};

/**
 * Fills in a name from the care team, so that they needn't type it, and it is the same in both
 * places. What stands there is still only text. The team is loaded when they ask for it.
 */
export function FromCareTeam(props: Props) {
  return FIELDS.includes(props.field.name) ? <Pick {...props} /> : null;
}

function Pick({ id, field, texts, onPick }: Props) {
  const list = useId();
  const [open, setOpen] = useState(false);
  const [team, setTeam] = useState<CareTeamMember[] | "loading" | "failed">("loading");
  const [filled, setFilled] = useState(false);
  /** Whom they picked before, so that nothing of that one is left if they pick another. */
  const [last, setLast] = useState<CareTeamMember>();

  async function load() {
    setTeam("loading");
    try {
      setTeam(await api.listCareTeam());
    } catch {
      setTeam("failed");
    }
  }

  function onOpen() {
    setOpen(!open);
    setFilled(false);
    if (!open) void load();
  }

  function onChoose(member: CareTeamMember) {
    flushSync(() => {
      const known = Array.isArray(team) ? team : [];
      onPick(withCareTeamMember(texts, field.name, member, { known, last }));
      setLast(member);
      setOpen(false);
      setFilled(true);
    });
    document.getElementById(id)?.focus();
  }

  return (
    <div className="mt-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? list : undefined}
        aria-label={t("en", "careTeam.pick.for", { field: t("en", field.label) })}
        onClick={onOpen}
        className="min-h-11 text-left text-sm underline"
      >
        {t("en", "careTeam.pick")}
      </button>
      {/* Always there, so that a screen reader says what comes into it. */}
      <Text role="status" className="text-sm">
        {filled ? t("en", "careTeam.pick.filled") : null}
      </Text>
      {open ? (
        <div id={list}>
          {team === "failed" ? (
            <LoadFailed message={t("en", "careTeam.loadFailed")} onRetry={() => void load()} />
          ) : team === "loading" || team.length === 0 ? (
            <Text emphasis="secondary" className="text-sm">
              {t("en", team === "loading" ? "state.loading" : "careTeam.none")}
            </Text>
          ) : (
            <ul className="flex flex-wrap gap-3">
              {team.map((member) => (
                <li key={member.id} className="max-w-full">
                  <button
                    type="button"
                    onClick={() => onChoose(member)}
                    className={`${SECOND_BUTTON} text-left [overflow-wrap:anywhere]`}
                  >
                    {[member.name, member.role].filter(Boolean).join(" · ")}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {/* What they typed here is still there when they come back. */}
          {Array.isArray(team) && team.length === 0 ? (
            <Link href={NEW} className="inline-flex min-h-11 items-center text-sm underline">
              {t("en", "careTeam.add")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
