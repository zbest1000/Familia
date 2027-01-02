import { t } from "@familia/copy";
import { hasHiddenCharacters } from "@familia/domain";
import { useRef, useState } from "react";

import { api } from "../../lib/api";
import { whyNoFamily } from "../../lib/family/family";
import { whyTooLong } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { SaveFoot, Screen, TextField, useForm } from "../../ui";

import { ACCEPT, Agree, OnlyWithFamilies } from "./parts";

/** For so long, another name is a correction of what was tried. As on the website. */
const CORRECTS_FOR = 60 * 60_000;

/** A new family, with its first link. */
export const FamilyNewScreen = () => (
  <OnlyWithFamilies>
    <NewFamily />
  </OnlyWithFamilies>
);

function NewFamily() {
  const go = useGo();
  /** Not in the form, which is kept while they look at other pages: the box begins empty. */
  const [agrees, setAgrees] = useState(false);
  const made = useRef<{ id: string; isLinked: boolean } | null>(null);
  const label = t("en", "family.new.name");
  const form = useForm<{ name: string; agrees?: undefined }>({
    name: "family:new",
    start: { name: "" },
    check: ({ name }) => {
      const wrong = !name.trim()
        ? t("en", "family.new.noName")
        : (whyTooLong(label, name, "familyName") ??
          (hasHiddenCharacters(name.trim()) ? t("en", "name.hidden") : null));
      if (wrong) return { field: "name", message: wrong };
      return agrees ? null : { field: "agrees", message: t("en", "family.agree.missing") };
    },
    labels: { name: label },
    correctsFor: CORRECTS_FOR,
    save: async ({ name }, { draftId }) => {
      const { id } = await api.createFamily(name.trim(), ACCEPT, draftId);
      // Its page has a button for it, if this fails.
      const isLinked = await api.createFamilyLink(id).then(
        () => true,
        () => false,
      );
      made.current = { id, isLinked };
    },
    onSaved: () => {
      // Back leads from there to their families, and not to this form.
      go.to("Family");
      go.to("FamilyOne", { ...made.current, isNew: true });
    },
    explain: (err) => whyNoFamily(err, t("en", "family.new.failed"), t("en", "family.new.unsure")),
  });
  return (
    <Screen
      head="compact"
      intro={t("en", "family.new.intro")}
      foot={<SaveFoot form={form} label={t("en", "family.new.create")} />}
      parts
    >
      <TextField
        name="name"
        label={label}
        value={form.values.name}
        onChange={(name) => form.set({ name })}
        problem={form.problemOf("name")}
        disabled={form.busy}
        isName
      />
      <Agree
        whoSees={t("en", "family.new.whoSees")}
        isOn={agrees}
        onChange={(isOn) => {
          setAgrees(isOn);
          form.set({});
        }}
        isMissing={form.problemOf("agrees") !== null && !agrees}
        disabled={form.busy}
      />
    </Screen>
  );
}
