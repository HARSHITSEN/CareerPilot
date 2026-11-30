import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AiStatus } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { AiApi } from '../../core/api/ai.api';
import { errorMessage } from '../../core/http/api-error';
import { StatusPillComponent } from '../../shared/components/status-pill.component';

@Component({
  selector: 'cp-local-ai-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, FormsModule, ButtonModule, SelectModule, ToggleSwitchModule, StatusPillComponent],
  template: `
    <section class="cp-card" aria-labelledby="ai-title">
      <header class="flex items-center justify-between border-b border-line px-5 py-4">
        <div>
          <h2 id="ai-title" class="cp-section-title">Local AI (Ollama)</h2>
          <p class="text-[12px] text-muted">Runs entirely on this computer. Used for semantic matching, match summaries and resume suggestions. Every feature also works without it.</p>
        </div>
        <div class="flex items-center gap-2">
          @if (status(); as s) {
            <cp-status-pill [tone]="s.reachable && s.settings.enabled ? 'success' : s.reachable ? 'neutral' : 'warning'">{{ s.reachable ? (s.settings.enabled ? 'Connected' : 'Turned off') : 'Not connected' }}</cp-status-pill>
          }
          <p-button icon="pi pi-refresh" size="small" severity="secondary" [text]="true" ariaLabel="Re-check" [loading]="loading()" (onClick)="load(true)" />
        </div>
      </header>
      @if (status(); as s) {
        <div class="flex flex-col gap-4 p-5">
          <p class="text-[12.5px] text-ink-2">{{ s.detail }}</p>
          @if (!s.reachable) {
            <ol class="list-decimal space-y-1 rounded-lg bg-surface-2 p-4 pl-8 text-[12.5px] text-ink-2">
              <li>Download and install Ollama for Windows from <a href="https://ollama.com/download/windows" target="_blank" rel="noopener noreferrer" class="text-accent underline">ollama.com</a> (free).</li>
              <li>Open a terminal and run <code class="cp-kbd">ollama pull qwen2.5:7b</code> (chat, ~4.7 GB) and <code class="cp-kbd">ollama pull nomic-embed-text</code> (embeddings, ~270 MB).</li>
              <li>Click the refresh button above. Smaller machines can use <code class="cp-kbd">qwen2.5:3b</code> or <code class="cp-kbd">llama3.2:3b</code>.</li>
            </ol>
          } @else {
            <label class="flex items-center justify-between gap-4">
              <span class="text-[13px]">Use local AI</span>
              <p-toggleswitch [ngModel]="s.settings.enabled" (ngModelChange)="save({ enabled: $event })" />
            </label>
            <div class="grid gap-4 sm:grid-cols-2">
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Chat model</span>
                <p-select [options]="chatOptions()" [ngModel]="s.settings.chatModel" (ngModelChange)="save({ chatModel: $event })" optionLabel="label" optionValue="value" styleClass="w-full" [disabled]="!s.settings.enabled" />
              </label>
              <label class="flex flex-col gap-1.5">
                <span class="cp-label">Embedding model</span>
                <p-select [options]="embedOptions()" [ngModel]="s.settings.embeddingModel" (ngModelChange)="save({ embeddingModel: $event })" optionLabel="label" optionValue="value" styleClass="w-full" [disabled]="!s.settings.enabled" />
              </label>
            </div>
            <p class="text-[12px] text-faint">In use now: chat {{ s.effective.chatModel ?? 'none' }} · embeddings {{ s.effective.embeddingModel ?? 'none' }}</p>
            <ul class="divide-y divide-line rounded-lg border border-line text-[12.5px]">
              @for (m of s.models; track m.name) {
                <li class="flex items-center justify-between px-3 py-2"><span class="font-mono">{{ m.name }}</span><span class="text-faint">{{ m.kind }} · {{ (m.sizeBytes ?? 0) / 1e9 | number: '1.1-1' }} GB</span></li>
              }
            </ul>
          }
        </div>
      } @else {
        <div class="p-5"><div class="cp-shimmer h-20"></div></div>
      }
    </section>
  `,
})
export class LocalAiSettingsComponent implements OnInit {
  private readonly api = inject(AiApi);
  private readonly toast = inject(MessageService);
  protected readonly status = signal<AiStatus | null>(null);
  protected readonly loading = signal(false);

  protected readonly chatOptions = computed(() => [{ label: 'Automatic (best installed)', value: null }, ...(this.status()?.models ?? []).filter((m) => m.kind === 'chat').map((m) => ({ label: m.name, value: m.name }))]);
  protected readonly embedOptions = computed(() => [{ label: 'Automatic (best installed)', value: null }, ...(this.status()?.models ?? []).filter((m) => m.kind === 'embedding').map((m) => ({ label: m.name, value: m.name }))]);

  ngOnInit(): void {
    this.load();
  }

  load(refresh = false): void {
    this.loading.set(true);
    this.api.status(refresh).subscribe({
      next: (s) => {
        this.status.set(s);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.toast.add({ severity: 'error', summary: errorMessage(e) });
      },
    });
  }

  save(patch: { enabled?: boolean; chatModel?: string | null; embeddingModel?: string | null }): void {
    this.api.updateSettings(patch).subscribe({
      next: (s) => {
        this.status.set(s);
        this.toast.add({ severity: 'success', summary: 'Local AI settings saved' });
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessage(e) }),
    });
  }
}
