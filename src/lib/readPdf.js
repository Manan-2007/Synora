/* Reading the college's timetable PDF in the browser (pdf.js, loaded only
   when a PDF is picked; its worker is served from this site, so the CSP's
   'self' covers it). The parsing itself is in ascTimetable.js. */

import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { parseAscPage, itemsFromTextContent } from "./ascTimetable.js";

/* File → [{ name, classes }] for every page that is a class timetable;
   [] for any other PDF. */
export async function readAscPdf(file) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  const pages = [];
  try {
    const doc = await task.promise;
    for (let n = 1; n <= Math.min(doc.numPages, 200); n++) {
      const page = await doc.getPage(n);
      const parsed = parseAscPage(itemsFromTextContent(await page.getTextContent()));
      if (parsed && parsed.name && parsed.classes.length) pages.push(parsed);
    }
  } finally {
    task.destroy();   // pdf.js 6: the loading task frees the worker and the document
  }
  return pages;
}
