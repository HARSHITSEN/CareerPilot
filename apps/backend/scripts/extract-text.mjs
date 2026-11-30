#!/usr/bin/env node
/**
 * Sandboxed document text extraction. Spawned by the API as a separate process with a
 * memory cap and timeout, so a malformed or malicious upload cannot hang or crash the API.
 *
 *   node --max-old-space-size=256 extract-text.mjs <file> <pdf|docx>
 *
 * Writes {"text": "...", "pages": n} to stdout, or {"error": "..."} with exit code 2.
 * The text is treated as untrusted data by every consumer.
 */
import { readFile } from 'node:fs/promises';

const MAX_CHARS = 200_000;
const [, , file, kind] = process.argv;

function fail(message) {
  process.stdout.write(JSON.stringify({ error: message }));
  process.exit(2);
}

try {
  const buf = await readFile(file);
  let text = '';
  let pages = null;
  if (kind === 'pdf') {
    const { getDocumentProxy, extractText } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buf), { isEvalSupported: false, disableFontFace: true });
    pages = pdf.numPages;
    // Rebuild lines from positioned text items so section headings survive extraction.
    const out = [];
    for (let p = 1; p <= Math.min(pages, 20); p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      let line = '';
      let lastY = null;
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = Math.round(item.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 2) {
          out.push(line.trimEnd());
          line = '';
        }
        line += item.str;
        if (item.hasEOL) {
          out.push(line.trimEnd());
          line = '';
          lastY = null;
          continue;
        }
        lastY = y;
      }
      if (line) out.push(line.trimEnd());
      out.push('');
    }
    text = out.join('\n');
    void extractText;
  } else if (kind === 'docx') {
    const mammoth = (await import('mammoth')).default;
    const result = await mammoth.extractRawText({ buffer: buf });
    text = result.value;
  } else {
    fail('Unsupported document type');
  }
  text = text.replace(/\u0000/g, '').slice(0, MAX_CHARS);
  if (!text.trim()) fail('No readable text found. Scanned (image-only) PDFs need OCR, which is not supported yet.');
  process.stdout.write(JSON.stringify({ text, pages }));
} catch (e) {
  fail(`Could not read the document: ${String(e?.message ?? e).slice(0, 200)}`);
}
