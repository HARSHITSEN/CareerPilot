import { InrPipe } from '../../shared/pipes/inr.pipe';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { JobListItem, NegotiationAdvice, OfferInput, SalaryMarketStats, TakeHomeResult } from '@careerpilot/shared-types';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TabsModule } from 'primeng/tabs';
import { DiscoveryApi } from '../../core/api/discovery.api';
import { ComparedOffer, IntelligenceApi } from '../../core/api/intelligence.api';
import { errorMessages } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';

@Component({
  selector: 'cp-salary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InrPipe, FormsModule, ButtonModule, CheckboxModule, InputNumberModule, InputTextModule, MessageModule, SelectModule, TabsModule, PageHeaderComponent],
  template: `
    <cp-page-header title="Salary intelligence" subtitle="Market ranges from real postings you collected, Indian take-home estimates with every assumption stated, offer comparison and negotiation help. Estimates are never guarantees." />

    <p-tabs value="market">
      <p-tablist>
        <p-tab value="market">Market</p-tab>
        <p-tab value="takehome">Take-home calculator</p-tab>
        <p-tab value="compare">Compare offers</p-tab>
        <p-tab value="negotiate">Negotiate</p-tab>
      </p-tablist>
      <p-tabpanels styleClass="!bg-transparent !px-0 !pt-6">
        <p-tabpanel value="market">
          <section class="cp-card cp-card-pad">
            <div class="flex flex-wrap items-end gap-3">
              <label class="flex flex-col gap-1.5"><span class="cp-label">Role</span><input pInputText [(ngModel)]="role" placeholder="Angular Developer" class="w-64" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Your experience (years)</span><p-inputnumber [(ngModel)]="years" [min]="0" [max]="50" styleClass="w-40" inputStyleClass="w-full" /></label>
              <p-button label="Show market" size="small" (onClick)="loadMarket()" />
            </div>
            @if (market(); as m) {
              @if (m.insufficientData) {
                <p-message severity="info" styleClass="mt-4 w-full" [text]="'Insufficient data: ' + m.sampleSize + ' posting(s) with a stated salary match \\'' + m.role + '\\'. At least 3 are needed. Collect more jobs (Job Discovery) to see a market range.'" />
              } @else {
                <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  @for (s of [['Lowest', m.minLpa], ['Median', m.medianLpa], ['75th percentile', m.p75Lpa], ['Highest', m.maxLpa]]; track s[0]) {
                    <div class="rounded-lg border border-line p-3"><div class="text-[11.5px] text-muted">{{ s[0] }}</div><div class="text-[20px] font-semibold tabular-nums">{{ s[1] }} <span class="text-[12px] font-normal text-muted">LPA</span></div></div>
                  }
                </div>
                <p class="mt-2 text-[12px] text-faint">Based on {{ m.sampleSize }} posting(s) you collected for "{{ m.role }}"{{ m.experienceYears !== null ? ' within ±2 years of ' + m.experienceYears + ' years' : '' }}. Midpoints of each posting's range are used.</p>
              }
              @if (m.samples.length) {
                <ul class="mt-4 divide-y divide-line rounded-lg border border-line text-[12.5px]">
                  @for (s of m.samples; track s.jobId) { <li class="flex justify-between gap-3 px-3 py-2"><span class="truncate">{{ s.title }} · {{ s.companyName }}</span><span class="shrink-0 tabular-nums">{{ s.minLpa }}–{{ s.maxLpa }} LPA</span></li> }
                </ul>
              }
            }
          </section>
        </p-tabpanel>

        <p-tabpanel value="takehome">
          <div class="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
            <section class="cp-card cp-card-pad flex flex-col gap-3 self-start">
              <label class="flex flex-col gap-1.5"><span class="cp-label">CTC (LPA)</span><p-inputnumber [(ngModel)]="th.ctcLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Variable pay (% of CTC)</span><p-inputnumber [(ngModel)]="th.variablePercent" [min]="0" [max]="100" suffix="%" styleClass="w-full" inputStyleClass="w-full" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Basic (% of fixed pay)</span><p-inputnumber [(ngModel)]="th.basicPercent" [min]="10" [max]="100" suffix="%" styleClass="w-full" inputStyleClass="w-full" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Professional tax (₹/year)</span><p-inputnumber [(ngModel)]="th.professionalTaxAnnual" [min]="0" [max]="5000" styleClass="w-full" inputStyleClass="w-full" /></label>
              <label class="flex items-center gap-2 text-[12.5px]"><p-checkbox [(ngModel)]="th.employerPfInCtc" [binary]="true" inputId="pfctc" /> Employer PF is part of CTC</label>
              <label class="flex items-center gap-2 text-[12.5px]"><p-checkbox [(ngModel)]="th.pfCapped" [binary]="true" inputId="pfcap" /> PF capped at ₹15,000/month wage</label>
              <p-button label="Calculate" size="small" (onClick)="calc()" />
            </section>
            @if (takeHome(); as t) {
              <section class="cp-card cp-card-pad">
                <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div class="rounded-lg bg-accent-soft p-3"><div class="text-[11.5px] text-muted">In-hand / month</div><div class="text-[22px] font-semibold tabular-nums">{{ t.inHandMonthly | inr }}</div></div>
                  <div class="rounded-lg border border-line p-3"><div class="text-[11.5px] text-muted">Fixed-pay month</div><div class="text-[18px] font-semibold tabular-nums">{{ t.inHandMonthlyFixedOnly | inr }}</div></div>
                  <div class="rounded-lg border border-line p-3"><div class="text-[11.5px] text-muted">Total tax / year</div><div class="text-[18px] font-semibold tabular-nums">{{ t.totalTax | inr }}</div></div>
                </div>
                <table class="mt-4 w-full text-[12.5px]">
                  <tbody class="divide-y divide-line">
                    @for (r of breakdown(t); track r[0]) { <tr><td class="py-1.5 text-muted">{{ r[0] }}</td><td class="py-1.5 text-right tabular-nums">{{ r[1] | inr }}</td></tr> }
                  </tbody>
                </table>
                <h3 class="cp-label mb-1 mt-4">Assumptions</h3>
                <ul class="list-disc space-y-0.5 pl-5 text-[12px] text-ink-2">@for (a of t.assumptions; track a) { <li>{{ a }}</li> }</ul>
              </section>
            }
          </div>
        </p-tabpanel>

        <p-tabpanel value="compare">
          <section class="cp-card cp-card-pad">
            <div class="flex flex-col gap-2">
              @for (o of offers; track $index; let i = $index) {
                <div class="grid gap-2 sm:grid-cols-[1fr_120px_120px_150px_auto]">
                  <input pInputText [(ngModel)]="o.label" placeholder="Company" [attr.aria-label]="'Offer ' + (i + 1) + ' company'" />
                  <p-inputnumber [(ngModel)]="o.ctcLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" placeholder="CTC LPA" styleClass="w-full" inputStyleClass="w-full" [ariaLabel]="'Offer ' + (i + 1) + ' CTC'" />
                  <p-inputnumber [(ngModel)]="o.variablePercent" [min]="0" [max]="100" suffix="%" placeholder="Variable" styleClass="w-full" inputStyleClass="w-full" [ariaLabel]="'Offer ' + (i + 1) + ' variable'" />
                  <p-inputnumber [(ngModel)]="o.joiningBonus" [min]="0" placeholder="Joining bonus ₹" styleClass="w-full" inputStyleClass="w-full" [ariaLabel]="'Offer ' + (i + 1) + ' joining bonus'" />
                  <p-button icon="pi pi-trash" size="small" severity="danger" [text]="true" [disabled]="offers.length <= 1" ariaLabel="Remove offer" (onClick)="offers.splice(i, 1)" />
                </div>
              }
              <div class="flex gap-2"><p-button label="Add offer" icon="pi pi-plus" size="small" severity="secondary" [text]="true" [disabled]="offers.length >= 5" (onClick)="offers.push({ label: '', ctcLpa: 0 })" /><p-button label="Compare" size="small" (onClick)="compare()" /></div>
            </div>
            @if (compared().length) {
              <table class="mt-5 w-full text-[12.5px]">
                <thead><tr class="text-left text-[12px] text-muted"><th class="py-2">Offer</th><th class="py-2 text-right">CTC</th><th class="py-2 text-right">In-hand / month</th><th class="py-2 text-right">Tax / year</th><th class="py-2 text-right">First-year cash</th></tr></thead>
                <tbody class="divide-y divide-line">
                  @for (c of compared(); track $index) {
                    <tr [class.font-semibold]="c.firstYearCash === bestCash()"><td class="py-2">{{ c.label }}</td><td class="py-2 text-right tabular-nums">{{ c.ctcLpa }} LPA</td><td class="py-2 text-right tabular-nums">{{ c.takeHome.inHandMonthly | inr }}</td><td class="py-2 text-right tabular-nums">{{ c.takeHome.totalTax | inr }}</td><td class="py-2 text-right tabular-nums">{{ c.firstYearCash | inr }}</td></tr>
                  }
                </tbody>
              </table>
              <p class="mt-2 text-[11.5px] text-faint">Same assumptions as the calculator (50% basic, employer PF in CTC, variable paid in full). First-year cash includes joining bonus.</p>
            }
          </section>
        </p-tabpanel>

        <p-tabpanel value="negotiate">
          <div class="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
            <section class="cp-card cp-card-pad flex flex-col gap-3 self-start">
              <label class="flex flex-col gap-1.5"><span class="cp-label">Offered CTC (LPA)</span><p-inputnumber [(ngModel)]="neg.offerLpa" [min]="0.5" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
              <label class="flex flex-col gap-1.5"><span class="cp-label">Competing offer (LPA, optional)</span><p-inputnumber [(ngModel)]="neg.competingOfferLpa" [min]="0" [max]="1000" [maxFractionDigits]="2" styleClass="w-full" inputStyleClass="w-full" /></label>
              <div class="flex flex-col gap-1.5"><span class="cp-label" id="neg-job">Job (optional)</span><p-select [options]="jobs()" [(ngModel)]="neg.jobId" optionLabel="label" optionValue="id" [showClear]="true" placeholder="Pick the job" styleClass="w-full" ariaLabelledBy="neg-job" /></div>
              <p-button label="Get advice" size="small" [disabled]="!neg.offerLpa" (onClick)="negotiate()" />
              <p class="text-[11.5px] text-faint">Uses your expected and current salary from your profile.</p>
            </section>
            @if (advice(); as a) {
              <section class="cp-card cp-card-pad">
                <div class="flex flex-wrap gap-3">
                  <div class="rounded-lg bg-accent-soft p-3"><div class="text-[11.5px] text-muted">Suggested counter</div><div class="text-[22px] font-semibold">{{ a.suggestedCounterLpa }} LPA</div></div>
                  @if (a.walkAwayLpa) { <div class="rounded-lg border border-line p-3"><div class="text-[11.5px] text-muted">Consider walking away below</div><div class="text-[18px] font-semibold">{{ a.walkAwayLpa }} LPA</div></div> }
                </div>
                <h3 class="cp-label mb-1 mt-4">Why</h3><ul class="list-disc space-y-0.5 pl-5 text-[12.5px]">@for (r of a.rationale; track r) { <li>{{ r }}</li> }</ul>
                <h3 class="cp-label mb-1 mt-4">Talking points</h3><ul class="list-disc space-y-0.5 pl-5 text-[12.5px]">@for (r of a.talkingPoints; track r) { <li>{{ r }}</li> }</ul>
                <h3 class="cp-label mb-1 mt-4">Suggested message</h3><p class="rounded-lg bg-surface-2 p-3 text-[12.5px] leading-relaxed">{{ a.script }}</p>
                <p class="mt-2 text-[11.5px] text-faint">{{ a.disclaimer }}</p>
              </section>
            }
          </div>
        </p-tabpanel>
      </p-tabpanels>
    </p-tabs>
  `,
})
export class SalaryComponent implements OnInit {
  private readonly api = inject(IntelligenceApi);
  private readonly discovery = inject(DiscoveryApi);
  private readonly toast = inject(MessageService);
  protected readonly market = signal<SalaryMarketStats | null>(null);
  protected readonly takeHome = signal<TakeHomeResult | null>(null);
  protected readonly compared = signal<ComparedOffer[]>([]);
  protected readonly advice = signal<NegotiationAdvice | null>(null);
  protected readonly jobs = signal<(JobListItem & { label: string })[]>([]);
  protected role = '';
  protected years: number | null = null;
  protected th = { ctcLpa: 12, variablePercent: 0, basicPercent: 50, professionalTaxAnnual: 2400, employerPfInCtc: true, pfCapped: false };
  protected offers: OfferInput[] = [{ label: 'Offer A', ctcLpa: 18, variablePercent: 10 }, { label: 'Offer B', ctcLpa: 17, joiningBonus: 100000 }];
  protected neg: { offerLpa: number | null; competingOfferLpa: number | null; jobId: string | null } = { offerLpa: null, competingOfferLpa: null, jobId: null };

  ngOnInit(): void {
    this.loadMarket();
    this.calc();
    this.discovery.jobs({ sort: 'score', pageSize: 50 }).subscribe({ next: (r) => this.jobs.set(r.items.map((j) => ({ ...j, label: `${j.title} - ${j.companyName}` }))), error: () => undefined });
  }

  loadMarket(): void {
    this.api.market(this.role.trim() || undefined, this.years).subscribe({
      next: (m) => {
        this.market.set(m);
        if (!this.role) this.role = m.role === 'All roles' ? '' : m.role;
        this.years ??= m.experienceYears;
      },
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') }),
    });
  }

  calc(): void {
    this.api.takeHome(this.th).subscribe({ next: (t) => this.takeHome.set(t), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') }) });
  }

  breakdown(t: TakeHomeResult): [string, number][] {
    return [
      ['CTC', t.ctcAnnual],
      ['Variable pay', t.variableAnnual],
      ['Employer PF (in CTC)', t.employerPfAnnual],
      ['Gross salary', t.grossSalaryAnnual],
      ['Standard deduction', 75000],
      ['Taxable income', t.taxableIncome],
      ['Income tax', t.incomeTax],
      ['Surcharge', t.surcharge],
      ['Cess (4%)', t.cess],
      ['Employee PF', t.employeePfAnnual],
      ['Professional tax', t.professionalTax],
      ['In-hand per year', t.inHandAnnual],
    ];
  }

  compare(): void {
    const valid = this.offers.filter((o) => o.label.trim() && o.ctcLpa > 0);
    if (!valid.length) return;
    this.api.compare(valid, {}).subscribe({ next: (c) => this.compared.set(c), error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') }) });
  }

  bestCash(): number {
    return Math.max(...this.compared().map((c) => c.firstYearCash));
  }

  negotiate(): void {
    if (!this.neg.offerLpa) return;
    this.api.negotiate({ offerLpa: this.neg.offerLpa, ...(this.neg.competingOfferLpa ? { competingOfferLpa: this.neg.competingOfferLpa } : {}), ...(this.neg.jobId ? { jobId: this.neg.jobId } : {}) }).subscribe({
      next: (a) => this.advice.set(a),
      error: (e: unknown) => this.toast.add({ severity: 'error', summary: errorMessages(e).join(' ') }),
    });
  }
}
