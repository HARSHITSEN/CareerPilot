/**
 * Extracts interview details from an invitation email deterministically. Every field comes with the
 * text it was read from; anything not found stays null for the user to fill in - nothing is guessed.
 */
export interface InviteProposal {
  start: string | null;
  end: string | null;
  timezone: string;
  meetingUrl: string | null;
  type: 'PHONE_SCREEN' | 'TECHNICAL' | 'CODING' | 'SYSTEM_DESIGN' | 'HR' | 'MANAGERIAL' | 'OTHER';
  evidence: string[];
}

/** Abbreviation → [UTC offset minutes, IANA zone] */
const ZONES: Record<string, [number, string]> = {
  IST: [330, 'Asia/Kolkata'],
  UTC: [0, 'UTC'],
  GMT: [0, 'UTC'],
  BST: [60, 'Europe/London'],
  CET: [60, 'Europe/Berlin'],
  CEST: [120, 'Europe/Berlin'],
  EST: [-300, 'America/New_York'],
  EDT: [-240, 'America/New_York'],
  CST: [-360, 'America/Chicago'],
  CDT: [-300, 'America/Chicago'],
  PST: [-480, 'America/Los_Angeles'],
  PDT: [-420, 'America/Los_Angeles'],
  SGT: [480, 'Asia/Singapore'],
  GST: [240, 'Asia/Dubai'],
  AEST: [600, 'Australia/Sydney'],
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const TIME = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?';

/** Offset (minutes) of an IANA zone at a given instant, using Intl (no dependency). */
export function zoneOffsetMinutes(timeZone: string, at: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return Math.round((asUtc - at.getTime()) / 60_000);
  } catch {
    return 0;
  }
}

function to24(h: number, ap: string | undefined): number {
  const a = ap?.replace(/\./g, '').toLowerCase();
  if (a === 'pm' && h < 12) return h + 12;
  if (a === 'am' && h === 12) return 0;
  return h;
}

function utcFrom(y: number, mo: number, d: number, h: number, mi: number, offset: number): Date {
  return new Date(Date.UTC(y, mo, d, h, mi) - offset * 60_000);
}

export function parseInvite(subject: string, body: string, defaultZone = 'Asia/Kolkata', now = new Date()): InviteProposal {
  const text = `${subject}\n${body}`.replace(/\s+/g, ' ');
  const evidence: string[] = [];
  let timezone = defaultZone;
  let explicitOffset: number | null = null;

  const z = text.match(/\b(IST|UTC|GMT|BST|CEST|CET|EST|EDT|CST|CDT|PST|PDT|SGT|GST|AEST)\b/);
  if (z) {
    [explicitOffset, timezone] = ZONES[z[1]!]!;
    evidence.push(`Time zone "${z[1]}"`);
  }

  let date: { y: number; mo: number; d: number } | null = null;
  let m: RegExpMatchArray | null;
  if ((m = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH},?\\s+(\\d{4})\\b`, 'i')))) {
    date = { d: +m[1]!, mo: MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()), y: +m[3]! };
  } else if ((m = text.match(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i')))) {
    date = { d: +m[2]!, mo: MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()), y: +m[3]! };
  } else if ((m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) {
    date = { y: +m[1]!, mo: +m[2]! - 1, d: +m[3]! };
  } else if ((m = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/))) {
    // Day-first (Indian / European convention) unless that is impossible.
    const a = +m[1]!;
    const b = +m[2]!;
    date = a > 12 || b <= 12 ? { d: a, mo: b - 1, y: +m[3]! } : { d: b, mo: a - 1, y: +m[3]! };
  } else if ((m = text.match(/\b(today|tomorrow)\b/i))) {
    const base = new Date(now.getTime() + (m[1]!.toLowerCase() === 'tomorrow' ? 86_400_000 : 0) + (explicitOffset ?? zoneOffsetMinutes(timezone, now)) * 60_000);
    date = { y: base.getUTCFullYear(), mo: base.getUTCMonth(), d: base.getUTCDate() };
  }
  if (date && m) evidence.push(`Date "${m[0]}"`);

  // A time range ("3:00 PM - 3:45 PM") or a single time ("at 11 AM").
  let start: Date | null = null;
  let end: Date | null = null;
  const range = text.match(new RegExp(`\\b${TIME}\\s*(?:-|–|to)\\s*${TIME}`, 'i'));
  const single = text.match(new RegExp(`\\b(?:at|@|from|time:?)\\s*${TIME}`, 'i')) ?? text.match(new RegExp(`\\b(\\d{1,2})[:.](\\d{2})\\s*(am|pm|a\\.m\\.|p\\.m\\.)?`, 'i'));
  if (date) {
    const offsetFor = (y: number, mo: number, d: number, h: number, mi: number) => explicitOffset ?? zoneOffsetMinutes(timezone, new Date(Date.UTC(y, mo, d, h, mi)));
    if (range && (range[3] || range[6] || range[2])) {
      const h1 = to24(+range[1]!, range[3] ?? range[6]);
      const h2 = to24(+range[4]!, range[6] ?? range[3]);
      start = utcFrom(date.y, date.mo, date.d, h1, +(range[2] ?? 0), offsetFor(date.y, date.mo, date.d, h1, 0));
      end = utcFrom(date.y, date.mo, date.d, h2, +(range[5] ?? 0), offsetFor(date.y, date.mo, date.d, h2, 0));
      if (end <= start) end = null;
      evidence.push(`Time "${range[0].trim()}"`);
    } else if (single && (single[3] || single[2])) {
      const h = to24(+single[1]!, single[3]);
      if (h < 24) {
        start = utcFrom(date.y, date.mo, date.d, h, +(single[2] ?? 0), offsetFor(date.y, date.mo, date.d, h, 0));
        evidence.push(`Time "${single[0].trim()}"`);
      }
    }
  }
  if (start && !end) {
    const dur = text.match(/\b(\d{1,3})\s*(minutes?|mins?|hours?|hrs?)\b/i);
    if (dur) {
      const minutes = +dur[1]! * (/^h/i.test(dur[2]!) ? 60 : 1);
      if (minutes > 0 && minutes <= 480) {
        end = new Date(start.getTime() + minutes * 60_000);
        evidence.push(`Duration "${dur[0]}"`);
      }
    }
  }

  const url = text.match(/https:\/\/(?:meet\.google\.com\/[a-z0-9-]+|[\w-]*\.?zoom\.us\/j\/[\w?=&.-]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s"'<>]+|[\w-]+\.webex\.com\/[^\s"'<>]+)/i);
  if (url) evidence.push('Meeting link found');

  const lower = text.toLowerCase();
  const type: InviteProposal['type'] = /system design/.test(lower)
    ? 'SYSTEM_DESIGN'
    : /coding|live code|hackerrank|codility|pair programming/.test(lower)
      ? 'CODING'
      : /technical|tech round/.test(lower)
        ? 'TECHNICAL'
        : /\bhr\b|human resources|culture fit/.test(lower)
          ? 'HR'
          : /manager(ial)? round|hiring manager/.test(lower)
            ? 'MANAGERIAL'
            : /phone screen|screening call|intro(ductory)? call/.test(lower)
              ? 'PHONE_SCREEN'
              : 'OTHER';

  return { start: start?.toISOString() ?? null, end: end?.toISOString() ?? null, timezone, meetingUrl: url?.[0] ?? null, type, evidence };
}
