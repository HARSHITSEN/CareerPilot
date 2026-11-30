import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { AiStatus, AnalyzeJobRequest, JobMatchResult, OptimizerReport, ResumeVersionInfo } from '@careerpilot/shared-types';

@Injectable({ providedIn: 'root' })
export class AiApi {
  private readonly http = inject(HttpClient);
  status(refresh = false): Observable<AiStatus> {
    return this.http.get<AiStatus>('/api/ai/status', { params: refresh ? { refresh: 'true' } : {} });
  }
  updateSettings(patch: { enabled?: boolean; chatModel?: string | null; embeddingModel?: string | null }): Observable<AiStatus> {
    return this.http.put<AiStatus>('/api/ai/settings', patch);
  }
}

@Injectable({ providedIn: 'root' })
export class MatchingApi {
  private readonly http = inject(HttpClient);
  list(minScore?: number): Observable<JobMatchResult[]> {
    return this.http.get<JobMatchResult[]>('/api/matching', { params: minScore ? { minScore } : {} });
  }
  get(jobId: string): Observable<JobMatchResult> {
    return this.http.get<JobMatchResult>(`/api/matching/${encodeURIComponent(jobId)}`);
  }
  analyze(req: AnalyzeJobRequest): Observable<JobMatchResult> {
    return this.http.post<JobMatchResult>('/api/matching/analyze', req);
  }
  rescore(jobId: string): Observable<JobMatchResult> {
    return this.http.post<JobMatchResult>(`/api/matching/${encodeURIComponent(jobId)}/rescore`, {});
  }
  recomputeAll(): Observable<{ updated: number }> {
    return this.http.post<{ updated: number }>('/api/matching/recompute', {});
  }
  remove(jobId: string): Observable<void> {
    return this.http.delete<void>(`/api/matching/${encodeURIComponent(jobId)}`);
  }
}

@Injectable({ providedIn: 'root' })
export class OptimizerApi {
  private readonly http = inject(HttpClient);
  analyze(body: { jobId?: string; description?: string }): Observable<OptimizerReport> {
    return this.http.post<OptimizerReport>('/api/resume-optimizer/analyze', body);
  }
  versions(): Observable<ResumeVersionInfo[]> {
    return this.http.get<ResumeVersionInfo[]>('/api/resume-versions');
  }
  createVersion(body: { jobId?: string; label?: string }): Observable<ResumeVersionInfo> {
    return this.http.post<ResumeVersionInfo>('/api/resume-versions', body);
  }
  deleteVersion(id: string): Observable<void> {
    return this.http.delete<void>(`/api/resume-versions/${encodeURIComponent(id)}`);
  }
  versionText(id: string): Observable<Blob> {
    return this.http.get(`/api/resume-versions/${encodeURIComponent(id)}/text`, { responseType: 'blob' });
  }
}

/** Saves a Blob as a file in the browser. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
