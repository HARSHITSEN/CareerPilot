import type { CandidateProfile, ParsedResume } from '@careerpilot/shared-types';
import { mergeParsedIntoProfile } from './merge';

const parsed: ParsedResume = {
  contact: { name: 'Priya Sharma', email: 'p@example.com', phone: '+91 98765 43210', location: 'Pune', links: [] },
  headline: 'Angular Developer',
  summary: null,
  skills: ['Angular', 'rxjs', 'NgRx'],
  experiences: [{ company: 'Acme', title: 'Senior Angular Developer', location: null, startDate: '2022-01', endDate: null, isCurrent: true, description: null, responsibilities: [] }],
  educations: [],
  projects: [],
  certifications: [],
  achievements: [],
  totalExperienceMonths: 59,
  sectionsFound: [],
  warnings: [],
};

const saved: CandidateProfile = {
  profile: {
    fullName: 'Priya S',
    phone: null,
    currentDesignation: null,
    targetDesignation: 'Lead Frontend Engineer',
    totalExperienceMonths: null,
    currentCompany: null,
    currentLocation: 'Bengaluru',
    noticePeriodDays: 30,
    timezone: 'Asia/Kolkata',
    currentSalaryLpa: null,
    expectedSalaryLpa: 30,
    preferredLocations: [],
    preferredWorkModes: [],
    careerGoals: null,
  },
  skills: [{ name: 'RxJS', category: null, yearsOfExperience: null, verified: true }, { name: 'Figma', category: null, yearsOfExperience: null, verified: true }],
  experiences: [],
  educations: [{ institution: 'Saved University', degree: null, fieldOfStudy: null, startDate: null, endDate: null, grade: null }],
  projects: [],
  certifications: [],
  onboardingCompleted: false,
  completeness: { score: 0, missing: [] },
};

describe('mergeParsedIntoProfile', () => {
  const m = mergeParsedIntoProfile(parsed, saved);

  it('keeps values the user already saved and fills only the gaps', () => {
    expect(m.profile.fullName).toBe('Priya S');
    expect(m.profile.currentLocation).toBe('Bengaluru');
    expect(m.profile.targetDesignation).toBe('Lead Frontend Engineer');
    expect(m.profile.phone).toBe('+91 98765 43210');
    expect(m.profile.currentDesignation).toBe('Senior Angular Developer');
    expect(m.profile.currentCompany).toBe('Acme');
    expect(m.profile.totalExperienceMonths).toBe(59);
  });

  it('unions skills case-insensitively without dropping saved ones', () => {
    expect(m.skills).toEqual(['RxJS', 'Figma', 'Angular', 'NgRx']);
  });

  it('uses resume sections when present and keeps saved sections otherwise', () => {
    expect(m.experiences).toHaveLength(1);
    expect(m.educations[0]!.institution).toBe('Saved University');
  });
});
