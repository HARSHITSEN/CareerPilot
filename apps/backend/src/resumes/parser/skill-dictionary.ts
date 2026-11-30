/**
 * Canonical skill names with aliases. Used to recognise skills that literally appear in
 * resume or job text - never to add skills the candidate did not list.
 */
export interface SkillDef {
  name: string;
  category: 'frontend' | 'backend' | 'language' | 'database' | 'testing' | 'devops' | 'cloud' | 'tooling' | 'practice' | 'design' | 'mobile' | 'data';
  aliases?: string[];
}

export const SKILLS: SkillDef[] = [
  // Frontend
  { name: 'Angular', category: 'frontend', aliases: ['angular 2+', 'angular2', 'angular 1[0-9]', 'angular v1[0-9]'] },
  { name: 'AngularJS', category: 'frontend', aliases: ['angular.js', 'angular js'] },
  { name: 'React', category: 'frontend', aliases: ['react.js', 'reactjs'] },
  { name: 'Next.js', category: 'frontend', aliases: ['nextjs'] },
  { name: 'Vue.js', category: 'frontend', aliases: ['vue', 'vuejs'] },
  { name: 'RxJS', category: 'frontend' },
  { name: 'NgRx', category: 'frontend', aliases: ['ngrx store'] },
  { name: 'Angular Signals', category: 'frontend', aliases: ['signals'] },
  { name: 'Angular Material', category: 'frontend' },
  { name: 'PrimeNG', category: 'frontend' },
  { name: 'HTML', category: 'frontend', aliases: ['html5'] },
  { name: 'CSS', category: 'frontend', aliases: ['css3'] },
  { name: 'SCSS', category: 'frontend', aliases: ['sass'] },
  { name: 'Tailwind CSS', category: 'frontend', aliases: ['tailwind', 'tailwindcss'] },
  { name: 'Bootstrap', category: 'frontend' },
  { name: 'jQuery', category: 'frontend' },
  { name: 'Redux', category: 'frontend' },
  { name: 'Webpack', category: 'tooling' },
  { name: 'Vite', category: 'tooling' },
  { name: 'Micro Frontends', category: 'frontend', aliases: ['micro-frontends', 'microfrontends', 'module federation'] },
  { name: 'PWA', category: 'frontend', aliases: ['progressive web apps?'] },
  { name: 'Server-Side Rendering', category: 'frontend', aliases: ['ssr', 'angular universal'] },
  { name: 'Web Components', category: 'frontend' },
  { name: 'Responsive Design', category: 'design', aliases: ['responsive web design'] },
  { name: 'Accessibility', category: 'frontend', aliases: ['a11y', 'wcag'] },
  { name: 'Chart.js', category: 'frontend', aliases: ['chartjs'] },
  { name: 'ECharts', category: 'frontend', aliases: ['apache echarts'] },
  { name: 'D3.js', category: 'frontend', aliases: ['d3'] },
  // Languages
  { name: 'JavaScript', category: 'language', aliases: ['es6', 'es2015', 'ecmascript'] },
  { name: 'TypeScript', category: 'language' },
  { name: 'Java', category: 'language' },
  { name: 'Python', category: 'language' },
  { name: 'C#', category: 'language', aliases: ['c sharp'] },
  { name: 'C++', category: 'language' },
  { name: 'Go', category: 'language', aliases: ['golang'] },
  { name: 'Kotlin', category: 'language' },
  { name: 'PHP', category: 'language' },
  { name: 'SQL', category: 'database' },
  // Backend
  { name: 'Node.js', category: 'backend', aliases: ['nodejs', 'node js'] },
  { name: 'NestJS', category: 'backend', aliases: ['nest.js'] },
  { name: 'Express.js', category: 'backend', aliases: ['express', 'expressjs'] },
  { name: '.NET', category: 'backend', aliases: ['dotnet', 'asp.net', '.net core', 'asp.net core'] },
  { name: 'Spring Boot', category: 'backend', aliases: ['spring'] },
  { name: 'REST APIs', category: 'backend', aliases: ['rest', 'restful', 'rest api', 'restful apis?', 'web apis?'] },
  { name: 'GraphQL', category: 'backend' },
  { name: 'WebSockets', category: 'backend', aliases: ['websocket', 'socket.io'] },
  { name: 'Microservices', category: 'backend' },
  // Databases
  { name: 'PostgreSQL', category: 'database', aliases: ['postgres'] },
  { name: 'MySQL', category: 'database' },
  { name: 'MongoDB', category: 'database', aliases: ['mongo'] },
  { name: 'Redis', category: 'database' },
  { name: 'Firebase', category: 'database', aliases: ['firestore'] },
  { name: 'SQL Server', category: 'database', aliases: ['mssql', 'ms sql'] },
  // Testing
  { name: 'Jasmine', category: 'testing' },
  { name: 'Karma', category: 'testing' },
  { name: 'Jest', category: 'testing' },
  { name: 'Vitest', category: 'testing' },
  { name: 'Cypress', category: 'testing' },
  { name: 'Playwright', category: 'testing' },
  { name: 'Protractor', category: 'testing' },
  { name: 'Unit Testing', category: 'testing', aliases: ['unit tests?'] },
  { name: 'TDD', category: 'practice', aliases: ['test driven development'] },
  // DevOps / cloud / tooling
  { name: 'Git', category: 'tooling', aliases: ['github', 'gitlab', 'bitbucket'] },
  { name: 'Docker', category: 'devops' },
  { name: 'Kubernetes', category: 'devops', aliases: ['k8s'] },
  { name: 'CI/CD', category: 'devops', aliases: ['ci cd', 'continuous integration'] },
  { name: 'Jenkins', category: 'devops' },
  { name: 'GitHub Actions', category: 'devops' },
  { name: 'Azure DevOps', category: 'devops' },
  { name: 'AWS', category: 'cloud', aliases: ['amazon web services'] },
  { name: 'Azure', category: 'cloud', aliases: ['microsoft azure'] },
  { name: 'Google Cloud', category: 'cloud', aliases: ['gcp'] },
  { name: 'Nx', category: 'tooling', aliases: ['nx monorepo', 'nrwl'] },
  { name: 'npm', category: 'tooling' },
  { name: 'Jira', category: 'tooling' },
  { name: 'Figma', category: 'design' },
  { name: 'Storybook', category: 'tooling' },
  { name: 'ESLint', category: 'tooling', aliases: ['tslint'] },
  // Practices
  { name: 'Agile', category: 'practice' },
  { name: 'Scrum', category: 'practice' },
  { name: 'Performance Optimization', category: 'practice', aliases: ['performance tuning', 'web performance'] },
  { name: 'Lazy Loading', category: 'frontend' },
  { name: 'Change Detection', category: 'frontend', aliases: ['onpush'] },
  { name: 'State Management', category: 'frontend' },
  { name: 'Data Structures', category: 'practice', aliases: ['data structures and algorithms', 'dsa'] },
  // Mobile
  { name: 'Ionic', category: 'mobile' },
  { name: 'React Native', category: 'mobile' },
  { name: 'Flutter', category: 'mobile' },
];

interface CompiledSkill {
  def: SkillDef;
  pattern: RegExp;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Alias strings may contain small regex fragments (e.g. `apis?`); canonical names are escaped. */
const COMPILED: CompiledSkill[] = SKILLS.map((def) => {
  const alts = [escape(def.name), ...(def.aliases ?? [])].map((a) => a.replace(/ /g, '[\\s-]?'));
  // Custom boundaries: skills can start/end with non-word chars (C#, .NET, C++).
  return { def, pattern: new RegExp(`(?<![\\w.#+])(?:${alts.join('|')})(?![\\w#+]|\\.\\w)`, 'i') };
});

/** Skills from the dictionary that literally occur in the text. */
export function findKnownSkills(text: string): SkillDef[] {
  const found: SkillDef[] = [];
  for (const c of COMPILED) {
    if (c.pattern.test(text)) found.push(c.def);
  }
  // "Angular Signals" alias "signals" is too generic outside an Angular context.
  return found.filter((s) => s.name !== 'Angular Signals' || /angular/i.test(text));
}

/** Canonical form of a skill name for de-duplication. */
export function canonicalSkill(raw: string): { name: string; category: string | null } {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  for (const c of COMPILED) {
    const m = cleaned.match(c.pattern);
    if (m && m[0].length >= cleaned.length - 2) return { name: c.def.name, category: c.def.category };
  }
  return { name: cleaned, category: null };
}

export function normalizeSkillName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}
