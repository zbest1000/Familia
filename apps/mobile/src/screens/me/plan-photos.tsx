// The photos of an insurance card in the form for a plan. One that is chosen stays on the phone only
// until the plan is saved: see picked.ts.

import { t } from "@familia/copy";
import { PLAN_PHOTO_TYPES, PLAN_SIDES, type InsurancePlan, type PlanSide } from "@familia/domain";
import { MAX_DOCUMENT_BYTES } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { asUpload, throwAway, type Picked } from "../../records/picked";
import { PickFile } from "../../records/PickFile";
import { Button, Part, Text } from "../../ui";

import type { PlanPhoto, PlanValues } from "../../lib/me/plan-form";
import type { Form } from "../../lib/use-form";

/** The documents that chosen photos became, so that a second try doesn't upload them again. */
const uploaded = new WeakMap<Picked, string>();

const photoOf = (values: PlanValues, side: PlanSide): PlanPhoto =>
  side === "front" ? values.front : values.back;

/** What can't be a photo of a card, in words. The API would refuse it. */
function whyNot({ type, size }: Picked): string | null {
  if (!(PLAN_PHOTO_TYPES as readonly string[]).includes(type)) {
    return t("en", "insurance.photo.wrongType");
  }
  if (size <= MAX_DOCUMENT_BYTES) return null;
  return t("en", "vault.tooLarge", { megabytes: String(MAX_DOCUMENT_BYTES / 1024 / 1024) });
}

async function idOf(side: PlanSide, { id, file }: PlanPhoto): Promise<string | null> {
  if (!file) return id;
  const before = uploaded.get(file);
  if (before) return before;
  const added = await api.uploadDocument({
    ...{ file: asUpload(file), kind: "insurance", sensitivity: "sensitive" },
    title: t("en", `insurance.photo.title.${side}`),
    // The numbers on it are theirs to type: nothing reads them.
    read: "no",
  });
  uploaded.set(file, added.id);
  return added.id;
}

/** Puts what they chose into their documents, and says which ones the plan has then. */
export const uploadPhotos = async (values: PlanValues) => ({
  front: await idOf("front", values.front),
  back: await idOf("back", values.back),
});

export function throwAwayPhotos({ front, back }: PlanValues): void {
  for (const { file } of [front, back]) if (file) throwAway(file);
}

/** Without the copies on the phone. One that is uploaded already stays chosen. */
const withoutFiles = (values: PlanValues): PlanValues => {
  const left = ({ id, file }: PlanPhoto) => ({
    id: (file && uploaded.get(file)) ?? id,
    file: null,
  });
  return { ...values, front: left(values.front), back: left(values.back) };
};

/**
 * When they leave the form, or the app locks, the copies go. What they typed stays, as in every
 * form. While the plan is being saved they are still needed: then call what this returns after it.
 */
export function usePhotosGo(name: string): () => void {
  const drafts = useDrafts();
  const now = useRef({ name, drafts });
  now.current = { name, drafts };
  const isHere = useRef(false);
  const clear = useRef(() => {
    if (isHere.current) return;
    const { name, drafts } = now.current;
    const values = drafts.latest(name).values as PlanValues | undefined;
    if (!values || (!values.front.file && !values.back.file)) return;
    throwAwayPhotos(values);
    drafts.change(name, { values: withoutFiles(values) });
  });
  useEffect(() => {
    isHere.current = true;
    const { current: go } = clear;
    return () => {
      isHere.current = false;
      if (!now.current.drafts.latest(now.current.name).busy) go();
    };
  }, []);
  return clear.current;
}

/** Both sides, each with a photo to take or to choose. `saved` shows one that the plan has. */
export function PlanPhotos({
  form,
  plan,
  saved,
  chosen,
}: {
  form: Form<PlanValues>;
  plan: InsurancePlan | null;
  saved: (planId: string, side: PlanSide) => React.ReactNode;
  chosen: (uri: string, side: PlanSide) => React.ReactNode;
}) {
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const set = (side: PlanSide, next: PlanPhoto) => {
    const { file } = photoOf(form.now(), side);
    if (file && file !== next.file) throwAway(file);
    form.set(side === "front" ? { front: next } : { back: next });
  };
  return (
    <Part title={t("en", "insurance.form.photos")}>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "insurance.photos.hint")}
      </Text>
      <View style={styles.sides}>
        {PLAN_SIDES.map((side) => {
          const { id, file } = photoOf(form.values, side);
          const isSaved =
            id !== null && id === (side === "front" ? plan?.frontPhotoId : plan?.backPhotoId);
          return (
            <PickFile
              key={side}
              name={side}
              label={t("en", `insurance.photo.label.${side}`)}
              ways={["camera", "photos"]}
              asJpeg
              problem={form.problemOf(side)}
              disabled={form.busy}
              whyNot={whyNot}
              onPick={(picked) => {
                // They left, or the app locked, while they were in the camera.
                if (!isHere.current) return throwAway(picked);
                set(side, { id: photoOf(form.now(), side).id, file: picked });
              }}
            >
              {file || id ? (
                <>
                  {file ? (
                    chosen(file.uri, side)
                  ) : plan && isSaved ? (
                    saved(plan.id, side)
                  ) : (
                    <Text>{t("en", "insurance.photo.saved")}</Text>
                  )}
                  <Button
                    look="quiet"
                    label={t("en", "insurance.photo.takeOff")}
                    accessibilityLabel={`${t("en", "insurance.photo.takeOff")} (${t("en", `insurance.photo.${side}`)})`}
                    disabled={form.busy}
                    onPress={() => set(side, { id: null, file: null })}
                  />
                </>
              ) : null}
            </PickFile>
          );
        })}
      </View>
    </Part>
  );
}

const styles = StyleSheet.create({
  // More than within a side, so that each photo belongs to its own name.
  sides: { gap: space.s6 },
});
