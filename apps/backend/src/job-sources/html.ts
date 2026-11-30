/** Minimal HTML → text conversion for job descriptions (no DOM, no script execution). */
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', hellip: '…', rupee: '₹' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

export function htmlToText(html: string): string {
  // Some APIs (Greenhouse) return entity-escaped HTML; decode once if needed.
  const src = /&lt;\w/.test(html) && !/<\w/.test(html) ? decodeEntities(html) : html;
  return decodeEntities(
    src
      .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, '')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<\/li>/gi, '') // <li> already starts a new line
      .replace(/<(br|\/p|\/div|\/h[1-6]|\/tr|\/ul|\/ol)[^>]*>/gi, '\n')
      .replace(/<(h[1-6])[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}- /g, '\n- ') // no blank line before a bullet
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
