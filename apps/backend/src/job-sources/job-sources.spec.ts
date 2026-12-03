import { buildAssistedLinks } from './assisted-search';
import { parseBoardInput } from './feeds';
import { htmlToText } from './html';
import { extractJobPosting } from './jsonld';
import { isPrivateIp, safeFetch } from './safe-fetch';
import { makeRelevance, titleMatches } from './relevance';

describe('SSRF protection', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1'])('%s is private', (ip) => {
    expect(isPrivateIp(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '104.16.0.1', '172.32.0.1', '2606:4700::1111'])('%s is public', (ip) => {
    expect(isPrivateIp(ip)).toBe(false);
  });
  it('refuses local, credentialed, non-http and odd-port URLs before connecting', async () => {
    await expect(safeFetch('http://localhost:3000/api')).rejects.toThrow();
    await expect(safeFetch('http://127.0.0.1/')).rejects.toThrow(/private or local/);
    await expect(safeFetch('http://169.254.169.254/latest/meta-data')).rejects.toThrow(/private or local/);
    await expect(safeFetch('http://user:pass@example.com/')).rejects.toThrow(/credentials/);
    await expect(safeFetch('file:///etc/passwd')).rejects.toThrow(/http and https/);
    await expect(safeFetch('http://example.com:5433/')).rejects.toThrow(/ports/);
    await expect(safeFetch('not a url')).rejects.toThrow(/valid link/);
  });
});

describe('extractJobPosting (schema.org JSON-LD)', () => {
  const page = (ld: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>x</body></html>`;

  it('maps a JobPosting including INR salary and location', () => {
    const j = extractJobPosting(
      page({
        '@context': 'https://schema.org',
        '@type': 'JobPosting',
        title: 'Angular Developer',
        description: '<p>Build <b>Angular</b> apps.</p><ul><li>RxJS</li><li>NgRx</li></ul>',
        datePosted: '2026-11-20',
        validThrough: '2026-12-31',
        employmentType: 'FULL_TIME',
        identifier: { '@type': 'PropertyValue', value: 'JOB-42' },
        hiringOrganization: { '@type': 'Organization', name: 'Acme &amp; Co' },
        jobLocation: { '@type': 'Place', address: { addressLocality: 'Pune', addressRegion: 'MH', addressCountry: 'IN' } },
        baseSalary: { '@type': 'MonetaryAmount', currency: 'INR', value: { '@type': 'QuantitativeValue', minValue: 1200000, maxValue: 1800000, unitText: 'YEAR' } },
      }),
      'https://jobs.example.com/42',
    )!;
    expect(j).toMatchObject({ title: 'Angular Developer', company: 'Acme & Co', location: 'Pune, MH, IN', employmentType: 'FULL_TIME', externalId: 'JOB-42', salaryMinLpa: 12, salaryMaxLpa: 18, url: 'https://jobs.example.com/42' });
    expect(j.description).toBe('Build Angular apps.\n- RxJS\n- NgRx');
    expect(j.postedAt?.toISOString().slice(0, 10)).toBe('2026-11-20');
  });

  it('finds postings inside @graph, handles remote and monthly salary', () => {
    const j = extractJobPosting(
      page({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'JobPosting', title: 'Frontend Engineer', description: 'Remote role', jobLocationType: 'TELECOMMUTE', baseSalary: { currency: 'INR', value: { value: 100000, unitText: 'MONTH' } } }] }),
      'https://x.test/1',
    )!;
    expect(j).toMatchObject({ workMode: 'REMOTE', location: 'Remote', salaryMinLpa: 12, salaryMaxLpa: 12 });
  });

  it('ignores non-INR salaries and pages without postings', () => {
    expect(extractJobPosting(page({ '@type': 'JobPosting', title: 'T', description: 'D', baseSalary: { currency: 'USD', value: { minValue: 100000 } } }), 'u')!.salaryMaxLpa).toBeNull();
    expect(extractJobPosting(page({ '@type': 'Organization', name: 'x' }), 'u')).toBeNull();
    expect(extractJobPosting('<html>no data</html>', 'u')).toBeNull();
    expect(extractJobPosting('<script type="application/ld+json">{broken</script>', 'u')).toBeNull();
  });
});

describe('htmlToText', () => {
  it('converts lists/paragraphs, decodes entities, drops scripts, handles escaped HTML', () => {
    expect(htmlToText('<h2>About</h2><p>We&rsquo;re hiring</p><script>alert(1)</script><ul><li>One</li><li>Two</li></ul>')).toBe('About\nWe’re hiring\n- One\n- Two');
    expect(htmlToText('&lt;p&gt;Escaped &amp;amp; fine&lt;/p&gt;')).toBe('Escaped & fine');
  });
});

describe('parseBoardInput', () => {
  it.each([
    ['https://boards.greenhouse.io/Acme', 'GREENHOUSE', 'acme'],
    ['https://job-boards.greenhouse.io/acme/jobs/123', 'GREENHOUSE', 'acme'],
    ['https://jobs.lever.co/netflix/abc-123', 'LEVER', 'netflix'],
    ['https://jobs.ashbyhq.com/Linear', 'ASHBY', 'Linear'],
  ])('%s', (input, provider, token) => {
    expect(parseBoardInput(input)).toEqual({ provider, token });
  });
  it('returns null for unknown sites', () => {
    expect(parseBoardInput('https://www.linkedin.com/jobs/view/1')).toBeNull();
    expect(parseBoardInput('acme')).toBeNull();
  });
});

describe('buildAssistedLinks', () => {
  const links = buildAssistedLinks('Angular Developer AND (Hiring OR Requirements)', { cities: ['Pune'], workModes: ['REMOTE', 'HYBRID'], postedWithinDays: 7, minExperienceMonths: 60 });

  it('builds a LinkedIn posts search with the exact hiring-post query', () => {
    const posts = new URL(links.find((l) => l.platform === 'linkedin_posts')!.url);
    expect(posts.hostname).toBe('www.linkedin.com');
    expect(posts.searchParams.get('keywords')).toBe('Angular Developer AND (Hiring OR Requirements)');
    expect(posts.searchParams.get('datePosted')).toBe('"past-week"');
  });
  it('builds LinkedIn jobs and Naukri searches with filters', () => {
    const jobs = new URL(links.find((l) => l.platform === 'linkedin_jobs')!.url);
    expect(jobs.searchParams.get('keywords')).toBe('Angular Developer');
    expect(jobs.searchParams.get('location')).toBe('Pune');
    expect(jobs.searchParams.get('f_WT')).toBe('2,3');
    expect(jobs.searchParams.get('f_TPR')).toBe('r604800');
    const naukri = links.find((l) => l.platform === 'naukri')!.url;
    expect(naukri).toMatch(/^https:\/\/www\.naukri\.com\/angular-developer-jobs-in-pune\?/);
    expect(naukri).toContain('experience=5');
  });
  it('can limit links to one platform', () => {
    expect(buildAssistedLinks('Angular', {}, 'naukri').map((l) => l.platform)).toEqual(['naukri']);
  });
});

describe('titleMatches (discovery relevance)', () => {
  const role = ['angular', 'frontend', 'ui'];
  it('matches whole target words, including split "Front End" / "Front-End"', () => {
    for (const t of ['Senior Angular Developer', 'Frontend Engineer', 'Front-End Developer', 'Front End Developer (React)', 'UI Developer', 'Sr. UI/UX Engineer']) {
      expect(titleMatches(t, role, [])).toBe(true);
    }
  });
  it('does not match target words hidden inside other words', () => {
    for (const t of ['Build & Release Engineer', 'Quality Analyst', 'Guidewire Consultant', 'Equity Research Associate', 'Backend Engineer']) {
      expect(titleMatches(t, role, [])).toBe(false);
    }
  });
  it('matches keyword phrases on word boundaries only', () => {
    expect(titleMatches('Java Developer - Immediate Joiner', [], ['immediate joiner'])).toBe(true);
    expect(titleMatches('JavaScript Developer', [], ['java'])).toBe(false);
    expect(titleMatches('Node.js Developer', [], ['node.js'])).toBe(true);
  });
});

describe('makeRelevance (discovery filter)', () => {
  const rel = makeRelevance({
    roleWords: new Set(['angular', 'frontend', 'ui']),
    keywords: [],
    skills: ['Angular', 'TypeScript', 'RxJS', 'HTML', 'CSS', 'Git', 'SQL', 'REST APIs', 'JavaScript', 'PHP'],
  });
  const generic = 'We use Git, SQL, REST APIs, JavaScript and HTML across services.';
  it('keeps target titles, but not QA / design / manager versions of them', () => {
    expect(rel({ title: 'Angular Developer', description: '' })).toBe(true);
    expect(rel({ title: 'Frontend Engineer, Data Visualization', description: '' })).toBe(true);
    expect(rel({ title: 'Frontend QA Engineer', description: '' })).toBe(false);
    expect(rel({ title: 'UI/UX Designer', description: '' })).toBe(false);
  });
  it('drops other disciplines even when the description lists many shared skills', () => {
    for (const title of ['Quality Analyst', 'Python SDE-III', 'Senior Data Engineer', 'Tech Lead Full-Stack Rails Engineer', 'Agent Developer Test III']) {
      expect(rel({ title, description: `${generic} Angular frontend.` })).toBe(false);
    }
  });
  it('keeps generic titles only when the description names a target role word and 3+ skills', () => {
    expect(rel({ title: 'Full-Stack Developer', description: `${generic} The UI is built in Angular with RxJS.` })).toBe(true);
    expect(rel({ title: 'Full-Stack Developer', description: generic })).toBe(false); // shared skills, but no Angular/frontend
    expect(rel({ title: 'Software Engineer', description: 'Angular.' })).toBe(false); // role word but too few skills
  });
  it('keeps a discipline the user actually has (PHP developer keeps PHP roles)', () => {
    expect(rel({ title: 'PHP Developer', description: `${generic} Angular frontend.` })).toBe(true);
  });
});
