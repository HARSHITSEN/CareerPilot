/**
 * Minimal RFC 5322 / MIME helpers for the Gmail API (no external dependency).
 * Header values are validated so a subject or address can never inject extra headers.
 */
export class HeaderInjectionError extends Error {}

const ADDRESS = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[a-z]{2,}$/i;

export function isValidAddress(a: string): boolean {
  return a.length <= 254 && ADDRESS.test(a);
}

function header(value: string): string {
  if (/[\r\n\0]/.test(value)) throw new HeaderInjectionError('Header values cannot contain line breaks');
  return value;
}

/** RFC 2047 encoded-word for non-ASCII subjects. */
function encodeWord(value: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

export interface OutgoingEmail {
  from: string;
  to: string[];
  subject: string;
  body: string;
  inReplyTo?: string | null;
}

/** Builds the base64url "raw" message Gmail's users.messages.send expects. */
export function buildRawEmail(e: OutgoingEmail): string {
  for (const a of [e.from, ...e.to]) if (!isValidAddress(a)) throw new HeaderInjectionError(`Invalid email address: ${a}`);
  const lines = [
    `From: ${header(e.from)}`,
    `To: ${e.to.map(header).join(', ')}`,
    `Subject: ${encodeWord(header(e.subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    ...(e.inReplyTo ? [`In-Reply-To: ${header(e.inReplyTo)}`, `References: ${header(e.inReplyTo)}`] : []),
    '',
    Buffer.from(e.body.replace(/\r?\n/g, '\r\n'), 'utf8')
      .toString('base64')
      .replace(/.{76}/g, '$&\r\n'),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

// ---------------- parsing Gmail API messages ----------------

export interface GmailPart {
  mimeType?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

export interface GmailMessage {
  id: string;
  threadId?: string;
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: GmailPart;
}

export interface ParsedEmail {
  id: string;
  threadId: string | null;
  messageIdHeader: string | null;
  from: string;
  to: string[];
  subject: string;
  date: Date;
  text: string;
  snippet: string;
}

const decode = (data?: string) => (data ? Buffer.from(data, 'base64url').toString('utf8') : '');

function findPart(p: GmailPart | undefined, mime: string): GmailPart | null {
  if (!p) return null;
  if (p.mimeType === mime && p.body?.data) return p;
  for (const c of p.parts ?? []) {
    const f = findPart(c, mime);
    if (f) return f;
  }
  return null;
}

export function htmlToPlain(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

export function parseGmailMessage(m: GmailMessage): ParsedEmail {
  const headers = new Map((m.payload?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value]));
  const plain = findPart(m.payload, 'text/plain');
  const html = plain ? null : findPart(m.payload, 'text/html');
  const text = plain ? decode(plain.body?.data) : html ? htmlToPlain(decode(html.body?.data)) : decode(m.payload?.body?.data);
  const dateHeader = headers.get('date');
  const date = m.internalDate ? new Date(Number(m.internalDate)) : dateHeader ? new Date(dateHeader) : new Date();
  return {
    id: m.id,
    threadId: m.threadId ?? null,
    messageIdHeader: headers.get('message-id') ?? null,
    from: headers.get('from') ?? '',
    to: (headers.get('to') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    subject: (headers.get('subject') ?? '(no subject)').slice(0, 500),
    date: isNaN(date.getTime()) ? new Date() : date,
    text: text.slice(0, 20_000),
    snippet: (m.snippet ?? text.slice(0, 200)).slice(0, 300),
  };
}
