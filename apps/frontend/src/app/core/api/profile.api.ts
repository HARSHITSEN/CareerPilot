import { HttpClient, HttpEvent, HttpRequest } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { AutofillMode, CandidateProfile, CandidateProfileUpdate, JobFilters, JobPreferencesInfo, ResumeDetail, ResumeInfo, SearchPresetInfo } from '@careerpilot/shared-types';

@Injectable({ providedIn: 'root' })
export class ResumesApi {
  private readonly http = inject(HttpClient);

  list(): Observable<ResumeInfo[]> {
    return this.http.get<ResumeInfo[]>('/api/resumes');
  }
  get(id: string): Observable<ResumeDetail> {
    return this.http.get<ResumeDetail>(`/api/resumes/${encodeURIComponent(id)}`);
  }
  /** Emits progress events; the final HttpResponse carries the parsed ResumeDetail. */
  upload(file: File, consent: boolean, autofill: AutofillMode | 'off' = 'off'): Observable<HttpEvent<ResumeDetail>> {
    const body = new FormData();
    body.append('consent', String(consent));
    body.append('autofill', autofill);
    body.append('file', file, file.name);
    return this.http.request(new HttpRequest<FormData>('POST', '/api/resumes', body, { reportProgress: true }));
  }
  /** Fill the candidate profile from one resume, or from the master resume when id is omitted. */
  autofill(mode: AutofillMode, id?: string): Observable<void> {
    return id
      ? this.http.post<void>(`/api/resumes/${encodeURIComponent(id)}/autofill`, { mode })
      : this.http.post<void>('/api/resumes/autofill-from-master', { mode });
  }
  reparse(id: string): Observable<ResumeDetail> {
    return this.http.post<ResumeDetail>(`/api/resumes/${encodeURIComponent(id)}/reparse`, {});
  }
  setMaster(id: string): Observable<ResumeInfo[]> {
    return this.http.post<ResumeInfo[]>(`/api/resumes/${encodeURIComponent(id)}/master`, {});
  }
  remove(id: string): Observable<ResumeInfo[]> {
    return this.http.delete<ResumeInfo[]>(`/api/resumes/${encodeURIComponent(id)}`);
  }
  download(id: string): Observable<Blob> {
    return this.http.get(`/api/resumes/${encodeURIComponent(id)}/file`, { responseType: 'blob' });
  }
}

@Injectable({ providedIn: 'root' })
export class ProfileApi {
  private readonly http = inject(HttpClient);

  get(): Observable<CandidateProfile> {
    return this.http.get<CandidateProfile>('/api/candidate-profile');
  }
  save(update: CandidateProfileUpdate): Observable<CandidateProfile> {
    return this.http.put<CandidateProfile>('/api/candidate-profile', update);
  }
  completeOnboarding(): Observable<void> {
    return this.http.post<void>('/api/candidate-profile/onboarding/complete', {});
  }
  preferences(): Observable<JobPreferencesInfo> {
    return this.http.get<JobPreferencesInfo>('/api/preferences');
  }
  savePreferences(p: Partial<JobPreferencesInfo>): Observable<JobPreferencesInfo> {
    return this.http.put<JobPreferencesInfo>('/api/preferences', p);
  }
  defaultFilters(): Observable<JobFilters> {
    return this.http.get<JobFilters>('/api/preferences/default-filters');
  }
  presets(): Observable<SearchPresetInfo[]> {
    return this.http.get<SearchPresetInfo[]>('/api/search-presets');
  }
  createPreset(p: Pick<SearchPresetInfo, 'name' | 'platform' | 'query' | 'filters' | 'isDefault'>): Observable<SearchPresetInfo> {
    return this.http.post<SearchPresetInfo>('/api/search-presets', p);
  }
  updatePreset(id: string, p: Pick<SearchPresetInfo, 'name' | 'platform' | 'query' | 'filters' | 'isDefault'>): Observable<SearchPresetInfo> {
    return this.http.put<SearchPresetInfo>(`/api/search-presets/${encodeURIComponent(id)}`, p);
  }
  deletePreset(id: string): Observable<void> {
    return this.http.delete<void>(`/api/search-presets/${encodeURIComponent(id)}`);
  }
  addSuggestedPresets(): Observable<SearchPresetInfo[]> {
    return this.http.post<SearchPresetInfo[]>('/api/search-presets/suggested', {});
  }
}
