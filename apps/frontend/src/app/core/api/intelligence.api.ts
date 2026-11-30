import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { CompanyDetail, CompanySummary, JobVerificationInfo, NegotiationAdvice, OfferInput, SalaryMarketStats, TakeHomeInput, TakeHomeResult, VerificationStatus } from '@careerpilot/shared-types';

export type ComparedOffer = OfferInput & { takeHome: TakeHomeResult; firstYearCash: number };

@Injectable({ providedIn: 'root' })
export class IntelligenceApi {
  private readonly http = inject(HttpClient);

  verifications(status?: VerificationStatus): Observable<JobVerificationInfo[]> {
    return this.http.get<JobVerificationInfo[]>('/api/verification', { params: status ? { status } : {} });
  }
  verifyPending(): Observable<{ checked: number; byStatus: Record<string, number> }> {
    return this.http.post<{ checked: number; byStatus: Record<string, number> }>('/api/verification/run', {});
  }
  verification(jobId: string): Observable<JobVerificationInfo | null> {
    return this.http.get<JobVerificationInfo | null>(`/api/jobs/${encodeURIComponent(jobId)}/verification`);
  }
  verify(jobId: string): Observable<JobVerificationInfo> {
    return this.http.post<JobVerificationInfo>(`/api/jobs/${encodeURIComponent(jobId)}/verify`, {});
  }
  override(jobId: string, status: VerificationStatus, reason: string): Observable<JobVerificationInfo> {
    return this.http.post<JobVerificationInfo>(`/api/jobs/${encodeURIComponent(jobId)}/verification/override`, { status, reason, confirm: true });
  }

  companies(): Observable<CompanySummary[]> {
    return this.http.get<CompanySummary[]>('/api/companies');
  }
  company(id: string): Observable<CompanyDetail> {
    return this.http.get<CompanyDetail>(`/api/companies/${encodeURIComponent(id)}`);
  }
  research(id: string, website?: string): Observable<CompanyDetail> {
    return this.http.post<CompanyDetail>(`/api/companies/${encodeURIComponent(id)}/research`, website ? { website } : {});
  }
  addReview(id: string, body: { source: string; sourceUrl: string; category: string; rating?: number | null; summary?: string }): Observable<CompanyDetail> {
    return this.http.post<CompanyDetail>(`/api/companies/${encodeURIComponent(id)}/reviews`, body);
  }
  deleteReview(id: string, reviewId: string): Observable<CompanyDetail> {
    return this.http.delete<CompanyDetail>(`/api/companies/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}`);
  }
  addSalary(id: string, body: { role: string; minLpa: number | null; maxLpa: number | null; source: string; sourceUrl: string }): Observable<CompanyDetail> {
    return this.http.post<CompanyDetail>(`/api/companies/${encodeURIComponent(id)}/salaries`, body);
  }
  deleteSalary(id: string, salaryId: string): Observable<CompanyDetail> {
    return this.http.delete<CompanyDetail>(`/api/companies/${encodeURIComponent(id)}/salaries/${encodeURIComponent(salaryId)}`);
  }

  market(role?: string, experienceYears?: number | null): Observable<SalaryMarketStats> {
    const params: Record<string, string | number> = {};
    if (role) params['role'] = role;
    if (experienceYears != null) params['experienceYears'] = experienceYears;
    return this.http.get<SalaryMarketStats>('/api/salary/market', { params });
  }
  takeHome(input: TakeHomeInput): Observable<TakeHomeResult> {
    return this.http.post<TakeHomeResult>('/api/salary/take-home', input);
  }
  compare(offers: OfferInput[], base: { basicPercent?: number; pfCapped?: boolean }): Observable<ComparedOffer[]> {
    return this.http.post<ComparedOffer[]>('/api/salary/compare', { offers, ...base });
  }
  negotiate(body: { offerLpa: number; competingOfferLpa?: number | null; jobId?: string; company?: string }): Observable<NegotiationAdvice> {
    return this.http.post<NegotiationAdvice>('/api/salary/negotiate', body);
  }
}

export const STATUS_META: Record<VerificationStatus, { label: string; tone: 'success' | 'accent' | 'warning' | 'danger' | 'neutral' | 'info' }> = {
  VERIFIED: { label: 'Verified', tone: 'success' },
  LIKELY_ACTIVE: { label: 'Likely active', tone: 'accent' },
  NEEDS_VERIFICATION: { label: 'Needs verification', tone: 'neutral' },
  SUSPICIOUS: { label: 'Suspicious', tone: 'danger' },
  EXPIRED: { label: 'Expired', tone: 'warning' },
  CLOSED: { label: 'Closed', tone: 'warning' },
};

export const RISK_META: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  LOW: { label: 'Low scam risk', tone: 'success' },
  MEDIUM: { label: 'Medium scam risk', tone: 'warning' },
  HIGH: { label: 'High scam risk', tone: 'danger' },
  CRITICAL: { label: 'Critical scam risk', tone: 'danger' },
};
