/** What someone who opens a PDF can read or copy, with single spaces. */
export const textOfPdf = async (pdf: Buffer): Promise<string> => (await pagesOfPdf(pdf)).join(" ");

/** The same, for each page. */
export async function pagesOfPdf(pdf: Buffer): Promise<string[]> {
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
      const parts = items.map((item) => ("str" in item ? item.str + (item.hasEOL ? " " : "") : ""));
      pages.push(parts.join("").replace(/\s+/g, " ").trim());
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}
