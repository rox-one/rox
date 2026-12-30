import { Telemetry } from '@rox-one/observability';

/** Enough for search, and fits in one request with a file of 10 MB. */
const MAX_PDF_TEXT_CHARS = 500_000;

/** A file that takes longer is saved with the pages read by then. */
const MAX_READING_MS = 20_000;

/** What pdf.js says of a file with a password and of a damaged one. */
const UNREADABLE = new Set(['PasswordException', 'InvalidPDFException']);

/**
 * The words of a PDF, a line for each page. Read here and not on the server: a
 * small hostile file can make a PDF parser use any amount of memory. Empty for
 * a scan and an unreadable file, which are found by name: it never rejects, so
 * the file is saved either way.
 */
export async function readPdfText(bytes: Uint8Array): Promise<string> {
  let text = '';
  let port: Worker | undefined;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const readPages = async () => {
    const [{ getDocument, PDFWorker }, { default: PdfJsWorker }] =
      await Promise.all([
        import('pdfjs-dist'),
        import('@block-pdf/PdfViewer/pdfjs-worker?worker'),
      ]);
    if (stopped) return;
    // Its own worker: the viewer's stops answering when an open PDF closes.
    port = new PdfJsWorker();
    const document = await getDocument({
      // pdf.js hands the bytes to its worker, so it gets its own copy.
      data: bytes.slice(),
      isEvalSupported: false,
      // The types of pdf.js know the port only as its default, null.
      worker: Reflect.construct(PDFWorker, [{ port }]),
    }).promise;
    for (
      let number = 1;
      number <= document.numPages && text.length < MAX_PDF_TEXT_CHARS;
      number += 1
    ) {
      const page = await document.getPage(number);
      const { items } = await page.getTextContent();
      let words = '';
      for (const item of items) {
        if ('str' in item) words += item.hasEOL ? `${item.str}\n` : item.str;
      }
      text += `${words.replace(/\s+/g, ' ').trim()}\n`;
      page.cleanup();
    }
  };

  try {
    await Promise.race([
      readPages(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, MAX_READING_MS);
      }),
    ]);
  } catch (error) {
    if (!(error instanceof Error && UNREADABLE.has(error.name))) {
      Telemetry.error(error, { surface: 'kb-pdf-text' });
    }
  } finally {
    stopped = true;
    clearTimeout(timer);
    port?.terminate();
  }
  return (
    text
      .slice(0, MAX_PDF_TEXT_CHARS)
      .replaceAll('\0', '')
      // Half of a character, which the server refuses.
      .replace(/\p{Surrogate}/gu, '')
      .trim()
  );
}
