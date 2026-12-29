import { heightOf, largest, widthOf } from "./fit";
import { Box, LEAST, Lines, Words, type Ground, type Room } from "./look";

const ICON = 20;
const GAP = 8;

/** An icon and a name beside it, for the lowest widgets. The icon goes before the name does. */
export function OneLine({
  icon,
  name,
  more,
  room: { width, height, fontScale },
  colors,
}: {
  icon: string;
  name: string;
  /** What stands below the name, if there is room. */
  more?: string;
  room: Room;
  colors: Ground;
}) {
  const make = (scale: number, hasIcon: boolean, hasMore: boolean) => {
    const inside = width - (hasIcon ? ICON * scale + GAP : 0);
    const below = hasMore && more ? more : null;
    const high =
      heightOf(name, "h3", scale, inside) +
      (below ? heightOf(below, "bodySmall", scale, inside) : 0);
    if (high > height) return null;
    const wide = Math.min(
      inside,
      Math.ceil(
        Math.max(widthOf(name, "h3", scale), below ? widthOf(below, "bodySmall", scale) : 0),
      ),
    );
    return (
      <Box
        {...{ width: "match_parent", height: "match_parent", flexDirection: "row" }}
        {...{ alignItems: "center", justifyContent: "center" }}
      >
        {hasIcon ? (
          <Box paddingRight={GAP}>
            <Lines d={icon} size={ICON * scale} color={colors.words} />
          </Box>
        ) : null}
        <Box width={wide}>
          <Words letters="h3" scale={scale} color={colors.words}>
            {name}
          </Words>
          {below ? (
            <Words letters="bodySmall" scale={scale} color={colors.notes}>
              {below}
            </Words>
          ) : null}
        </Box>
      </Box>
    );
  };
  return (
    (more ? largest(fontScale, fontScale, (scale) => make(scale, true, true)) : null) ??
    largest(fontScale, LEAST, (scale) => make(scale, true, false)) ??
    largest(fontScale, 0.4, (scale) => make(scale, false, false)) ?? <Box />
  );
}
