import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { ApplicationDetail, ApplicationListItem, ApplicationStage, RecruiterInfo } from '@careerpilot/shared-types';

type Tone = 'success' | 'accent' | 'warning' | 'danger' | 'neutral' | 'info';

export const STAGE_META: Record<ApplicationStage, { label: string; tone: Tone }> = {
  DISCOVERED: { label: 'Discovered', tone: 'neutral' },
  SHORTLISTED: { label: 'Shortlisted', tone: 'neutral' },
  VERIFICATION_PENDING: { label: 'Verification pending', tone: 'neutral' },
  AWAITING_APPROVAL: { label: 'Awaiting approval', tone: 'warning' },
  READY_TO_APPLY: { label: 'Ready to apply', tone: 'info' },
  APPLIED: { label: 'Applied', tone: 'accent' },
  RECRUITER_CONTACTED: { label: 'Recruiter contacted', tone: 'accent' },
  RESPONSE_RECEIVED: { label: 'Response received', tone: 'accent' },
  ASSESSMENT: { label: 'Assessment', tone: 'accent' },
  INTERVIEW_SCHEDULED: { label: 'Interview scheduled', tone: 'success' },
  INTERVIEW_COMPLETED: { label: 'Interview completed', tone: 'success' },
  OFFER_RECEIVED: { label: 'Offer received', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'neutral' },
};

/** Kanban columns: related stages grouped so the board fits on one screen. */
export const BOARD_COLUMNS: { key: string; label: string; stages: ApplicationStage[] }[] = [
  { key: 'prepare', label: 'To apply', stages: ['DISCOVERED', 'SHORTLISTED', 'VERIFICATION_PENDING', 'AWAITING_APPROVAL', 'READY_TO_APPLY'] },
  { key: 'applied', label: 'Applied', stages: ['APPLIED', 'RECRUITER_CONTACTED', 'RESPONSE_RECEIVED'] },
  { key: 'interview', label: 'Interviewing', stages: ['ASSESSMENT', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED'] },
  { key: 'offer', label: 'Offer', stages: ['OFFER_RECEIVED'] },
  { key: 'closed', label: 'Closed', stages: ['REJECTED', 'WITHDRAWN'] },
];

/** Stages the user can set by hand (awaiting approval is owned by the workflow). */
export const MANUAL_STAGES: ApplicationStage[] = (Object.keys(STAGE_META) as ApplicationStage[]).filter((s) => s !== 'AWAITING_APPROVAL');

export const PLATFORM_LABEL: Record<string, string> = { career_pages: 'Company careers page', adzuna: 'Adzuna', linkedin: 'LinkedIn', naukri: 'Naukri', indeed: 'Indeed', foundit: 'Foundit', wellfound: 'Wellfound', glassdoor: 'Glassdoor', manual: 'Added by you' };

export type RecruiterInput = Partial<Pick<RecruiterInfo, 'name' | 'title' | 'email' | 'phone' | 'profileUrl' | 'companyName' | 'source' | 'notes'>>;

@Injectable({ providedIn: 'root' })
export class ApplicationsApi {
  private readonly http = inject(HttpClient);
  private readonly id = (id: string) => `/api/applications/${encodeURIComponent(id)}`;

  list(q: { stage?: ApplicationStage; q?: string } = {}): Observable<ApplicationListItem[]> {
    return this.http.get<ApplicationListItem[]>('/api/applications', { params: { ...(q.stage ? { stage: q.stage } : {}), ...(q.q ? { q: q.q } : {}) } });
  }
  get(id: string): Observable<ApplicationDetail> {
    return this.http.get<ApplicationDetail>(this.id(id));
  }
  prepare(jobId: string): Observable<ApplicationDetail> {
    return this.http.post<ApplicationDetail>('/api/applications/prepare', { jobId });
  }
  track(jobId: string, stage?: ApplicationStage): Observable<ApplicationDetail> {
    return this.http.post<ApplicationDetail>('/api/applications', { jobId, ...(stage ? { stage } : {}) });
  }
  approve(id: string): Observable<ApplicationDetail> {
    return this.http.post<ApplicationDetail>(`${this.id(id)}/approve`, {});
  }
  reject(id: string, reason?: string): Observable<ApplicationDetail> {
    return this.http.post<ApplicationDetail>(`${this.id(id)}/reject`, reason ? { reason } : {});
  }
  markApplied(id: string): Observable<ApplicationDetail> {
    return this.http.post<ApplicationDetail>(`${this.id(id)}/applied`, {});
  }
  setStage(id: string, stage: ApplicationStage, note?: string): Observable<ApplicationDetail> {
    return this.http.post<ApplicationDetail>(`${this.id(id)}/stage`, { stage, ...(note ? { note } : {}) });
  }
  update(id: string, patch: { notes?: string | null; followUpAt?: string | null; recruiterId?: string | null }): Observable<ApplicationDetail> {
    return this.http.patch<ApplicationDetail>(this.id(id), patch);
  }
  remove(id: string): Observable<void> {
    return this.http.delete<void>(this.id(id));
  }
  docxUrl(id: string, documentId: string): string {
    return `${this.id(id)}/documents/${encodeURIComponent(documentId)}/docx`;
  }
  readonly csvUrl = '/api/applications/export.csv';

  recruiters(): Observable<RecruiterInfo[]> {
    return this.http.get<RecruiterInfo[]>('/api/recruiters');
  }
  createRecruiter(body: RecruiterInput): Observable<RecruiterInfo> {
    return this.http.post<RecruiterInfo>('/api/recruiters', body);
  }
  updateRecruiter(id: string, body: RecruiterInput): Observable<RecruiterInfo> {
    return this.http.patch<RecruiterInfo>(`/api/recruiters/${encodeURIComponent(id)}`, body);
  }
  deleteRecruiter(id: string): Observable<void> {
    return this.http.delete<void>(`/api/recruiters/${encodeURIComponent(id)}`);
  }
}
