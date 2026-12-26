import { familyEnabled } from "@familia/domain";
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
   * app.audit_trail() leaves out other people's IP addresses, and the actor of
   * an alert whose sender chose not to be identified. A null actorUserId on an
   * alert entry therefore means "hidden", not "system".
   *
   * `byMe` says whether it was the user. If not, or if nobody knows, there is no IP
   * address: it may be someone else's. With family features off, that is all:
   * nobody else's ID is sent, not even for old entries about sharing.
   *
   * Cursor-paginated by eventId. See docs/14 §11.
   */
  @Get()
  async list(@CurrentUser() me: RequestUser, @Query() rawQuery: unknown) {
    const q = QueryDto.parse(rawQuery);

    const rows = await this.db.run(
      me.userId,
      (tx) => tx.$queryRaw<AuditTrailEntry[]>`
        SELECT * FROM app.audit_trail(
          ${q.scope === "by_me"}, ${q.eventType ?? null}::text, ${q.cursor ?? null}::text, ${q.limit + 1}::int
        )`,
    );

    const hasMore = rows.length > q.limit;
    const entries = hasMore ? rows.slice(0, q.limit) : rows;
    const nextCursor = hasMore ? (entries.at(-1)?.eventId ?? null) : null;

    const sharing = familyEnabled(process.env.FAMILY_ENABLED);
    const items = entries.map((entry) => {
      const { actorUserId, ...item } = entry;
      const actor = isByUnknown(entry) ? null : actorUserId;
      const byMe = actor === me.userId;
      return {
        ...item,
        clientIp: byMe ? item.clientIp : null,
        byMe,
        ...(sharing ? { actorUserId: actor } : {}),
      };
    });
    return {
      items: q.scope === "by_me" ? items.filter((item) => item.byMe) : items,
      nextCursor,
    };
  }
}
