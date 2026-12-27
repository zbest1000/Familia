import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { UserDbService } from "../common/user-db.service";

import type { RequestUser } from "../auth/auth.types";

const QueryDto = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.uuid().optional(),
  eventType: z.string().optional(),
  scope: z.enum(["mine", "by_me"]).default("mine"),
});

/**
 * Whether nobody knows who did it: entered the wrong codes, or used the link in the
 * email that turns the second step off, which needs no sign-in. The entry names the
 * owner, because this login may write no other name, but the log must not say that it
 * was them. "What I did" leaves it out after reading, so a page there can be shorter
 * than the limit.
 */
const isByUnknown = ({ eventType, metadata }: AuditTrailEntry) =>
  eventType === "security.second_step_guessed" ||
  (eventType === "security.mfa_changed" && metadata.via === "undo_link");

/**
 * What an entry says only for us. `emailTried`: that we wrote to someone else about it.
 *
 * Entries from before said how two people are related in a way that shows what one of
 * them said about being related by blood. Entries never change, so it goes here.
 */
const forThePerson = ({
  emailTried: _emailTried,
  relationshipClass: _class,
  variantKey: _variant,
  ...metadata
}: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [
      key,
      typeof value === "string" ? value.replace(/^biological_/, "") : value,
    ]),
  );

type AuditTrailEntry = {
  eventId: string;
  eventType: string;
  subjectId: string;
  actorUserId: string | null;
  targetUserId: string;
  fromState: string | null;
  toState: string | null;
  metadata: Record<string, unknown>;
  policyVersion: string;
  requestSource: string;
  clientIp: string | null;
  createdAt: Date;
};

@UseGuards(AuthGuard)
@Controller("audit")
export class AuditController {
  constructor(private readonly db: UserDbService) {}

  /**
   * Returns audit entries for the current user.
   * - scope='mine': entries where the user is the TARGET (privacy view —
   *   "who touched my data"). This is the privacy-promise surface.
   * - scope='by_me': only those where the user is also the ACTOR ("what I did
   *   with my own data"). What a user did to someone else is in that person's
   *   trail, and nobody else can read it.
   *
   * `byMe` says whether it was the user. If not, or if nobody knows, there is no IP
   * address: it may be someone else's. Nobody else's ID is sent as the one who did
   * it: they may be a stranger who tried to read these records.
   *
   * Cursor-paginated by eventId. See docs/14 §11.
   */
  @Get()
  async list(@CurrentUser() me: RequestUser, @Query() rawQuery: unknown) {
    const q = QueryDto.parse(rawQuery);

    const rows = await this.db.read(
      me.userId,
      (tx) => tx.$queryRaw<AuditTrailEntry[]>`
        SELECT * FROM app.audit_trail(
          ${q.scope === "by_me"}, ${q.eventType ?? null}::text, ${q.cursor ?? null}::text, ${q.limit + 1}::int
        )`,
    );

    const hasMore = rows.length > q.limit;
    const entries = hasMore ? rows.slice(0, q.limit) : rows;
    const nextCursor = hasMore ? (entries.at(-1)?.eventId ?? null) : null;

    const items = entries.map((entry) => {
      const { actorUserId, ...item } = entry;
      const byMe = !isByUnknown(entry) && actorUserId === me.userId;
      return {
        ...item,
        metadata: forThePerson(item.metadata),
        clientIp: byMe ? item.clientIp : null,
        byMe,
      };
    });
    return {
      items: q.scope === "by_me" ? items.filter((item) => item.byMe) : items,
      nextCursor,
    };
  }
}
