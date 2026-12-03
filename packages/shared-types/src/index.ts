/**
 * API contract shared by frontend and backend.
 * Keep this package free of runtime dependencies.
 */

// ---------- Auth ----------
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface AuthResponse {
  user: AuthUser;
}

export interface SessionInfo {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface RegistrationInfo {
  mode: 'single-user' | 'open';
  signupAllowed: boolean;
}

// ---------- Health ----------
export type ServiceState = 'up' | 'down' | 'not_configured';

export interface ServiceHealth {
  name: string;
  state: ServiceState;
  detail: string;
  latencyMs?: number;
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  services: ServiceHealth[];
}

// ---------- Integrations ----------
export type IntegrationStatus =
  | 'CONNECTED'
  | 'NOT_CONNECTED'
  | 'AUTH_REQUIRED'
  | 'API_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'MANUAL_WORKFLOW'
  | 'ERROR';

export type IntegrationCategory = 'job_platform' | 'communication' | 'calendar' | 'ai' | 'infrastructure';

export interface IntegrationInfo {
  key: string;
  name: string;
  category: IntegrationCategory;
  status: IntegrationStatus;
  description: string;
  /** Honest note on what is / is not possible with this integration. */
  accessNote: string;
  availableFromPhase: number;
  lastCheckedAt: string | null;
}

// ---------- Automation ----------
export type AutomationState = 'IDLE' | 'RUNNING' | 'PAUSED' | 'STOPPED' | 'EMERGENCY_STOPPED';
export type ApplicationMode = 'AUTOMATIC' | 'APPROVAL_REQUIRED' | 'MANUAL';

export interface AutomationSettings {
  applicationMode: ApplicationMode;
  searchFrequencyHours: number;
  dailyApplicationLimit: number;
  weeklyApplicationLimit: number;
  minMatchScore: number;
  minVerificationConfidence: number;
  minSalaryLpa: number | null;
  preferredPlatforms: string[];
  locationRestrictions: string[];
  emailRequiresApproval: boolean;
  calendarRequiresApproval: boolean;
}

export interface ReadinessCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface AutomationStatus {
  state: AutomationState;
  currentTask: string | null;
  lastSuccessfulRunAt: string | null;
  nextScheduledRunAt: string | null;
  emergencyStoppedAt: string | null;
  canStart: boolean;
  readiness: ReadinessCheck[];
  counters: {
    jobsDiscovered: number;
    jobsVerified: number;
    jobsShortlisted: number;
    applicationsSubmitted: number;
    pendingApprovals: number;
    failedTasks: number;
    integrationErrors: number;
  };
  settings: AutomationSettings;
}

export interface AutomationExecutionInfo {
  id: string;
  trigger: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  summary: string | null;
}

// ---------- Analytics ----------
export interface DashboardMetrics {
  jobsDiscovered: number;
  verifiedJobs: number;
  matchingJobs: number;
  applicationsSubmitted: number;
  awaitingApproval: number;
  recruiterResponses: number;
  interviewsScheduled: number;
  offersReceived: number;
  rejected: number;
  suspiciousBlocked: number;
}

export interface WeeklyPoint {
  weekStart: string;
  value: number;
}

export interface DashboardSummary {
  metrics: DashboardMetrics;
  applicationsPerWeek: WeeklyPoint[];
  matchDistribution: { bucket: string; count: number }[];
  platformPerformance: { platform: string; applications: number; responses: number }[];
  pipeline: { stage: string; count: number }[];
  hasAnyData: boolean;
  generatedAt: string;
}

// ---------- Notifications ----------
export type NotificationSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';

export interface NotificationItem {
  id: string;
  type: string;
  severity: NotificationSeverity;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

// ---------- Audit ----------
export interface AuditLogItem {
  id: string;
  action: string;
  source: string;
  result: 'SUCCESS' | 'FAILURE' | 'BLOCKED';
  approvalStatus: string | null;
  errorDetails: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

// ---------- Profile ----------
export type WorkMode = 'REMOTE' | 'HYBRID' | 'ONSITE';
export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'FREELANCE';

export interface UserProfileInfo {
  fullName: string;
  phone: string | null;
  currentDesignation: string | null;
  targetDesignation: string | null;
  totalExperienceMonths: number | null;
  currentCompany: string | null;
  currentLocation: string | null;
  noticePeriodDays: number | null;
  timezone: string;
  currentSalaryLpa: number | null;
  expectedSalaryLpa: number | null;
  preferredLocations: string[];
  preferredWorkModes: WorkMode[];
  careerGoals: string | null;
}

/** Month precision dates are exchanged as 'YYYY-MM'. */
export interface ExperienceItem {
  company: string;
  title: string;
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  description: string | null;
  responsibilities: string[];
}

export interface EducationItem {
  institution: string;
  degree: string | null;
  fieldOfStudy: string | null;
  startDate: string | null;
  endDate: string | null;
  grade: string | null;
}

export interface ProjectItem {
  name: string;
  description: string | null;
  technologies: string[];
  url: string | null;
}

export interface CertificationItem {
  name: string;
  issuer: string | null;
  issuedAt: string | null;
  credentialUrl: string | null;
}

export interface SkillItem {
  name: string;
  category: string | null;
  yearsOfExperience: number | null;
  verified: boolean;
}

export interface CandidateProfile {
  profile: UserProfileInfo;
  skills: SkillItem[];
  experiences: ExperienceItem[];
  educations: EducationItem[];
  projects: ProjectItem[];
  certifications: CertificationItem[];
  onboardingCompleted: boolean;
  completeness: { score: number; missing: string[] };
}

/** Body for saving the candidate profile. Omitted sections are left unchanged. */
export interface CandidateProfileUpdate {
  profile?: Partial<UserProfileInfo>;
  skills?: { name: string; category?: string | null; yearsOfExperience?: number | null }[];
  experiences?: ExperienceItem[];
  educations?: EducationItem[];
  projects?: ProjectItem[];
  certifications?: CertificationItem[];
  /** Resume the data was reviewed from (for provenance). */
  sourceResumeId?: string;
}

// ---------- Resumes ----------
export type ParseStatus = 'PENDING' | 'PARSED' | 'FAILED';

export interface ResumeInfo {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isMaster: boolean;
  parseStatus: ParseStatus;
  parseError: string | null;
  parsedAt: string | null;
  createdAt: string;
}

/** Everything here was found in the document text - nothing is inferred or invented. */
export interface ParsedResume {
  contact: { name: string | null; email: string | null; phone: string | null; location: string | null; links: string[] };
  headline: string | null;
  summary: string | null;
  skills: string[];
  experiences: ExperienceItem[];
  educations: EducationItem[];
  projects: ProjectItem[];
  certifications: CertificationItem[];
  achievements: string[];
  totalExperienceMonths: number | null;
  sectionsFound: string[];
  warnings: string[];
}

export interface ResumeDetail extends ResumeInfo {
  parsed: ParsedResume | null;
  textPreview: string | null;
  /** True when the upload also filled the candidate profile automatically. */
  autofilled?: boolean;
}

export type AutofillMode = 'fill-empty' | 'overwrite';

// ---------- Preferences & search ----------
export interface MatchWeights {
  skills: number;
  experience: number;
  responsibilities: number;
  education: number;
  location: number;
  salary: number;
}

export const DEFAULT_MATCH_WEIGHTS: MatchWeights = { skills: 35, experience: 25, responsibilities: 15, education: 10, location: 10, salary: 5 };

export interface JobPreferencesInfo {
  targetTitles: string[];
  keywords: string[];
  requiredSkills: string[];
  minSalaryLpa: number | null;
  maxSalaryLpa: number | null;
  currency: string;
  minExperienceMonths: number | null;
  maxExperienceMonths: number | null;
  workModes: WorkMode[];
  countries: string[];
  cities: string[];
  employmentTypes: EmploymentType[];
  industries: string[];
  companySizes: string[];
  minMatchScore: number;
  matchWeights: MatchWeights;
}

/** Filter model shared by job discovery (Phase 4), presets and defaults. */
export interface JobFilters {
  keywords: string[];
  titles: string[];
  skills: string[];
  minSalaryLpa: number | null;
  maxSalaryLpa: number | null;
  currency: string;
  minExperienceMonths: number | null;
  maxExperienceMonths: number | null;
  fresher: boolean;
  workModes: WorkMode[];
  countries: string[];
  cities: string[];
  remoteOnly: boolean;
  employmentTypes: EmploymentType[];
  industries: string[];
  companySizes: string[];
  postedWithinDays: number | null;
  minMatchScore: number | null;
  minCompanyRating: number | null;
  noticePeriodDays: number | null;
  applicationMethods: string[];
}

export interface SearchPresetInfo {
  id: string;
  name: string;
  platform: string | null;
  query: string;
  filters: Partial<JobFilters>;
  isDefault: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  createdAt: string;
}

// ---------- Common ----------
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiError {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
  requestId?: string;
}

// ---------- Local AI (Phase 3) ----------
export interface AiModelInfo {
  name: string;
  sizeBytes: number | null;
  family: string | null;
  /** Heuristic: embedding-only models can't chat */
  kind: 'chat' | 'embedding';
}

export interface AiStatus {
  reachable: boolean;
  baseUrl: string;
  detail: string;
  models: AiModelInfo[];
  settings: { enabled: boolean; chatModel: string | null; embeddingModel: string | null };
  /** Models actually used after applying settings + automatic choice; null = unavailable */
  effective: { chatModel: string | null; embeddingModel: string | null };
}

// ---------- Job matching (Phase 3) ----------
export type MatchFactor = 'skills' | 'experience' | 'responsibilities' | 'education' | 'location' | 'salary';

export interface MatchFactorResult {
  factor: MatchFactor;
  label: string;
  weight: number;
  /** 0-100 for this factor */
  score: number;
  /** false when the job didn't state the requirement (factor scored neutrally) */
  known: boolean;
  detail: string;
}

export interface JobRequirements {
  title: string;
  company: string | null;
  location: string | null;
  workMode: WorkMode | null;
  employmentType: EmploymentType | null;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  experienceMinMonths: number | null;
  experienceMaxMonths: number | null;
  salaryMinLpa: number | null;
  salaryMaxLpa: number | null;
  salaryRaw: string | null;
  education: 'none' | 'bachelor' | 'master' | 'phd' | null;
  immediateJoiner: boolean;
  responsibilities: string[];
}

export interface JobMatchResult {
  jobId: string;
  title: string;
  companyName: string;
  location: string | null;
  url: string | null;
  source: string;
  overallScore: number;
  factors: MatchFactorResult[];
  matchingSkills: string[];
  missingSkills: string[];
  /** Skills in the job that the user has in their profile but not in their master resume text */
  reasons: string[];
  concerns: string[];
  requirements: JobRequirements;
  method: 'deterministic' | 'deterministic+embeddings';
  aiSummary: string | null;
  modelUsed: string | null;
  computedAt: string;
}

export interface AnalyzeJobRequest {
  description: string;
  title?: string;
  company?: string;
  location?: string;
  url?: string;
  source?: 'manual' | 'linkedin' | 'naukri' | 'indeed' | 'foundit' | 'wellfound' | 'glassdoor';
}

// ---------- Resume optimizer (Phase 3) ----------
export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface AtsCheck {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface OptimizerReport {
  resumeId: string;
  resumeName: string;
  jobId: string | null;
  jobTitle: string | null;
  atsScore: number;
  checks: AtsCheck[];
  keywordCoverage: number | null;
  keywordsPresent: string[];
  /** In the job and in your verified profile, but missing from the resume text - safe to add */
  keywordsToAdd: string[];
  /** In the job but not in your profile - only add if you genuinely have them */
  keywordsMissing: string[];
  suggestions: string[];
  aiSuggestions: string[] | null;
  generatedAt: string;
}

export interface ResumeVersionContent {
  headline: string | null;
  summary: string;
  contact: { name: string; email: string | null; phone: string | null; location: string | null };
  skills: string[];
  experiences: ExperienceItem[];
  educations: EducationItem[];
  projects: ProjectItem[];
  certifications: CertificationItem[];
}

export interface ResumeVersionInfo {
  id: string;
  label: string;
  resumeId: string;
  targetJobId: string | null;
  targetJobTitle: string | null;
  createdAt: string;
  content: ResumeVersionContent;
}

// ---------- Job discovery (Phase 4) ----------
export type FeedProviderKey = 'GREENHOUSE' | 'LEVER' | 'ASHBY' | 'REMOTIVE' | 'ADZUNA';

/** The user's Adzuna API key status - the key itself is never returned. */
export interface AdzunaKeyStatus {
  configured: boolean;
  appIdHint: string | null;
}

export interface JobFeedInfo {
  id: string;
  provider: FeedProviderKey;
  token: string;
  label: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastFound: number | null;
}

export interface DiscoveryFeedResult {
  feedId: string;
  label: string;
  fetched: number;
  relevant: number;
  created: number;
  updated: number;
  duplicates: number;
  error: string | null;
}

export interface DiscoveryRunResult {
  startedAt: string;
  finishedAt: string;
  feeds: DiscoveryFeedResult[];
  totals: { fetched: number; relevant: number; created: number; updated: number; duplicates: number; errors: number };
}

export interface JobListItem {
  id: string;
  title: string;
  companyName: string;
  location: string | null;
  workMode: WorkMode | null;
  salaryMinLpa: number | null;
  salaryMaxLpa: number | null;
  postedAt: string | null;
  discoveredAt: string;
  sourceKey: string;
  sourceName: string;
  score: number | null;
  missingSkills: number;
  shortlisted: boolean;
  url: string | null;
  applyUrl: string | null;
}

export interface JobDetail extends JobListItem {
  description: string;
  employmentType: EmploymentType | null;
  experienceMinMonths: number | null;
  experienceMaxMonths: number | null;
  salaryRaw: string | null;
  match: JobMatchResult | null;
  /** The application tracked for this job, if any (Phase 6) */
  application: { id: string; stage: ApplicationStage } | null;
}

export interface JobListQuery {
  q?: string;
  source?: string;
  minScore?: number;
  workMode?: WorkMode;
  shortlisted?: boolean;
  postedWithinDays?: number;
  sort?: 'score' | 'recent';
  page?: number;
  pageSize?: number;
}

export interface AssistedSearchLink {
  platform: string;
  label: string;
  url: string;
}

export interface AssistedPresetLinks {
  presetId: string;
  name: string;
  query: string;
  platform: string | null;
  lastRunAt: string | null;
  links: AssistedSearchLink[];
}

/** Platforms a pasted job can be attributed to. */
export type ImportSource = 'manual' | 'linkedin' | 'naukri' | 'indeed' | 'foundit' | 'wellfound' | 'glassdoor';

// ---------- Job intelligence (Phase 5) ----------
export type VerificationStatus = 'VERIFIED' | 'LIKELY_ACTIVE' | 'NEEDS_VERIFICATION' | 'SUSPICIOUS' | 'EXPIRED' | 'CLOSED';
export type ScamRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type EvidenceResult = 'pass' | 'warn' | 'fail' | 'unknown';

export interface EvidenceItem {
  check: string;
  label: string;
  result: EvidenceResult;
  detail: string;
  sourceUrl?: string | null;
}

export interface ScamSignal {
  key: string;
  label: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  /** The exact text that triggered the signal */
  excerpt: string | null;
}

export interface JobVerificationInfo {
  jobId: string;
  jobTitle: string;
  companyName: string;
  sourceName: string;
  status: VerificationStatus;
  confidence: number;
  scamRisk: ScamRiskLevel;
  scamSignals: ScamSignal[];
  evidence: EvidenceItem[];
  reasons: string[];
  sourceUrls: string[];
  overriddenByUser: boolean;
  overrideReason: string | null;
  /** Automation may only act on jobs where this is true */
  safeToAutoApply: boolean;
  checkedAt: string;
}

export interface FactWithSource<T = string> {
  value: T | null;
  source: string | null;
  sourceUrl: string | null;
  retrievedAt: string | null;
  confidence: 'high' | 'medium' | 'low' | null;
}

export interface CompanyReviewInfo {
  id: string;
  source: string;
  sourceUrl: string;
  category: string | null;
  rating: number | null;
  summary: string | null;
  confidence: number;
  sourceDate: string | null;
  collectedAt: string;
}

export interface CompanySalaryPoint {
  id: string | null;
  role: string;
  minLpa: number | null;
  maxLpa: number | null;
  source: string;
  sourceUrl: string | null;
  collectedAt: string;
}

export interface CompanySummary {
  id: string;
  name: string;
  jobCount: number;
  bestScore: number | null;
  industry: string | null;
  lastResearchedAt: string | null;
}

export interface CompanyDetail {
  id: string;
  name: string;
  overview: FactWithSource;
  website: FactWithSource;
  industry: FactWithSource;
  headquarters: FactWithSource;
  employeeCount: FactWithSource<number>;
  foundedYear: FactWithSource<number>;
  wikipediaUrl: string | null;
  lastResearchedAt: string | null;
  reviews: CompanyReviewInfo[];
  riskNotes: CompanyReviewInfo[];
  averageCitedRating: number | null;
  salaries: CompanySalaryPoint[];
  jobs: { id: string; title: string; score: number | null; status: VerificationStatus | null }[];
}

export interface SalaryMarketStats {
  role: string;
  experienceYears: number | null;
  sampleSize: number;
  minLpa: number | null;
  medianLpa: number | null;
  p75Lpa: number | null;
  maxLpa: number | null;
  insufficientData: boolean;
  samples: { jobId: string; title: string; companyName: string; minLpa: number; maxLpa: number; experienceMinYears: number | null; url: string | null }[];
}

export interface TakeHomeInput {
  ctcLpa: number;
  variablePercent?: number;
  basicPercent?: number;
  employerPfInCtc?: boolean;
  pfCapped?: boolean;
  professionalTaxAnnual?: number;
  otherDeductionsAnnual?: number;
}

export interface TakeHomeResult {
  ctcAnnual: number;
  fixedAnnual: number;
  variableAnnual: number;
  basicAnnual: number;
  employerPfAnnual: number;
  employeePfAnnual: number;
  grossSalaryAnnual: number;
  taxableIncome: number;
  incomeTax: number;
  cess: number;
  surcharge: number;
  totalTax: number;
  professionalTax: number;
  inHandAnnual: number;
  inHandMonthly: number;
  /** Fixed-pay month, excluding variable/bonus */
  inHandMonthlyFixedOnly: number;
  assumptions: string[];
}

export interface OfferInput {
  label: string;
  ctcLpa: number;
  variablePercent?: number;
  joiningBonus?: number;
  notes?: string;
}

export interface NegotiationAdvice {
  offerLpa: number;
  marketMedianLpa: number | null;
  marketP75Lpa: number | null;
  expectedLpa: number | null;
  suggestedCounterLpa: number;
  walkAwayLpa: number | null;
  rationale: string[];
  talkingPoints: string[];
  script: string;
  disclaimer: string;
}

// ---------- Applications (Phase 6) ----------
export type ApplicationStage =
  | 'DISCOVERED'
  | 'SHORTLISTED'
  | 'VERIFICATION_PENDING'
  | 'READY_TO_APPLY'
  | 'AWAITING_APPROVAL'
  | 'APPLIED'
  | 'RECRUITER_CONTACTED'
  | 'RESPONSE_RECEIVED'
  | 'ASSESSMENT'
  | 'INTERVIEW_SCHEDULED'
  | 'INTERVIEW_COMPLETED'
  | 'OFFER_RECEIVED'
  | 'REJECTED'
  | 'WITHDRAWN';

export const APPLICATION_STAGES: ApplicationStage[] = [
  'DISCOVERED',
  'SHORTLISTED',
  'VERIFICATION_PENDING',
  'READY_TO_APPLY',
  'AWAITING_APPROVAL',
  'APPLIED',
  'RECRUITER_CONTACTED',
  'RESPONSE_RECEIVED',
  'ASSESSMENT',
  'INTERVIEW_SCHEDULED',
  'INTERVIEW_COMPLETED',
  'OFFER_RECEIVED',
  'REJECTED',
  'WITHDRAWN',
];

export interface ApplicationListItem {
  id: string;
  jobId: string;
  jobTitle: string;
  companyName: string;
  location: string | null;
  platform: string;
  stage: ApplicationStage;
  mode: ApplicationMode;
  score: number | null;
  verificationStatus: VerificationStatus | null;
  applicationUrl: string | null;
  appliedAt: string | null;
  followUpAt: string | null;
  createdBy: 'USER' | 'AUTOMATION';
  recruiterName: string | null;
  resumeVersionLabel: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationEventInfo {
  id: string;
  fromStage: ApplicationStage | null;
  toStage: ApplicationStage;
  source: string;
  note: string | null;
  createdAt: string;
}

export interface ApplicationDocumentInfo {
  id: string;
  type: 'RESUME' | 'COVER_LETTER' | 'OTHER';
  resumeVersionId: string | null;
  content: string | null;
  createdAt: string;
}

export interface RecruiterInfo {
  id: string;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  profileUrl: string | null;
  companyName: string | null;
  source: string | null;
  notes: string | null;
  applicationCount: number;
  createdAt: string;
}

export interface ApplicationDetail extends ApplicationListItem {
  notes: string | null;
  approvedAt: string | null;
  recruiter: RecruiterInfo | null;
  resumeVersionId: string | null;
  documents: ApplicationDocumentInfo[];
  events: ApplicationEventInfo[];
  /** Why the app will not submit on your behalf for this platform */
  submissionNote: string;
}

export interface PipelineTaskInfo {
  id: string;
  type: string;
  status: string;
  attempts: number;
  lastError: string | null;
  scheduledAt: string;
  finishedAt: string | null;
}

// ---------- Email & follow-ups (Phase 7) ----------
export type EmailCategory = 'APPLICATION' | 'RECRUITER_REPLY' | 'INTERVIEW_INVITE' | 'REJECTION' | 'OFFER' | 'FOLLOW_UP' | 'OTHER';
export type EmailStatus = 'DRAFT' | 'AWAITING_APPROVAL' | 'SENT' | 'RECEIVED' | 'FAILED';
export type FollowUpStatus = 'SCHEDULED' | 'AWAITING_APPROVAL' | 'SENT' | 'CANCELLED' | 'SKIPPED';

export interface GmailConnectionInfo {
  /** Your own Google Cloud OAuth client is saved (secret never returned) */
  clientConfigured: boolean;
  clientIdHint: string | null;
  connected: boolean;
  status: IntegrationStatus;
  email: string | null;
  scopes: string[];
  connectedAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  /** Add exactly this URI to "Authorized redirect URIs" in Google Cloud */
  redirectUri: string;
  sentToday: number;
  dailySendLimit: number;
}

export interface EmailMessageInfo {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  category: EmailCategory;
  status: EmailStatus;
  subject: string;
  fromAddress: string;
  toAddresses: string[];
  snippet: string | null;
  bodyText: string | null;
  classificationNote: string | null;
  applicationId: string | null;
  applicationLabel: string | null;
  recruiterId: string | null;
  threadId: string | null;
  sentAt: string | null;
  receivedAt: string | null;
  createdAt: string;
}

export interface EmailSyncResult {
  checked: number;
  stored: number;
  skippedUnrelated: number;
  linked: number;
  stageUpdates: number;
  byCategory: Record<string, number>;
}

export interface EmailTemplateInfo {
  id: string;
  name: string;
  purpose: string;
  subject: string;
  body: string;
  updatedAt: string;
}

export interface FollowUpInfo {
  id: string;
  applicationId: string;
  applicationLabel: string;
  attemptNumber: number;
  scheduledFor: string;
  status: FollowUpStatus;
  draftId: string | null;
}

/** Placeholders templates may use */
export const TEMPLATE_PLACEHOLDERS = ['candidateName', 'jobTitle', 'companyName', 'recruiterName', 'appliedDate', 'candidateEmail', 'candidatePhone'] as const;

export interface DraftResult {
  draft: EmailMessageInfo;
  /** Placeholders that had no value (left blank - fill them in before sending) */
  missing: string[];
}

// ---------- Interviews (Phase 8) ----------
export type InterviewType = 'PHONE_SCREEN' | 'TECHNICAL' | 'CODING' | 'SYSTEM_DESIGN' | 'HR' | 'MANAGERIAL' | 'OTHER';
export type InterviewStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'RESCHEDULED';
export type QuestionDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export interface InterviewTopicInfo {
  key: string;
  label: string;
  questionCount: number;
}

export interface PrepQuestion {
  id: string;
  topic: string;
  type: 'TECHNICAL' | 'CODING' | 'SCENARIO' | 'PROJECT' | 'HR';
  difficulty: QuestionDifficulty;
  question: string;
  keyPoints: string[];
  answer: string | null;
  /** BANK = curated offline bank; AI = generated by your local model (review it) */
  source: 'BANK' | 'AI';
}

export interface PrepPlan {
  topics: string[];
  jobTitle: string | null;
  companyName: string | null;
  questions: PrepQuestion[];
  aiQuestions: PrepQuestion[];
  aiNote: string | null;
}

export interface MockAnswerInfo {
  answerText: string;
  score: number;
  timeTakenSec: number | null;
  covered: string[];
  missed: string[];
  strengths: string[];
  suggestions: string[];
  modelAnswer: string;
  aiFeedback: string | null;
}

export interface MockQuestionInfo {
  index: number;
  id: string;
  question: string;
  type: PrepQuestion['type'];
  difficulty: QuestionDifficulty;
  answer: MockAnswerInfo | null;
}

export interface MockInterviewInfo {
  id: string;
  role: string;
  topic: string;
  topicLabel: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  startedAt: string;
  completedAt: string | null;
  overallScore: number | null;
  level: string | null;
  summary: string | null;
  questions: MockQuestionInfo[];
}

export interface CalendarSyncInfo {
  provider: string;
  status: string;
  syncedAt: string;
}

export interface InterviewInfo {
  id: string;
  applicationId: string | null;
  applicationLabel: string | null;
  sourceEmailId: string | null;
  title: string;
  companyName: string;
  type: InterviewType;
  status: InterviewStatus;
  scheduledStart: string;
  scheduledEnd: string | null;
  timezone: string;
  meetingUrl: string | null;
  location: string | null;
  notes: string | null;
  calendar: CalendarSyncInfo | null;
}

export interface InviteProposalInfo {
  emailId: string;
  subject: string;
  fromAddress: string;
  receivedAt: string | null;
  applicationId: string | null;
  companyName: string | null;
  title: string;
  start: string | null;
  end: string | null;
  timezone: string;
  meetingUrl: string | null;
  type: InterviewType;
  evidence: string[];
}

export interface CalendarConnectionInfo {
  clientConfigured: boolean;
  connected: boolean;
  status: string;
  connectedAt: string | null;
  lastError: string | null;
  redirectUri: string;
}

// ---------- Career intelligence (Phase 9) ----------
export interface SkillGapInfo {
  skill: string;
  demand: number;
  jobCount: number;
  share: number;
  requiredIn: number;
  priority: number;
  exampleJobs: { id: string; title: string; companyName: string }[];
}

export interface SkillGapReport {
  analyzedJobs: number;
  /** true when fewer jobs than needed for a meaningful analysis */
  insufficientData: boolean;
  minimumJobs: number;
  analyzedAt: string | null;
  gaps: SkillGapInfo[];
}

export interface LearningItemInfo {
  id: string;
  kind: 'learn' | 'practice' | 'project';
  title: string;
  url: string | null;
  done: boolean;
}

export interface LearningWeekInfo {
  id: string;
  title: string;
  skill: string;
  weekStart: string;
  items: LearningItemInfo[];
  progress: number;
  status: 'ACTIVE' | 'COMPLETED';
}

export type ReferralStatus = 'IDENTIFIED' | 'MESSAGE_DRAFTED' | 'REQUESTED' | 'RESPONDED' | 'REFERRED' | 'DECLINED';

export interface ReferralInfo {
  id: string;
  contactName: string;
  contactTitle: string | null;
  profileUrl: string | null;
  source: string | null;
  companyName: string | null;
  jobId: string | null;
  jobTitle: string | null;
  status: ReferralStatus;
  messageDraft: string | null;
  sentAt: string | null;
  respondedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralSearchInfo {
  companyName: string;
  jobTitle: string | null;
  links: { label: string; url: string }[];
}

export interface RateRow {
  key: string;
  label: string;
  applications: number;
  responses: number;
  interviews: number;
  offers: number;
  responseRate: number | null;
  interviewRate: number | null;
}

export interface AnalyticsReport {
  generatedAt: string;
  funnel: { applied: number; responded: number; interviewing: number; offers: number; rejected: number; responseRate: number | null; interviewRate: number | null; offerRate: number | null };
  medianDaysToResponse: number | null;
  byPlatform: RateRow[];
  byResumeVersion: RateRow[];
  bySource: RateRow[];
  matchScoreDistribution: { label: string; count: number }[];
  salaryDistribution: { label: string; count: number }[];
  weekly: { weekStart: string; discovered: number; applied: number; responses: number }[];
  mockScores: { date: string; topic: string; score: number }[];
  emails: { received: number; sent: number; byCategory: Record<string, number> };
  weeklyReport: string[];
  /** Sample sizes too small for a rate are shown as null, never guessed */
  notes: string[];
}
