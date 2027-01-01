// The sky of Home as a picture for a widget, which can be low and wide or high and narrow. There the
// parts of `Sky` can't all grow by the same number: see `sceneIn`.

import { HILL_LINES, HILLS, SKIES, SKY_HEIGHT, type TimeOfDay } from "../ui/Sky";

/** How wide the hills are drawn in HILL_LINES. */
const HILLS_WIDE = 400;
/** How much steeper than drawn the hills may be, and how much of them may be beside the picture. */
const STEEPEST = 1.2;
const LARGEST = 1.7;
/** The sun is never larger than this part of the sky, and never a mere point. */
const SUN_PART = 0.18;
const LEAST_SUN = 5;
const ABOVE_SUN = 3;

/** Where everything is, in dp. The iPhone has the same in Sky.swift. */
export function sceneIn(time: TimeOfDay, width: number, height: number) {
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { sun } = SKIES[time];
  const part = height / SKY_HEIGHT;
  const fit = width / HILLS_WIDE;
  // In a high sky the hills are larger, and cut at both sides, before there is more sky above them.
  const across = fit * Math.min(LARGEST, Math.max(1, part / fit / STEEPEST));
  const up = Math.min(part, across * STEEPEST);
  const size = Math.max(LEAST_SUN, Math.min(sun.size * across * STEEPEST, SUN_PART * height));
  // In the morning and in the evening it stands on the hills, otherwise in the open sky.
  const isLow = sun.y > SKY_HEIGHT - HILLS;
  const y = isLow ? height - (SKY_HEIGHT - sun.y) * up : sun.y * part;
  return {
    hills: { left: (width - HILLS_WIDE * across) / 2, top: height - HILLS * up, across, up },
    sun: {
      x: (Number.parseInt(sun.x, 10) / 100) * width,
      y: Math.max(y, size + ABOVE_SUN),
      size,
    },
  };
}

/**
 * The same picture as in `Sky`, without its stars: here they would be dust. It names its own width and
 * height. Without them, the library makes a square of it, and Android puts that in the middle.
 */
export function skyOf(time: TimeOfDay, width: number, height: number): string {
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { high, low, far, middle, near, sun } = SKIES[time];
  const scene = sceneIn(time, width, height);
  const { left, top, across, up } = scene.hills;
  const { x, y, size } = scene.sun;
  const stops = [
    [0, 0.75],
    [0.32, 0.5],
    [0.62, 0.16],
    [1, 0],
  ].map(
    ([at, opacity]) => `<stop offset="${at}" stop-color="${sun.glow}" stop-opacity="${opacity}"/>`,
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0" stop-color="${high}"/><stop offset="1" stop-color="${low}"/></linearGradient>`,
    `<radialGradient id="glow" cx="50%" cy="50%" r="50%">${stops.join("")}</radialGradient></defs>`,
    `<rect width="${width}" height="${height}" fill="url(#sky)"/>`,
    `<circle cx="${x}" cy="${y}" r="${size * 3.2}" fill="url(#glow)"/>`,
    `<circle cx="${x}" cy="${y}" r="${size}" fill="${sun.color}"/>`,
    `<g transform="translate(${left} ${top}) scale(${across} ${up})">`,
    `<path fill="${far}" d="${HILL_LINES.far}"/><path fill="${middle}" d="${HILL_LINES.middle}"/>`,
    `<path fill="${near}" d="${HILL_LINES.near}"/></g></svg>`,
  ].join("");
}
