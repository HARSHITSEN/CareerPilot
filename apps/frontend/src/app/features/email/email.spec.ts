import { CATEGORY_META, mailtoLink } from '../../core/api/email.api';

describe('email helpers', () => {
  it('builds an encoded mailto link', () => {
    expect(mailtoLink({ toAddresses: ['a@b.com', 'c@d.com'], subject: 'Hi & bye', bodyText: 'Line 1\nLine 2' })).toBe('mailto:a%40b.com,c%40d.com?subject=Hi%20%26%20bye&body=Line%201%0ALine%202');
  });

  it('labels every category', () => {
    for (const k of ['APPLICATION', 'RECRUITER_REPLY', 'INTERVIEW_INVITE', 'REJECTION', 'OFFER', 'FOLLOW_UP', 'OTHER'] as const) expect(CATEGORY_META[k].label).toBeTruthy();
  });
});
