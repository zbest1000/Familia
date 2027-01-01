import {
  FamilySharingInput,
  PersonSharingInput,
  RelationshipAnswer,
  SharedKindOf,
  TEXT_LIMITS,
  Uuid,
} from "@familia/domain";
import { z } from "zod";

import { nameText, visibleText } from "../common/visible-text";

/** The version of the text that they were shown. Strict, as nothing else is agreed to here. */
const ShowNameAndAge = z.strictObject({ family_name_age: z.string().max(40) });
/**
 * What comes after the # in a link. One that can't be right gets the same answer as an old
 * one: "" is the token of no link. Only text that can't be stored is a 400, for every route,
 * before it gets here: see StorableTextPipe.
 */
const LinkToken = z.string().max(200).catch("");

export const CreateFamilyDto = z.object({
  name: nameText(TEXT_LIMITS.familyName),
  accept: ShowNameAndAge,
  /** Without it, sending the same form again makes another family. */
  draftId: Uuid.optional(),
});
export type CreateFamilyDto = z.infer<typeof CreateFamilyDto>;

/** To a proposed family. */
export const AgreeDto = z.object({ accept: ShowNameAndAge });
export type AgreeDto = z.infer<typeof AgreeDto>;

export const PreviewFamilyDto = z.object({ token: LinkToken });

export const AskToJoinDto = z.object({ token: LinkToken, accept: ShowNameAndAge });
export type AskToJoinDto = z.infer<typeof AskToJoinDto>;

export const AnswerRequestDto = z.object({ approve: z.boolean() });
export const OfferFamilyDto = z.object({ userId: z.uuid() });
export const AnswerOfferDto = z.object({ accept: z.boolean() });

/**
 * How someone in my families is related to me. No type takes back all that I said. Strict:
 * whoever misspells the private answer must not think that it was saved.
 */
export const SetRelationshipDto = z
  .strictObject({
    type: RelationshipAnswer.nullable(),
    /** Left out: stays as it is. Null: takes it back. The other person never learns it. */
    biologicalLink: z.boolean().nullable().optional(),
  })
  .refine(({ type, biologicalLink }) => type !== null || biologicalLink == null, {
    path: ["biologicalLink"],
    error: "needs a type",
  });
export type SetRelationshipDto = z.infer<typeof SetRelationshipDto>;

export const SetMutedDto = z.strictObject({ muted: z.boolean() });
export const BlockPersonDto = z.object({ userId: z.uuid() });

export const CreateAlertDto = z.object({
  type: z.enum(["hereditary_risk", "general_health_update", "wellness_trend", "emergency"]),
  topic: visibleText(TEXT_LIMITS.alertTopic),
  recipientUserIds: z.array(z.uuid()).min(1).max(50),
  /** Always with the sender's name. The other modes are only in alerts from before that. */
  disclosureMode: z.literal("identified").default("identified"),
  personalNote: z.string().max(2000).optional(),
  /** Without it, sending the same form again sends another alert. */
  draftId: Uuid.optional(),
});
export type CreateAlertDto = z.infer<typeof CreateAlertDto>;

/** What I share, and one kind of it. Strict: nobody may think that a misspelled choice counts. */
export const FamilySharingDto = FamilySharingInput;
export const PersonSharingDto = PersonSharingInput;
export const SharedKindOfDto = SharedKindOf;
