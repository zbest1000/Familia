/** What someone who opens a PDF can read or copy, with single spaces. */
export const textOfPdf = async (pdf: Buffer): Promise<string> => (await pagesOfPdf(pdf)).join(" ");

/** The same, for each page. */
export const pagesOfPdf = async (pdf: Buffer): Promise<string[]> =>
  (await linesOfPdf(pdf)).map((page) => page.replace(/\s+/g, " ").trim());

/** Each page with its lines as they stand below each other. */
export async function linesOfPdf(pdf: Buffer): Promise<string[]> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({
    data: new Uint8Array(pdf),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
  }).promise;
  try {
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      const parts = items.map((item) =>
        "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "",
      );
      pages.push(parts.join(""));
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

type Node = { role?: string; type?: string; id?: string; children?: Node[] };

/** What a PDF says about itself, and what a screen reader goes through, in its order. */
export async function factsOfPdf(pdf: Buffer) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({
    data: new Uint8Array(pdf),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
  }).promise;
  try {
    const { info, metadata } = await doc.getMetadata();
    const tree: [role: string, text: string][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent({ includeMarkedContent: true });
      // The words of each piece of marked content, by its ID.
      const words = new Map<string, string>();
      const open: (string | null)[] = [];
      for (const item of items) {
        if ("str" in item) {
          const id = open.filter(Boolean).pop();
          if (id) words.set(id, `${words.get(id) ?? ""}${item.str}${item.hasEOL ? " " : ""}`);
        } else if (item.type === "endMarkedContent") open.pop();
        else open.push("id" in item ? (item.id as string) : null);
      }
      const visit = ({ role = "", children = [] }: Node) => {
        const own = children.flatMap(({ type, id }) =>
          type === "content" && id ? [words.get(id) ?? ""] : [],
        );
        if (own.length > 0) tree.push([role, own.join(" ").replace(/\s+/g, " ").trim()]);
        for (const child of children) if (child.role) visit(child);
      };
      const root = (await page.getStructTree()) as Node | null;
      if (root) visit(root);
    }
    const preferences = (await doc.getViewerPreferences()) as { DisplayDocTitle?: boolean } | null;
    return {
      info: info as Record<string, unknown>,
      xmp: metadata?.getRaw() as string | undefined,
      lang: (info as { Language?: string }).Language,
      tagged: (await doc.getMarkInfo())?.Marked ?? false,
      showsTitle: preferences?.DisplayDocTitle ?? false,
      outline: ((await doc.getOutline()) ?? []).map(({ title }) => title),
      tree,
    };
  } finally {
    await doc.destroy();
  }
}
