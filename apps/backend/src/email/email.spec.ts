import { addressOf, classifyEmail, domainMatchesCompany, stageForEmail } from './email-classifier';
import { buildAuthUrl, pkceChallenge } from './google.client';
import { buildRawEmail, HeaderInjectionError, htmlToPlain, isValidAddress, parseGmailMessage } from './mime';
import { renderTemplate, unknownPlaceholders } from './templates';

describe('classifyEmail', () => {
  const c = (subject: string, body = '') => classifyEmail(subject, body).category;
  it('detects offers, rejections, interviews, acknowledgements and recruiter mail', () => {
    expect(c('Offer letter - Senior Angular Developer')).toBe('OFFER');
    expect(c('Update', 'We are pleased to extend an offer to you for the role.')).toBe('OFFER');
    expect(c('Your application', 'Unfortunately, we have decided to move forward with other candidates.')).toBe('REJECTION');
    expect(c('Application status', 'We regret to inform you that the position has been filled.')).toBe('REJECTION');
    expect(c('Interview', 'We would like to invite you for a technical interview. Please share your availability.')).toBe('INTERVIEW_INVITE');
    expect(c('Next steps', 'Book a slot: https://calendly.com/orbit/30min')).toBe('INTERVIEW_INVITE');
    expect(c('Thank you for applying to Orbit Labs')).toBe('APPLICATION');
    expect(c('Angular role', 'I came across your profile and think it fits a role we have. What is your notice period?')).toBe('RECRUITER_REPLY');
    expect(c('Weekend sale!', 'Get 50% off shoes')).toBe('OTHER');
  });
  it('an offer that mentions an interview is still an offer; explains the match', () => {
    const r = classifyEmail('Offer', 'After your final interview we are delighted to extend an offer.');
    expect(r.category).toBe('OFFER');
    expect(r.note).toMatch(/Detected offer: "delighted to extend an offer"/);
  });
});

describe('stageForEmail (forward only)', () => {
  it('moves applied applications forward', () => {
    expect(stageForEmail('APPLIED', 'RECRUITER_REPLY')).toBe('RESPONSE_RECEIVED');
    expect(stageForEmail('APPLIED', 'INTERVIEW_INVITE')).toBe('RESPONSE_RECEIVED');
    expect(stageForEmail('INTERVIEW_COMPLETED', 'OFFER')).toBe('OFFER_RECEIVED');
    expect(stageForEmail('ASSESSMENT', 'REJECTION')).toBe('REJECTED');
  });
  it('never moves backwards, never touches unsent or closed applications', () => {
    expect(stageForEmail('INTERVIEW_SCHEDULED', 'RECRUITER_REPLY')).toBeNull();
    expect(stageForEmail('READY_TO_APPLY', 'RECRUITER_REPLY')).toBeNull();
    expect(stageForEmail('AWAITING_APPROVAL', 'REJECTION')).toBeNull();
    expect(stageForEmail('WITHDRAWN', 'OFFER')).toBeNull();
    expect(stageForEmail('OFFER_RECEIVED', 'REJECTION')).toBeNull();
    expect(stageForEmail('APPLIED', 'APPLICATION')).toBeNull();
  });
});

describe('address helpers', () => {
  it('parses addresses and matches company domains, ignoring free mail', () => {
    expect(addressOf('"Priya S" <Priya@Orbit-Labs.com>')).toBe('priya@orbit-labs.com');
    expect(domainMatchesCompany('hr@orbitlabs.com', 'Orbit Labs')).toBe(true);
    expect(domainMatchesCompany('talent@careers.infosys.com', 'Infosys Limited')).toBe(true);
    expect(domainMatchesCompany('someone@gmail.com', 'Gmail Labs')).toBe(false);
    expect(domainMatchesCompany('hr@acme.com', 'Orbit Labs')).toBe(false);
  });
});

describe('MIME', () => {
  it('builds a valid raw message with an encoded UTF-8 subject', () => {
    const raw = buildRawEmail({ from: 'me@example.com', to: ['hr@orbit.example'], subject: 'Follow-up – Angular role', body: 'Hello\nThanks' });
    const text = Buffer.from(raw, 'base64url').toString('utf8');
    expect(text).toContain('To: hr@orbit.example');
    expect(text).toMatch(/Subject: =\?UTF-8\?B\?/);
    const bodyB64 = text.split('\r\n\r\n')[1]!.replace(/\r\n/g, '');
    expect(Buffer.from(bodyB64, 'base64').toString('utf8')).toBe('Hello\r\nThanks');
  });
  it('blocks header injection and invalid addresses', () => {
    expect(() => buildRawEmail({ from: 'me@example.com', to: ['hr@orbit.example'], subject: 'Hi\r\nBcc: victim@x.com', body: 'x' })).toThrow(HeaderInjectionError);
    expect(() => buildRawEmail({ from: 'me@example.com', to: ['hr@orbit.example\nBcc: a@b.com'], subject: 'Hi', body: 'x' })).toThrow(HeaderInjectionError);
    expect(isValidAddress('a@b.co')).toBe(true);
    expect(isValidAddress('not an email')).toBe(false);
  });
  it('parses Gmail API messages (plain preferred, html fallback)', () => {
    const b64 = (s: string) => Buffer.from(s).toString('base64url');
    const p = parseGmailMessage({
      id: 'm1',
      threadId: 't1',
      internalDate: '1764000000000',
      payload: { headers: [{ name: 'From', value: 'Priya <priya@orbit.example>' }, { name: 'To', value: 'me@example.com' }, { name: 'Subject', value: 'Interview' }], parts: [{ mimeType: 'text/html', body: { data: b64('<p>Hi&nbsp;there</p>') } }] },
    });
    expect(p).toMatchObject({ id: 'm1', threadId: 't1', subject: 'Interview', to: ['me@example.com'], text: 'Hi there' });
    expect(htmlToPlain('<style>x{}</style><b>A</b><br>B')).toBe('A \nB');
  });
});

describe('templates', () => {
  it('fills placeholders and never invents missing values', () => {
    const r = renderTemplate('Hi {{recruiterName}},\nApplied on {{appliedDate}} for {{jobTitle}}.\n{{candidatePhone}}\nThanks', { jobTitle: 'Angular Dev' });
    expect(r.text).toBe('Hi Hiring Team,\nApplied on for Angular Dev.\nThanks');
    expect(r.missing).toEqual(['appliedDate']);
  });
  it('rejects unknown placeholders', () => {
    expect(unknownPlaceholders('{{jobTitle}} {{salary}}')).toEqual(['salary']);
  });
});

describe('Google OAuth URL', () => {
  it('uses PKCE S256, offline access and least-privilege Gmail scopes', () => {
    const url = new URL(buildAuthUrl({ clientId: 'abc.apps.googleusercontent.com', clientSecret: 's' }, 'http://localhost:4200/api/email/oauth/callback', 'STATE', 'VERIFIER'));
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('code_challenge')).toBe(pkceChallenge('VERIFIER'));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send');
  });
});

describe('displayFirstName', () => {
  it('uses a real sender name, never a generic mailbox', () => {
    const { displayFirstName } = jest.requireActual<typeof import('./email.service')>('./email.service');
    expect(displayFirstName('"Priya Sharma" <p@orbit.example>')).toBe('Priya');
    expect(displayFirstName('priya <p@orbit.example>')).toBe('Priya');
    expect(displayFirstName('HR Team <hr@orbit.example>')).toBeNull();
    expect(displayFirstName('no-reply <n@x.example>')).toBeNull();
    expect(displayFirstName('p@orbit.example')).toBeNull();
  });
});
