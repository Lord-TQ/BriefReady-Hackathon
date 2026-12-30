import type { Segment } from "../origin";

export type PdfPages = { pageCount: number; textPages: Segment[] };

export function mergePdfPages(pdf: PdfPages, scanned: Segment[]) {
  const text = new Map(pdf.textPages.map((page) => [page.location, page.text]));
  const byPage = new Map<number, string[]>();
  for (const { location, text } of scanned) {
    if (
      location === null ||
      !Number.isInteger(location) ||
      location < 1 ||
      location > pdf.pageCount
    )
      throw new Error("Gemini returned a page outside the attached PDF.");
    if (!byPage.has(location)) byPage.set(location, []);
    byPage.get(location)!.push(text);
  }
  return Array.from({ length: pdf.pageCount }, (_, index): Segment => {
    const location = index + 1;
    return {
      location,
      text:
        text.get(location) ?? (byPage.get(location)?.join("\n") || "[unclear]"),
    };
  });
}

// Mammoth preserves the logical HTML outline. DOCX has no stable page numbers.
export function wordSegments(body: HTMLElement): Segment[] {
  const headings: string[] = [];
  const segments: Segment[] = [];
  const compact = (text: string) => text.replace(/\s+/g, " ").trim();
  const add = (text: string) => {
    if (!text.trim()) return;
    const section = headings.filter(Boolean).join(" › ");
    segments.push({ location: null, text, ...(section && { section }) });
  };
  function walk(element: Element) {
    const tag = element.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const depth = Number(tag[1]) - 1;
      const title = compact(element.textContent ?? "");
      if (title) {
        headings.length = depth;
        headings[depth] = title;
        add(title);
      }
      return;
    }
    if (tag === "tr") {
      const cells = Array.from(element.children)
        .filter((cell) => cell.matches("th,td"))
        .map((cell) => compact(cell.textContent ?? ""));
      if (cells.some(Boolean)) add(cells.join(" | "));
      return;
    }
    if (tag === "p" || tag === "li") {
      const direct = Array.from(element.childNodes)
        .filter(
          (child) =>
            !(child.nodeType === 1 && (child as Element).matches("ol,ul")),
        )
        .map((child) =>
          child.nodeName === "BR" ? "\n" : (child.textContent ?? ""),
        );
      add(direct.join("").split("\n").map(compact).join("\n").trim());
      for (const nested of element.querySelectorAll(":scope > ol,:scope > ul"))
        walk(nested);
      return;
    }
    for (const child of element.children) walk(child);
  }
  walk(body);
  return segments;
}
