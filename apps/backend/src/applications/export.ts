import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';

/**
 * Converts the plain-text resume / cover letter renderings into a simple, ATS-friendly DOCX:
 * single column, no tables or images. ALL-CAPS lines become headings, "- " lines bullets.
 */
export async function textToDocx(text: string, title: string): Promise<Buffer> {
  const lines = text.replace(/\r/g, '').split('\n');
  const children: Paragraph[] = [];
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (!line.trim()) {
      children.push(new Paragraph({ text: '' }));
    } else if (i === 0 && title === 'resume') {
      children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: line, bold: true })] }));
    } else if (/^[A-Z][A-Z &/]{2,40}$/.test(line.trim())) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, text: line.trim() }));
    } else if (/^\s*[-•]\s+/.test(line)) {
      children.push(new Paragraph({ text: line.replace(/^\s*[-•]\s+/, ''), bullet: { level: 0 } }));
    } else {
      children.push(new Paragraph({ text: line }));
    }
  });
  const doc = new Document({ creator: 'CareerPilot AI', title, sections: [{ children }] });
  return Packer.toBuffer(doc);
}

/** RFC 4180 CSV with spreadsheet formula-injection protection. */
export function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function safeFileName(s: string): string {
  return s.replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(0, 80) || 'document';
}
