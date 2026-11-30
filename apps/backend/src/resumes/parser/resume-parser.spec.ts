import { parseResume, totalMonths } from './resume-parser';
import { canonicalSkill, findKnownSkills } from './skill-dictionary';

const NOW = new Date('2026-11-15T00:00:00Z');

const SAMPLE = `
PRIYA SHARMA
Senior Angular Developer
priya.sharma@example.com | +91 98765 43210 | linkedin.com/in/priya-sharma-dev
Location: Bengaluru, India

PROFESSIONAL SUMMARY
Frontend engineer with 6+ years of experience building enterprise Angular applications.

TECHNICAL SKILLS
Frontend: Angular, TypeScript, RxJS, NgRx, HTML5, SCSS, PrimeNG
Testing: Jasmine, Karma, Cypress
Tools: Git, Jira, Docker

WORK EXPERIENCE
Senior Angular Developer | Acme Fintech Pvt Ltd
Jan 2022 - Present
• Led migration of a 40-module app from Angular 12 to Angular 17 with standalone components
• Introduced NgRx store and reduced API calls by 35%

Angular Developer at Brightsoft Solutions
Jun 2019 – Dec 2021
- Built reusable component library with Angular Material
- Wrote unit tests with Jasmine and Karma

Intern, CodeCraft Labs  (Jan 2019 - May 2019)
- Fixed UI bugs in an AngularJS dashboard

EDUCATION
B.Tech in Computer Science, Visvesvaraya Technological University
2015 - 2019 | CGPA: 8.4/10

PROJECTS
Expense Tracker PWA
- Offline-first expense tracker
- Tech: Angular, IndexedDB, Service Workers
Realtime Chat Dashboard
- WebSockets based chat analytics dashboard built with Angular and ECharts

CERTIFICATIONS
• Angular Certified Developer - Google Developer Groups, 2023
• AWS Certified Cloud Practitioner (2022)

ACHIEVEMENTS
• Employee of the Quarter, Q3 2023
`;

describe('parseResume', () => {
  const r = parseResume(SAMPLE, NOW);

  it('extracts contact details', () => {
    expect(r.contact.name).toBe('Priya Sharma');
    expect(r.contact.email).toBe('priya.sharma@example.com');
    expect(r.contact.phone?.replace(/\D/g, '')).toBe('919876543210');
    expect(r.contact.location).toBe('Bengaluru, India');
    expect(r.contact.links.some((l) => l.includes('linkedin.com/in/priya-sharma-dev'))).toBe(true);
    expect(r.headline).toBe('Senior Angular Developer');
  });

  it('finds the summary and all sections', () => {
    expect(r.summary).toContain('6+ years');
    expect(r.sectionsFound).toEqual(expect.arrayContaining(['summary', 'skills', 'experience', 'education', 'projects', 'certifications', 'achievements']));
  });

  it('extracts canonical skills from the skills section', () => {
    expect(r.skills).toEqual(expect.arrayContaining(['Angular', 'TypeScript', 'RxJS', 'NgRx', 'HTML', 'SCSS', 'PrimeNG', 'Jasmine', 'Karma', 'Cypress', 'Git', 'Jira', 'Docker']));
    // labels like "Frontend:" are not skills
    expect(r.skills).not.toContain('Frontend');
    expect(new Set(r.skills.map((s) => s.toLowerCase())).size).toBe(r.skills.length);
  });

  it('extracts dated roles with title, company and bullets', () => {
    expect(r.experiences).toHaveLength(3);
    const [a, b, c] = r.experiences;
    expect(a).toMatchObject({ title: 'Senior Angular Developer', company: 'Acme Fintech Pvt Ltd', startDate: '2022-01', endDate: null, isCurrent: true });
    expect(a!.responsibilities).toHaveLength(2);
    expect(b).toMatchObject({ title: 'Angular Developer', company: 'Brightsoft Solutions', startDate: '2019-06', endDate: '2021-12', isCurrent: false });
    expect(b!.responsibilities[0]).toContain('component library');
    expect(c).toMatchObject({ startDate: '2019-01', endDate: '2019-05' });
    expect(`${c!.title} ${c!.company}`).toContain('CodeCraft Labs');
  });

  it('computes total experience from dated roles', () => {
    // Jan 2019 .. Nov 2026 continuous = 95 months
    expect(r.totalExperienceMonths).toBe(95);
  });

  it('extracts education with degree, field, years and grade', () => {
    expect(r.educations).toHaveLength(1);
    expect(r.educations[0]).toEqual({
      institution: 'Visvesvaraya Technological University',
      degree: 'B.Tech',
      fieldOfStudy: 'Computer Science',
      startDate: '2015-01',
      endDate: '2019-01',
      grade: '8.4/10',
    });
  });

  it('handles degree and institution on separate lines and multiple entries', () => {
    const e = parseResume(
      ['Ravi Kumar', 'EDUCATION', 'Master of Computer Applications (MCA)', 'Anna University, Chennai', 'Jul 2016 - Jun 2018 | 78%', 'B.Sc in Mathematics - Loyola College (2013 - 2016)', 'Higher Secondary (12th), Kendriya Vidyalaya, 2013'].join('\n'),
      NOW,
    ).educations;
    expect(e).toHaveLength(3);
    expect(e[0]).toMatchObject({ institution: 'Anna University', degree: 'Master', fieldOfStudy: 'Computer Applications (MCA)', startDate: '2016-07', endDate: '2018-06', grade: '78%' });
    expect(e[1]).toMatchObject({ institution: 'Loyola College', degree: 'B.Sc', fieldOfStudy: 'Mathematics', startDate: '2013-01', endDate: '2016-01' });
    expect(e[2]).toMatchObject({ institution: 'Kendriya Vidyalaya', endDate: '2013-01' });
    expect(e[2]!.degree).toMatch(/Higher Secondary/);
  });

  it('extracts projects with technologies', () => {
    expect(r.projects.map((p) => p.name)).toEqual(['Expense Tracker PWA', 'Realtime Chat Dashboard']);
    expect(r.projects[0]!.technologies).toEqual(expect.arrayContaining(['Angular']));
    expect(r.projects[1]!.technologies).toEqual(expect.arrayContaining(['WebSockets', 'Angular', 'ECharts']));
  });

  it('extracts certifications and achievements', () => {
    expect(r.certifications).toHaveLength(2);
    expect(r.certifications[0]).toMatchObject({ name: 'Angular Certified Developer', issuer: 'Google Developer Groups', issuedAt: '2023-01' });
    expect(r.certifications[1]!.issuedAt).toBe('2022-01');
    expect(r.achievements[0]).toContain('Employee of the Quarter');
  });

  it('reports no warnings for a complete resume', () => {
    expect(r.warnings).toEqual([]);
  });
});

describe('parseResume - sparse input', () => {
  it('never invents data and explains what is missing', () => {
    const r = parseResume('Some text without any structure at all.\nJust a paragraph.', NOW);
    expect(r.contact).toMatchObject({ name: null, email: null, phone: null });
    expect(r.experiences).toEqual([]);
    expect(r.educations).toEqual([]);
    expect(r.totalExperienceMonths).toBeNull();
    expect(r.warnings.length).toBeGreaterThanOrEqual(4);
  });

  it('falls back to a stated "N years of experience" only when no roles are dated', () => {
    const r = parseResume('John Smith\nAngular developer with 4.5 years of experience.', NOW);
    expect(r.totalExperienceMonths).toBe(54);
  });

  it('does not treat date ranges as phone numbers', () => {
    const r = parseResume('Jane Doe\n2019 - 2023\njane@example.com', NOW);
    expect(r.contact.phone).toBeNull();
  });
});

describe('totalMonths', () => {
  it('merges overlapping roles', () => {
    const base = { company: 'x', title: 'y', location: null, description: null, responsibilities: [], isCurrent: false };
    expect(
      totalMonths(
        [
          { ...base, startDate: '2020-01', endDate: '2020-12' },
          { ...base, startDate: '2020-06', endDate: '2021-06' }, // overlaps
          { ...base, startDate: '2023-01', endDate: '2023-03' },
        ],
        NOW,
      ),
    ).toBe(18 + 3);
  });
});

describe('skill dictionary', () => {
  it('matches skills with special characters and aliases without false positives', () => {
    const names = findKnownSkills('Worked with C#, .NET Core, Node.js, html5 and REST APIs. Went to the gym.').map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(['C#', '.NET', 'Node.js', 'HTML', 'REST APIs']));
    expect(names).not.toContain('Go'); // "gym", "Went to" must not match Go
    expect(names).not.toContain('Angular Signals');
  });

  it('canonicalises aliases', () => {
    expect(canonicalSkill('reactjs').name).toBe('React');
    expect(canonicalSkill('  html5 ').name).toBe('HTML');
    expect(canonicalSkill('Some Custom Tool').name).toBe('Some Custom Tool');
  });
});
