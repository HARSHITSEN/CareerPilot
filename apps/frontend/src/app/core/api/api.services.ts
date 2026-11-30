import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  AuditLogItem,
  AutomationExecutionInfo,
  AutomationSettings,
  AutomationStatus,
  PipelineTaskInfo,
  DashboardSummary,
  HealthReport,
  IntegrationInfo,
  NotificationItem,
  Paginated,
  SessionInfo,
  UserProfileInfo,
} from '@careerpilot/shared-types';

/** All HTTP access lives in these services; components never call HttpClient directly. */

@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);
  summary(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>('/api/analytics/dashboard');
  }
}

@Injectable({ providedIn: 'root' })
export class AutomationApi {
  private readonly http = inject(HttpClient);
  status(): Observable<AutomationStatus> {
    return this.http.get<AutomationStatus>('/api/automation/status');
  }
  executions(): Observable<AutomationExecutionInfo[]> {
    return this.http.get<AutomationExecutionInfo[]>('/api/automation/executions');
  }
  command(cmd: 'start' | 'pause' | 'resume' | 'stop' | 'emergency-stop'): Observable<AutomationStatus> {
    return this.http.post<AutomationStatus>(`/api/automation/${cmd}`, {});
  }
  clearEmergency(): Observable<AutomationStatus> {
    return this.http.post<AutomationStatus>('/api/automation/emergency-stop/clear', { confirmation: 'CONFIRM' });
  }
  updateSettings(patch: Partial<AutomationSettings>): Observable<AutomationStatus> {
    return this.http.put<AutomationStatus>('/api/automation/settings', patch);
  }
  tasks(): Observable<PipelineTaskInfo[]> {
    return this.http.get<PipelineTaskInfo[]>('/api/automation/tasks');
  }
  runNow(): Observable<PipelineTaskInfo> {
    return this.http.post<PipelineTaskInfo>('/api/automation/run-now', {});
  }
}

@Injectable({ providedIn: 'root' })
export class IntegrationsApi {
  private readonly http = inject(HttpClient);
  list(): Observable<IntegrationInfo[]> {
    return this.http.get<IntegrationInfo[]>('/api/integrations');
  }
}

@Injectable({ providedIn: 'root' })
export class HealthApi {
  private readonly http = inject(HttpClient);
  report(): Observable<HealthReport> {
    return this.http.get<HealthReport>('/api/health');
  }
}

export type NotificationPage = Paginated<NotificationItem> & { unread: number };

@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly http = inject(HttpClient);
  list(page = 1, pageSize = 20, unreadOnly = false): Observable<NotificationPage> {
    const params = new HttpParams().set('page', page).set('pageSize', pageSize).set('unreadOnly', unreadOnly);
    return this.http.get<NotificationPage>('/api/notifications', { params });
  }
  markRead(id: string): Observable<void> {
    return this.http.post<void>(`/api/notifications/${encodeURIComponent(id)}/read`, {});
  }
  markAllRead(): Observable<{ updated: number }> {
    return this.http.post<{ updated: number }>('/api/notifications/read-all', {});
  }
}

@Injectable({ providedIn: 'root' })
export class AccountApi {
  private readonly http = inject(HttpClient);
  profile(): Observable<UserProfileInfo> {
    return this.http.get<UserProfileInfo>('/api/users/me/profile');
  }
  updateProfile(patch: Partial<UserProfileInfo>): Observable<UserProfileInfo> {
    return this.http.patch<UserProfileInfo>('/api/users/me/profile', patch);
  }
  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.post<void>('/api/auth/change-password', { currentPassword, newPassword });
  }
  sessions(): Observable<SessionInfo[]> {
    return this.http.get<SessionInfo[]>('/api/auth/sessions');
  }
  revokeSession(id: string): Observable<void> {
    return this.http.delete<void>(`/api/auth/sessions/${encodeURIComponent(id)}`);
  }
  auditLogs(page = 1, pageSize = 20): Observable<Paginated<AuditLogItem>> {
    return this.http.get<Paginated<AuditLogItem>>('/api/audit-logs', { params: { page, pageSize } });
  }
  exportData(): Observable<Blob> {
    return this.http.get('/api/users/me/export', { responseType: 'blob' });
  }
  deleteAccount(password: string): Observable<void> {
    return this.http.post<void>('/api/users/me/delete', { password, confirmation: 'DELETE' });
  }
}
