import { t } from "@familia/copy";
import { FlexWidget } from "react-native-android-widget";

import { ICONS } from "../ui/Icon";

import { heightOf, largest } from "./fit";
import { Box, EDGE, groundOf, HIGH, LEAST, Lines, pressable, WIDE, Words, type Room } from "./look";
import { OneLine } from "./OneLine";

import type { Found } from "./dose";

type Allergies = {
  /** All of them, or null if not every one may be named. */
  names: string | null;
  /** Instead of the names: how many there are. */
  count: string;
  updated: string;
  updatedOn: string;
  hasNone: boolean;
};
/** What is on the card, as far as it may be shown. Null: only the way to the card. */
export function cardWords(found: Found, now: Date): Allergies | null {
  const allergies = typeof found === "string" ? undefined : found.allergies;
  if (!allergies || now.getTime() > Date.parse(allergies.until)) return null;
  const { names, count, updatedInWords: updatedOn } = allergies;
  return {
    names: names && names.length > 0 ? names.join(", ").replaceAll("\n", " ") : null,
    count:
      count === 0
        ? t("en", "emergency.card.noAllergies")
        : count === 1
          ? t("en", "widget.card.count.one")
          : t("en", "widget.card.count", { count }),
    updated: t("en", "widget.card.updated", { date: updatedOn }),
    updatedOn,
    hasNone: count === 0,
  };
}

const TITLE = t("en", "emergency.card.title");
const LIST = t("en", "emergency.card.allergies");
const NOT_VERIFIED = t("en", "emergency.card.notVerified");
/** An edge of ink around it, as on the card itself. */
const FRAME = 2;
/** At least as round as phones cut widgets, so that the edge is never cut off at a corner. */
const ROUND = 28;

/** The way to the card, and wide enough also its allergies. It is white in the dark too. */
export function EmergencyCard({ says, room }: { says: Allergies | null; room: Room }) {
  const colors = groundOf("light");
  const isLow = room.height < HIGH;
  const edge = { x: isLow ? 10 : EDGE, y: isLow ? 0 : EDGE };
  // The library adds the frame to the padding.
  const inside = {
    ...room,
    width: room.width - 2 * (edge.x + FRAME),
    height: room.height - 2 * (edge.y + FRAME),
  };
  const details = says && room.width >= WIDE ? drawDetails(says, inside) : null;
  return (
    <FlexWidget
      {...pressable("familia://card", details?.said ?? t("en", "widget.said.card"))}
      style={{
        ...{ width: "match_parent", height: "match_parent" },
        ...{ paddingHorizontal: edge.x, paddingVertical: edge.y },
        ...{ backgroundColor: colors.ground, borderColor: colors.words },
        ...{ borderWidth: FRAME, borderRadius: ROUND },
      }}
    >
      {details?.drawn ?? (isLow || room.width >= WIDE ? beside(inside) : below(inside))}
    </FlexWidget>
  );
}

const beside = (room: Room) => (
  <OneLine
    icon={ICONS.emergency}
    name={TITLE}
    more={t("en", "widget.card.open")}
    room={room}
    colors={groundOf("light")}
  />
);

const ICON = 24;
/** The icon above, and the name of the card below it. */
function below(room: Room) {
  const colors = groundOf("light");
  const { width, height, fontScale } = room;
  const open = t("en", "widget.card.open");
  return (
    largest(fontScale, LEAST, (scale) => {
      const high =
        ICON * scale +
        heightOf(TITLE, "h3", scale, width) +
        heightOf(open, "bodySmall", scale, width);
      if (high > height) return null;
      return (
        <Box width="match_parent" height="match_parent" justifyContent="space-between">
          <Lines d={ICONS.emergency} size={ICON * scale} color={colors.words} />
          <Box width="match_parent">
            <Words letters="h3" scale={scale} color={colors.words}>
              {TITLE}
            </Words>
            <Words letters="bodySmall" scale={scale} color={colors.notes}>
              {open}
            </Words>
          </Box>
        </Box>
      );
    }) ?? beside(room)
  );
}

/**
 * Either all allergies, or only how many: half a list is more dangerous than none. Null if not even
 * that has room.
 */
function drawDetails(
  { names, count, updated, updatedOn, hasNone }: Allergies,
  { width, height, fontScale }: Room,
) {
  const colors = groundOf("light");
  const make = (lead: string, notes: string[], said: string) => {
    // Never smaller than they want it: rather only how many.
    const high =
      heightOf(LIST, "label", fontScale, width) +
      heightOf(lead, "h3", fontScale, width) +
      notes.reduce((all, note) => all + heightOf(note, "bodySmall", fontScale, width), 0);
    if (high > height) return null;
    const drawn = (
      <Box width="match_parent" height="match_parent" justifyContent="space-between">
        <Box width="match_parent">
          <Words letters="label" scale={fontScale} color={colors.notes}>
            {LIST}
          </Words>
          <Words letters="h3" scale={fontScale} color={colors.words}>
            {lead}
          </Words>
        </Box>
        <Box width="match_parent">
          {notes.map((note) => (
            <Words key={note} letters="bodySmall" scale={fontScale} color={colors.notes}>
              {note}
            </Words>
          ))}
        </Box>
      </Box>
    );
    return { drawn, said };
  };
  const all =
    names === null
      ? null
      : make(
          names,
          [NOT_VERIFIED, updated],
          t("en", "widget.said.card.names", { names, date: updatedOn }),
        );
  const instead = `${TITLE}. ${LIST}: ${count} ${updated}.`;
  return all ?? make(count, hasNone ? [NOT_VERIFIED, updated] : [updated], instead);
}
