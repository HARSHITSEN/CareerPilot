import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { DraftResult, EmailCategory, EmailMessageInfo, EmailSyncResult, EmailTemplateInfo, FollowUpInfo, GmailConnectionInfo } from '@careerpilot/shared-types';

type Tone = 'success' | 'accent' | 'warning' | 'danger' | 'neutral' | 'info';

export const CATEGORY_META: Record<EmailCategory, { label: string; tone: Tone }> = {
  OFFER: { label: 'Offer', tone: 'success' },
  INTERVIEW_INVITE: { label: 'Interview invite', tone: 'success' },
  RECRUITER_REPLY: { label: 'Recruiter', tone: 'accent' },
  APPLICATION: { label: 'Application receipt', tone: 'info' },
  REJECTION: { label: 'Rejection', tone: 'danger' },
  FOLLOW_UP: { label: 'Follow-up', tone: 'neutral' },
  OTHER: { label: 'Other', tone: 'neutral' },
};

@Injectable({ providedIn: 'root' })
export class EmailApi {
  private readonly http = inject(HttpClient);

  connection(): Observable<GmailConnectionInfo> {
    return this.http.get<GmailConnectionInfo>('/api/email/connection');
  }
  saveClient(clientId: string, clientSecret: string): Observable<GmailConnectionInfo> {
    return this.http.put<GmailConnectionInfo>('/api/email/google-client', { clientId, clientSecret });
  }
  removeClient(): Observable<GmailConnectionInfo> {
    return this.http.delete<GmailConnectionInfo>('/api/email/google-client');
  }
  startOAuth(): Observable<{ url: string }> {
    return this.http.post<{ url: string }>('/api/email/oauth/start', {});
  }
  disconnect(): Observable<GmailConnectionInfo> {
    return this.http.post<GmailConnectionInfo>('/api/email/disconnect', {});
  }
  sync(): Observable<EmailSyncResult> {
    return this.http.post<EmailSyncResult>('/api/email/sync', {});
  }

  messages(q: { direction?: 'INBOUND' | 'OUTBOUND'; status?: string; applicationId?: string } = {}): Observable<EmailMessageInfo[]> {
    return this.http.get<EmailMessageInfo[]>('/api/email/messages', { params: { ...q } });
  }
  reclassify(id: string, patch: { category?: EmailCategory; applicationId?: string | null }): Observable<EmailMessageInfo> {
    return this.http.patch<EmailMessageInfo>(`/api/email/messages/${encodeURIComponent(id)}`, patch);
  }

  createDraft(body: { applicationId?: string | null; templateId?: string | null; to?: string[]; subject?: string; body?: string }): Observable<DraftResult> {
    return this.http.post<DraftResult>('/api/email/drafts', body);
  }
  updateDraft(id: string, patch: { to?: string[]; subject?: string; body?: string }): Observable<EmailMessageInfo> {
    return this.http.patch<EmailMessageInfo>(`/api/email/drafts/${encodeURIComponent(id)}`, patch);
  }
  deleteDraft(id: string): Observable<void> {
    return this.http.delete<void>(`/api/email/drafts/${encodeURIComponent(id)}`);
  }
  send(id: string): Observable<EmailMessageInfo> {
    return this.http.post<EmailMessageInfo>(`/api/email/drafts/${encodeURIComponent(id)}/send`, { confirm: true });
  }
  markSent(id: string): Observable<EmailMessageInfo> {
    return this.http.post<EmailMessageInfo>(`/api/email/drafts/${encodeURIComponent(id)}/mark-sent`, {});
  }

  templates(): Observable<EmailTemplateInfo[]> {
    return this.http.get<EmailTemplateInfo[]>('/api/email/templates');
  }
  createTemplate(t: { name: string; subject: string; body: string; purpose?: string }): Observable<EmailTemplateInfo[]> {
    return this.http.post<EmailTemplateInfo[]>('/api/email/templates', t);
  }
  updateTemplate(id: string, t: { name?: string; subject?: string; body?: string }): Observable<EmailTemplateInfo[]> {
    return this.http.patch<EmailTemplateInfo[]>(`/api/email/templates/${encodeURIComponent(id)}`, t);
  }
  deleteTemplate(id: string): Observable<void> {
    return this.http.delete<void>(`/api/email/templates/${encodeURIComponent(id)}`);
  }

  followUps(): Observable<FollowUpInfo[]> {
    return this.http.get<FollowUpInfo[]>('/api/email/follow-ups');
  }
  generateFollowUps(): Observable<{ created: number }> {
    return this.http.post<{ created: number }>('/api/email/follow-ups/generate', {});
  }
  skipFollowUp(id: string): Observable<FollowUpInfo[]> {
    return this.http.post<FollowUpInfo[]>(`/api/email/follow-ups/${encodeURIComponent(id)}/skip`, {});
  }
}

/** mailto: link so users without Gmail connected can send from their own mail app. */
export function mailtoLink(m: Pick<EmailMessageInfo, 'toAddresses' | 'subject' | 'bodyText'>): string {
  return `mailto:${m.toAddresses.map(encodeURIComponent).join(',')}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.bodyText ?? '')}`;
}
