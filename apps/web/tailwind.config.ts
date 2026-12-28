import type { Config } from "tailwindcss";

import { color, fontSize, ink, radius, space, tab } from "@familia/tokens";

const config: Config = {
  // The site is light only for now. Nothing has this class, so `dark:` never applies.
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx,mdx}", "../../packages/ui-web/src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        surface0: color.light.surface0,
        surface1: color.light.surface1,
        surface2: color.light.surface2,
        textPrimary: color.light.textPrimary,
        textSecondary: color.light.textSecondary,
        textTertiary: color.light.textTertiary,
        statusInfo: color.light.statusInfo,
        statusSuccess: color.light.statusSuccess,
        statusWarning: color.light.statusWarning,
        statusCritical: color.light.statusCritical,
        ink,
        tab,
      },
      spacing: Object.fromEntries(Object.entries(space).map(([k, v]) => [k, `${v}px`])),
      borderRadius: Object.fromEntries(Object.entries(radius).map(([k, v]) => [k, `${v}px`])),
      fontFamily: {
        // Easy to read for people with low vision: its letters are hard to mix up.
        sans: ["Atkinson Hyperlegible Next Variable", "system-ui", "sans-serif"],
        title: ["Familjen Grotesk Variable", "system-ui", "sans-serif"],
      },
      fontSize: Object.fromEntries(Object.entries(fontSize).map(([k, v]) => [k, `${v}px`])),
    },
  },
  plugins: [],
};

export default config;
