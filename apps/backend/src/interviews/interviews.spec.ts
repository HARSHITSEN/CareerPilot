import { buildIcs, escapeText, fold } from './ics';
import { parseInvite, zoneOffsetMinutes } from './invite-parser';
import { QUESTION_BANK, topicsForSkills, TOPICS } from './question-bank';
import { overallFeedback, scoreAnswer } from './scoring';

describe('question bank', () => {
  it('every question belongs to a known topic and has key points and an answer', () => {
    const keys = new Set(TOPICS.map((t) => t.key));
    const ids = new Set<string>();
    for (const q of QUESTION_BANK) {
      expect(keys.has(q.topic)).toBe(true);
      expect(q.keyPoints.length).toBeGreaterThanOrEqual(2);
      expect(q.answer.length).toBeGreaterThan(40);
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
    }
    for (const t of TOPICS) expect(QUESTION_BANK.some((q) => q.topic === t.key)).toBe(true);
  });
  it('maps job skills to topics and always includes HR', () => {
    expect(topicsForSkills(['Angular', 'RxJS', 'NgRx', 'Figma'])).toEqual(['angular', 'rxjs', 'ngrx', 'hr']);
  });
});

describe('scoreAnswer', () => {
  const q = QUESTION_BANK.find((x) => x.id === 'rx-1')!;
  it('rewards covering the key points, with explainable feedback', () => {
    const good = scoreAnswer(q, 'switchMap cancels the previous inner observable, which is ideal for typeahead search. mergeMap runs requests in parallel. concatMap queues them in order, for example sequential saves in my last project. exhaustMap ignores new clicks while a login request is running.');
    const weak = scoreAnswer(q, 'They are operators for mapping.');
    expect(good.score).toBeGreaterThan(75);
    expect(good.covered).toHaveLength(4);
    expect(weak.score).toBeLessThan(25);
    expect(weak.missed).toHaveLength(4);
    expect(weak.suggestions.join(' ')).toMatch(/Also mention/);
  });
  it('asks for STAR and a measurable result in behavioural answers; empty scores 0', () => {
    const hr = QUESTION_BANK.find((x) => x.id === 'hr-2')!;
    const f = scoreAnswer(hr, 'It was hard but we managed it as a team and it went fine in the end.');
    expect(f.suggestions.join(' ')).toMatch(/STAR/);
    expect(f.suggestions.join(' ')).toMatch(/measurable/);
    expect(scoreAnswer(hr, '').score).toBe(0);
  });
  it('summarises a session', () => {
    expect(overallFeedback([90, 70])).toMatchObject({ score: 80, level: 'Strong' });
    expect(overallFeedback([]).level).toBe('Not answered');
  });
});

describe('parseInvite', () => {
  const now = new Date('2026-12-01T06:00:00Z');
  it('reads date, time range, IST and a Google Meet link', () => {
    const p = parseInvite('Technical interview - Orbit Labs', 'Your technical round is scheduled on 8 December 2026 from 3:00 PM - 3:45 PM IST. Join: https://meet.google.com/abc-defg-hij', 'Asia/Kolkata', now);
    expect(p.start).toBe('2026-12-08T09:30:00.000Z');
    expect(p.end).toBe('2026-12-08T10:15:00.000Z');
    expect(p).toMatchObject({ timezone: 'Asia/Kolkata', meetingUrl: 'https://meet.google.com/abc-defg-hij', type: 'TECHNICAL' });
    expect(p.evidence.join(' ')).toContain('8 December 2026');
  });
  it('handles US-style dates with zones and durations', () => {
    const p = parseInvite('Interview', 'Can we meet on December 9, 2026 at 10:30 AM PST for 45 minutes? Zoom: https://us02web.zoom.us/j/123456789', 'Asia/Kolkata', now);
    expect(p.start).toBe('2026-12-09T18:30:00.000Z');
    expect(p.end).toBe('2026-12-09T19:15:00.000Z');
    expect(p.timezone).toBe('America/Los_Angeles');
    expect(p.meetingUrl).toContain('zoom.us/j/123456789');
  });
  it('uses day-first numeric dates and the default zone; tomorrow is relative', () => {
    expect(parseInvite('HR round', 'Slot: 10/12/2026 at 11 AM', 'Asia/Kolkata', now).start).toBe('2026-12-10T05:30:00.000Z');
    expect(parseInvite('Call', 'Are you free tomorrow at 4 pm for a screening call?', 'Asia/Kolkata', now)).toMatchObject({ start: '2026-12-02T10:30:00.000Z', type: 'PHONE_SCREEN' });
  });
  it('leaves unknown fields empty instead of guessing', () => {
    const p = parseInvite('Interview', 'We would like to schedule an interview. Please share your availability.', 'Asia/Kolkata', now);
    expect(p).toMatchObject({ start: null, end: null, meetingUrl: null });
  });
  it('computes zone offsets', () => {
    expect(zoneOffsetMinutes('Asia/Kolkata', now)).toBe(330);
    expect(zoneOffsetMinutes('America/New_York', new Date('2026-07-01T00:00:00Z'))).toBe(-240);
  });
});

describe('ics', () => {
  it('builds a valid event with reminders, escaping and folding', () => {
    const ics = buildIcs({ uid: 'i1', title: 'Interview: Angular, Orbit; Labs', start: new Date('2026-12-08T09:30:00Z'), end: null, description: 'Line 1\nLine 2', url: 'https://meet.google.com/abc' }, new Date('2026-12-01T00:00:00Z'));
    expect(ics).toContain('DTSTART:20261208T093000Z');
    expect(ics).toContain('DTEND:20261208T103000Z');
    expect(ics).toContain('SUMMARY:Interview: Angular\\, Orbit\\; Labs');
    expect(ics).toContain('DESCRIPTION:Line 1\\nLine 2');
    expect(ics).toContain('TRIGGER:-PT30M');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(escapeText('a\\b')).toBe('a\\\\b');
    for (const line of fold('X'.repeat(200)).split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });
});
