/** What someone who opens a PDF can read or copy, page by page, with single spaces. */
export async function textOfPdf(pdf: Buffer): Promise<string> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({
    data: new Uint8Array(pdf),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
  }).promise;
  try {
    const parts: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      parts.push(
        ...items.map((item) => ("str" in item ? item.str + (item.hasEOL ? " " : "") : "")),
      );
    }
    return parts.join("").replace(/\s+/g, " ");
  } finally {
    await doc.destroy();
  }
}
