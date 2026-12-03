import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { AdzunaKeyStatus, AssistedPresetLinks, AssistedSearchLink, DiscoveryRunResult, FeedProviderKey, JobDetail, JobFeedInfo, JobFilters, JobListItem, JobListQuery, JobMatchResult, Paginated } from '@careerpilot/shared-types';

@Injectable({ providedIn: 'root' })
export class DiscoveryApi {
  private readonly http = inject(HttpClient);

  adzunaKey(): Observable<AdzunaKeyStatus> {
    return this.http.get<AdzunaKeyStatus>('/api/discovery/adzuna-key');
  }
  saveAdzunaKey(body: { appId: string; appKey: string }): Observable<AdzunaKeyStatus> {
    return this.http.post<AdzunaKeyStatus>('/api/discovery/adzuna-key', body);
  }
  removeAdzunaKey(): Observable<AdzunaKeyStatus> {
    return this.http.delete<AdzunaKeyStatus>('/api/discovery/adzuna-key');
  }
  feeds(): Observable<JobFeedInfo[]> {
    return this.http.get<JobFeedInfo[]>('/api/discovery/feeds');
  }
  addFeed(body: { provider?: FeedProviderKey; token: string; label?: string }): Observable<JobFeedInfo> {
    return this.http.post<JobFeedInfo>('/api/discovery/feeds', body);
  }
  updateFeed(id: string, patch: { enabled?: boolean; label?: string }): Observable<JobFeedInfo> {
    return this.http.patch<JobFeedInfo>(`/api/discovery/feeds/${encodeURIComponent(id)}`, patch);
  }
  deleteFeed(id: string): Observable<void> {
    return this.http.delete<void>(`/api/discovery/feeds/${encodeURIComponent(id)}`);
  }
  run(): Observable<DiscoveryRunResult> {
    return this.http.post<DiscoveryRunResult>('/api/discovery/run', {});
  }
  importUrl(url: string): Observable<JobMatchResult> {
    return this.http.post<JobMatchResult>('/api/discovery/import-url', { url });
  }
  assisted(platform?: string): Observable<AssistedPresetLinks[]> {
    return this.http.get<AssistedPresetLinks[]>('/api/discovery/assisted', { params: platform ? { platform } : {} });
  }
  quick(query: string, platform?: string, filters?: Partial<JobFilters>): Observable<AssistedSearchLink[]> {
    return this.http.post<AssistedSearchLink[]>('/api/discovery/assisted/quick', { query, ...(platform ? { platform } : {}), ...(filters ? { filters } : {}) });
  }
  markOpened(presetId: string): Observable<void> {
    return this.http.post<void>(`/api/discovery/assisted/${encodeURIComponent(presetId)}/opened`, {});
  }
  jobs(q: JobListQuery): Observable<Paginated<JobListItem>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '' && v !== false) params = params.set(k, String(v));
    return this.http.get<Paginated<JobListItem>>('/api/jobs', { params });
  }
  job(id: string): Observable<JobDetail> {
    return this.http.get<JobDetail>(`/api/jobs/${encodeURIComponent(id)}`);
  }
  updateJob(id: string, patch: { shortlisted?: boolean }): Observable<JobDetail> {
    return this.http.patch<JobDetail>(`/api/jobs/${encodeURIComponent(id)}`, patch);
  }
}
