import type { Page } from "@playwright/test";

/** Every text on the page with too little contrast for WCAG AA (4.5 to 1). */
export const hardToRead = (page: Page) =>
  page.evaluate(() => {
    type Color = [number, number, number, number];
    const parse = (css: string): Color => {
      const [r = 0, g = 0, b = 0, a = 1] = (css.match(/[\d.]+/g) ?? []).map(Number);
      return [r, g, b, a];
    };
    const over = (top: Color, below: Color): Color => {
      const mix = (i: 0 | 1 | 2) => top[i] * top[3] + below[i] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const luminance = (color: Color) => {
      const part = (i: 0 | 1 | 2) => {
        const v = color[i] / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * part(0) + 0.7152 * part(1) + 0.0722 * part(2);
    };
    // What the browser paints behind everything: black for a dark page.
    const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
    const canvas: Color =
      dark && matchMedia("(prefers-color-scheme: dark)").matches
        ? [18, 18, 18, 1]
        : [255, 255, 255, 1];
    const behind = (el: Element): Color => {
      const chain: Color[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        chain.unshift(parse(getComputedStyle(e).backgroundColor));
      }
      return chain.reduce((below, top) => over(top, below), canvas);
    };
    const shown = new Set<Element>();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const el = texts.currentNode.parentElement;
      if (texts.currentNode.textContent?.trim() && el) shown.add(el);
    }
    for (const el of document.querySelectorAll("input, select, textarea")) shown.add(el);
    return [...shown]
      .filter((el) => el.getClientRects().length > 0 && !el.matches(":disabled, :disabled *"))
      .map((el) => {
        const back = behind(el);
        const example = el.matches(":placeholder-shown");
        const { color, opacity } = getComputedStyle(el, example ? "::placeholder" : null);
        const [r, g, blue, alpha] = parse(color);
        const front: Color = [r, g, blue, example ? alpha * Number(opacity) : alpha];
        const [a, b] = [over(front, back), back].map(luminance);
        const [high, low] = [Math.max(a ?? 0, b ?? 0), Math.min(a ?? 0, b ?? 0)];
        const text = (el.textContent || el.getAttribute("placeholder") || el.tagName)
          .trim()
          .slice(0, 40);
        return { text, contrast: (high + 0.05) / (low + 0.05) };
      })
      .filter(({ contrast }) => contrast < 4.5)
      .map(({ text, contrast }) => `${contrast.toFixed(2)}: ${text}`);
  });
