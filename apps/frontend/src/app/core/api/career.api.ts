import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { AnalyticsReport, LearningWeekInfo, ReferralInfo, ReferralSearchInfo, ReferralStatus, SkillGapReport } from '@careerpilot/shared-types';

export const REFERRAL_STATUS: Record<ReferralStatus, { label: string; tone: 'neutral' | 'accent' | 'warning' | 'success' | 'danger' | 'info' }> = {
  IDENTIFIED: { label: 'Identified', tone: 'neutral' },
  MESSAGE_DRAFTED: { label: 'Message drafted', tone: 'info' },
  REQUESTED: { label: 'Requested', tone: 'warning' },
  RESPONDED: { label: 'Responded', tone: 'accent' },
  REFERRED: { label: 'Referred', tone: 'success' },
  DECLINED: { label: 'Declined', tone: 'danger' },
};

export type ReferralInput = Partial<Pick<ReferralInfo, 'contactName' | 'contactTitle' | 'profileUrl' | 'source' | 'notes' | 'messageDraft' | 'jobId' | 'companyName' | 'status'>>;

@Injectable({ providedIn: 'root' })
export class CareerApi {
  private readonly http = inject(HttpClient);

  skillGaps(): Observable<SkillGapReport> {
    return this.http.get<SkillGapReport>('/api/career/skill-gaps');
  }
  roadmap(): Observable<LearningWeekInfo[]> {
    return this.http.get<LearningWeekInfo[]>('/api/career/roadmap');
  }
  createRoadmap(skills: string[], hoursPerWeek?: number): Observable<LearningWeekInfo[]> {
    return this.http.post<LearningWeekInfo[]>('/api/career/roadmap', { skills, ...(hoursPerWeek ? { hoursPerWeek } : {}) });
  }
  toggleItem(weekId: string, itemId: string, done: boolean): Observable<LearningWeekInfo> {
    return this.http.patch<LearningWeekInfo>(`/api/career/roadmap/${encodeURIComponent(weekId)}/items/${encodeURIComponent(itemId)}`, { done });
  }
  deleteWeek(weekId: string): Observable<void> {
    return this.http.delete<void>(`/api/career/roadmap/${encodeURIComponent(weekId)}`);
  }

  referrals(): Observable<ReferralInfo[]> {
    return this.http.get<ReferralInfo[]>('/api/referrals');
  }
  referralSearch(jobId: string): Observable<ReferralSearchInfo> {
    return this.http.get<ReferralSearchInfo>('/api/referrals/search', { params: { jobId } });
  }
  createReferral(body: ReferralInput & { contactName: string }): Observable<ReferralInfo> {
    return this.http.post<ReferralInfo>('/api/referrals', body);
  }
  updateReferral(id: string, body: ReferralInput): Observable<ReferralInfo> {
    return this.http.patch<ReferralInfo>(`/api/referrals/${encodeURIComponent(id)}`, body);
  }
  draftReferral(id: string): Observable<ReferralInfo> {
    return this.http.post<ReferralInfo>(`/api/referrals/${encodeURIComponent(id)}/draft`, {});
  }
  deleteReferral(id: string): Observable<void> {
    return this.http.delete<void>(`/api/referrals/${encodeURIComponent(id)}`);
  }

  report(): Observable<AnalyticsReport> {
    return this.http.get<AnalyticsReport>('/api/analytics/report');
  }
  readonly reportCsvUrl = '/api/analytics/report.csv';
}
