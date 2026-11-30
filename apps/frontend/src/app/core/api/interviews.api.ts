import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { CalendarConnectionInfo, InterviewInfo, InterviewStatus, InterviewTopicInfo, InterviewType, InviteProposalInfo, MockInterviewInfo, PrepPlan, QuestionDifficulty } from '@careerpilot/shared-types';

export const INTERVIEW_TYPE_LABEL: Record<InterviewType, string> = {
  PHONE_SCREEN: 'Phone screen',
  TECHNICAL: 'Technical',
  CODING: 'Coding',
  SYSTEM_DESIGN: 'System design',
  HR: 'HR',
  MANAGERIAL: 'Managerial',
  OTHER: 'Interview',
};

export const DIFFICULTY_LABEL: Record<QuestionDifficulty, string> = { BEGINNER: 'Beginner', INTERMEDIATE: 'Intermediate', ADVANCED: 'Advanced' };

export interface InterviewInput {
  title: string;
  companyName: string;
  type: InterviewType;
  scheduledStart: string;
  scheduledEnd?: string | null;
  timezone: string;
  meetingUrl?: string | null;
  location?: string | null;
  notes?: string | null;
  applicationId?: string | null;
  sourceEmailId?: string | null;
}

@Injectable({ providedIn: 'root' })
export class InterviewsApi {
  private readonly http = inject(HttpClient);

  topics(): Observable<InterviewTopicInfo[]> {
    return this.http.get<InterviewTopicInfo[]>('/api/interviews/prep/topics');
  }
  prep(q: { topics?: string[]; applicationId?: string; difficulty?: QuestionDifficulty; useAi?: boolean }): Observable<PrepPlan> {
    return this.http.post<PrepPlan>('/api/interviews/prep', q);
  }

  mocks(): Observable<MockInterviewInfo[]> {
    return this.http.get<MockInterviewInfo[]>('/api/interviews/mock');
  }
  mock(id: string): Observable<MockInterviewInfo> {
    return this.http.get<MockInterviewInfo>(`/api/interviews/mock/${encodeURIComponent(id)}`);
  }
  startMock(body: { topic: string; count?: number; difficulty?: QuestionDifficulty | null; role?: string }): Observable<MockInterviewInfo> {
    return this.http.post<MockInterviewInfo>('/api/interviews/mock', body);
  }
  answer(id: string, body: { questionId: string; answerText: string; timeTakenSec?: number | null; useAi?: boolean }): Observable<MockInterviewInfo> {
    return this.http.post<MockInterviewInfo>(`/api/interviews/mock/${encodeURIComponent(id)}/answers`, body);
  }
  finishMock(id: string): Observable<MockInterviewInfo> {
    return this.http.post<MockInterviewInfo>(`/api/interviews/mock/${encodeURIComponent(id)}/finish`, {});
  }
  deleteMock(id: string): Observable<void> {
    return this.http.delete<void>(`/api/interviews/mock/${encodeURIComponent(id)}`);
  }

  list(): Observable<InterviewInfo[]> {
    return this.http.get<InterviewInfo[]>('/api/interviews');
  }
  create(body: InterviewInput): Observable<InterviewInfo> {
    return this.http.post<InterviewInfo>('/api/interviews', body);
  }
  update(id: string, body: Partial<InterviewInput>): Observable<InterviewInfo> {
    return this.http.patch<InterviewInfo>(`/api/interviews/${encodeURIComponent(id)}`, body);
  }
  setStatus(id: string, status: InterviewStatus): Observable<InterviewInfo> {
    return this.http.post<InterviewInfo>(`/api/interviews/${encodeURIComponent(id)}/status`, { status });
  }
  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/api/interviews/${encodeURIComponent(id)}`);
  }
  proposals(): Observable<InviteProposalInfo[]> {
    return this.http.get<InviteProposalInfo[]>('/api/interviews/proposals');
  }
  icsUrl(id: string): string {
    return `/api/interviews/${encodeURIComponent(id)}/ics`;
  }

  calendar(): Observable<CalendarConnectionInfo> {
    return this.http.get<CalendarConnectionInfo>('/api/interviews/calendar/connection');
  }
  connectCalendar(): Observable<{ url: string }> {
    return this.http.post<{ url: string }>('/api/interviews/calendar/connect', {});
  }
  disconnectCalendar(): Observable<CalendarConnectionInfo> {
    return this.http.post<CalendarConnectionInfo>('/api/interviews/calendar/disconnect', {});
  }
  syncToGoogle(id: string): Observable<InterviewInfo> {
    return this.http.post<InterviewInfo>(`/api/interviews/${encodeURIComponent(id)}/google`, { confirm: true });
  }
  removeFromGoogle(id: string): Observable<InterviewInfo> {
    return this.http.delete<InterviewInfo>(`/api/interviews/${encodeURIComponent(id)}/google`);
  }
}

/** Shows an instant in the interview's own time zone, e.g. "Mon 8 Dec, 3:00 pm IST". */
export function formatInZone(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', { timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function offsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Math.round((Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - at.getTime()) / 60_000);
}

/** "2026-12-08T15:00" wall time in `timeZone` → UTC ISO string. */
export function zonedToUtc(local: string, timeZone: string): string {
  const [d, t] = local.split('T');
  const [y, mo, day] = d!.split('-').map(Number);
  const [h, mi] = (t ?? '00:00').split(':').map(Number);
  const guess = Date.UTC(y!, mo! - 1, day!, h!, mi!);
  const first = guess - offsetMinutes(timeZone, new Date(guess)) * 60_000;
  return new Date(guess - offsetMinutes(timeZone, new Date(first)) * 60_000).toISOString();
}

/** UTC ISO → "YYYY-MM-DDTHH:mm" wall time in `timeZone` (for datetime-local inputs). */
export function utcToZoned(iso: string, timeZone: string): string {
  const at = new Date(iso);
  return new Date(at.getTime() + offsetMinutes(timeZone, at) * 60_000).toISOString().slice(0, 16);
}

export const COMMON_ZONES = ['Asia/Kolkata', 'UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Singapore', 'Asia/Dubai', 'Australia/Sydney'];
