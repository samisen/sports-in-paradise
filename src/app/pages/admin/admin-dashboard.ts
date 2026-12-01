import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { AnalyticsService } from '../../core/analytics/analytics.service';
import { Report, Row, pageName, summarize } from '../../core/analytics/report';
import { sampleEvents } from '../../core/analytics/sample';
import { ANALYTICS_STORE } from '../../core/analytics/store';
import { AnalyticsEvent } from '../../core/analytics/types';
import { tourById } from '../../core/content/tours';

const RANGES = [7, 30, 90] as const;
const DAY = 86_400_000;

/** A round number at or above `v`, for the top of a chart's scale. */
function niceMax(v: number): number {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((n) => n >= v) ?? v);
}

/** Visits, enquiries and what visitors look at: the site's own statistics. */
@Component({
  selector: 'app-admin-dashboard',
  imports: [DatePipe, DecimalPipe, NzIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-head">
      <div>
        <h1>Statistics</h1>
        <p>What visitors do on the site. Counted without cookies or personal details. Source: <strong>{{ sample() ? 'sample data' : store.label }}</strong></p>
      </div>
      <div class="head-actions">
        <div class="seg" role="group" aria-label="Date range">
          @for (r of ranges; track r) {
            <button type="button" [class.is-on]="days() === r" (click)="days.set(r)">{{ r }} days</button>
          }
        </div>
        <button class="btn" type="button" (click)="refresh()"><nz-icon nzType="swap" /> Refresh</button>
        <label class="toggle"><input type="checkbox" [checked]="sample()" (change)="sample.set($any($event.target).checked)" /> Sample data</label>
      </div>
    </header>

    @if (sample()) {
      <p class="sample-banner"><nz-icon nzType="experiment" /> <span><strong>Sample data.</strong> These are made-up visits to show how the dashboard reads. They are not real visitors.</span></p>
    } @else if (!r().visits) {
      <p class="empty">No visits recorded in this range yet. @if (!store.shared) { In preview mode only this browser's visits are counted: open the site, look around, and come back. }</p>
    }

    @let rep = r();
    <section class="kpis">
      <div class="kpi"><span class="k-label">Visits</span><span class="k-value">{{ rep.visits | number }}</span></div>
      <div class="kpi"><span class="k-label">Page views</span><span class="k-value">{{ rep.pageViews | number }}</span><span class="k-sub">{{ rep.pagesPerVisit }} per visit</span></div>
      <div class="kpi"><span class="k-label">Enquiries sent</span><span class="k-value">{{ rep.enquiries | number }}</span></div>
      <div class="kpi"><span class="k-label">WhatsApp taps</span><span class="k-value">{{ rep.whatsapp | number }}</span></div>
      <div class="kpi"><span class="k-label">Got in touch</span><span class="k-value">{{ rep.contactRate }}%</span><span class="k-sub">of visits</span></div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2>Visits per day</h2>
        <button class="link" type="button" (click)="asTable.set(!asTable())">{{ asTable() ? 'Show chart' : 'Show as table' }}</button>
      </div>
      @if (asTable()) {
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th class="num">Visits</th><th class="num">Page views</th></tr></thead>
            <tbody>@for (d of rep.daily; track d.date) { <tr><td>{{ d.date | date: 'EEE d MMM' }}</td><td class="num">{{ d.visits }}</td><td class="num">{{ d.pageViews }}</td></tr> }</tbody>
          </table>
        </div>
      } @else {
        <div class="chart" (mouseleave)="hover.set(-1)">
          <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" preserveAspectRatio="none" role="img" [attr.aria-label]="'Visits per day over the last ' + days() + ' days'">
            @for (g of grid(); track g.v) {
              <line class="grid" [attr.x1]="PL" [attr.x2]="W" [attr.y1]="g.y" [attr.y2]="g.y" />
            }
            @for (b of bars(); track b.date; let i = $index) {
              <rect class="bar" [class.is-hover]="hover() === i" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" rx="2" />
              <rect class="hit" [attr.x]="b.x - b.gap / 2" y="0" [attr.width]="b.w + b.gap" [attr.height]="H - PB" (mouseenter)="hover.set(i)" />
            }
            <line class="axis" [attr.x1]="PL" [attr.x2]="W" [attr.y1]="H - PB" [attr.y2]="H - PB" />
          </svg>
          @for (g of grid(); track g.v) { <span class="y-label" [style.top.%]="(g.y / H) * 100">{{ g.v }}</span> }
          <div class="x-labels">
            @for (x of xLabels(); track x) { <span>{{ x | date: 'd MMM' }}</span> }
          </div>
          @if (hover() >= 0 && rep.daily[hover()]; as d) {
            <div class="tip" [style.left.%]="tipLeft()">
              <strong>{{ d.date | date: 'EEE d MMM' }}</strong>
              <span>{{ d.visits }} visits · {{ d.pageViews }} page views</span>
            </div>
          }
        </div>
      }
    </section>

    <div class="panels-2">
      <section class="panel">
        <h2>From visit to enquiry</h2>
        <p class="panel-sub">Visits that reached each step</p>
        <ul class="bars">
          @for (f of rep.funnel; track f.label) {
            <li>
              <span class="b-label">{{ f.label }}</span>
              <span class="b-track"><span class="b-fill" [style.width.%]="share(f.value, rep.funnel[0].value)"></span></span>
              <span class="b-value">{{ f.value | number }} <em>{{ share(f.value, rep.funnel[0].value) | number: '1.0-0' }}%</em></span>
            </li>
          }
        </ul>
      </section>

      <section class="panel">
        <h2>Interest by experience</h2>
        <p class="panel-sub">Views of each tour page</p>
        <ul class="bars">
          @for (t of rep.tours; track t.label) {
            <li>
              <span class="b-label">{{ t.label }}</span>
              <span class="b-track"><span class="b-fill" [style.width.%]="share(t.value, max(rep.tours))"></span></span>
              <span class="b-value">{{ t.value | number }}</span>
            </li>
          }
        </ul>
      </section>

      <section class="panel">
        <h2>Where visitors come from</h2>
        <p class="panel-sub">First page of each visit. Add <code>?utm_source=…</code> to links you share to name them.</p>
        <ul class="bars">
          @for (s of rep.sources; track s.label) {
            <li>
              <span class="b-label">{{ s.label }}</span>
              <span class="b-track"><span class="b-fill" [style.width.%]="share(s.value, max(rep.sources))"></span></span>
              <span class="b-value">{{ s.value | number }}</span>
            </li>
          } @empty { <li class="none">No visits yet</li> }
        </ul>
      </section>

      <section class="panel">
        <h2>Devices</h2>
        <p class="panel-sub">Share of visits</p>
        <ul class="bars">
          @for (d of rep.devices; track d.label) {
            <li>
              <span class="b-label cap">{{ d.label }}</span>
              <span class="b-track"><span class="b-fill" [style.width.%]="share(d.value, total(rep.devices))"></span></span>
              <span class="b-value">{{ share(d.value, total(rep.devices)) | number: '1.0-0' }}%</span>
            </li>
          }
        </ul>
      </section>

      <section class="panel">
        <h2>Most viewed pages</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Page</th><th class="num">Views</th></tr></thead>
            <tbody>
              @for (p of rep.pages; track p.label) { <tr><td>{{ p.label }}</td><td class="num">{{ p.value | number }}</td></tr> }
              @empty { <tr><td colspan="2" class="none">No page views yet</td></tr> }
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <h2>How far people read</h2>
        <p class="panel-sub">Share of page views that scrolled this far down</p>
        <ul class="bars">
          @for (s of rep.scroll; track s.label) {
            <li>
              <span class="b-label">{{ s.label }} of the page</span>
              <span class="b-track"><span class="b-fill" [style.width.%]="s.value"></span></span>
              <span class="b-value">{{ s.value }}%</span>
            </li>
          }
        </ul>
      </section>
    </div>

    <section class="panel">
      <h2>Latest activity</h2>
      <ul class="activity">
        @for (e of rep.recent; track $index) {
          <li>
            <span class="a-time">{{ e.t | date: 'd MMM, HH:mm' }}</span>
            <span class="a-what">{{ describe(e) }}</span>
            <span class="a-page">{{ page(e.path) }}</span>
          </li>
        } @empty { <li class="none">Nothing yet</li> }
      </ul>
    </section>
  `,
})
export class AdminDashboard {
  readonly store = inject(ANALYTICS_STORE);
  private readonly analytics = inject(AnalyticsService);

  readonly ranges = RANGES;
  readonly days = signal<number>(30);
  readonly sample = signal(false);
  readonly asTable = signal(false);
  readonly hover = signal(-1);
  private readonly events = signal<AnalyticsEvent[]>([]);
  private readonly samples = sampleEvents(90);

  readonly r = computed<Report>(() => summarize(this.sample() ? this.samples : this.events(), this.days()));

  // ---- chart geometry, in viewBox units ----
  readonly W = 720;
  readonly H = 220;
  readonly PL = 34;
  readonly PB = 2;
  private readonly top = computed(() => niceMax(Math.max(0, ...this.r().daily.map((d) => d.visits))));
  readonly grid = computed(() => {
    const top = this.top();
    return [0, top / 2, top].map((v) => ({ v: Math.round(v), y: this.y(v) }));
  });
  readonly bars = computed(() => {
    const daily = this.r().daily;
    const slot = (this.W - this.PL) / daily.length;
    const gap = Math.max(2, Math.min(8, slot * 0.25));
    return daily.map((d, i) => {
      const y = this.y(d.visits);
      return { date: d.date, x: this.PL + i * slot + gap / 2, w: slot - gap, gap, y, h: Math.max(0, this.H - this.PB - y) };
    });
  });
  readonly xLabels = computed(() => {
    const d = this.r().daily;
    return d.length ? [d[0].date, d[Math.floor(d.length / 2)].date, d[d.length - 1].date] : [];
  });
  readonly tipLeft = computed(() => {
    const b = this.bars()[this.hover()];
    return b ? Math.min(82, Math.max(4, ((b.x + b.w / 2) / this.W) * 100)) : 0;
  });

  constructor() {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    await this.analytics.flush();
    this.events.set(await this.store.list(Date.now() - 91 * DAY));
  }

  share(v: number, of: number): number { return of ? (v / of) * 100 : 0; }
  max(rows: Row[]): number { return Math.max(0, ...rows.map((r) => r.value)); }
  total(rows: Row[]): number { return rows.reduce((a, r) => a + r.value, 0); }
  page(path: string): string { return pageName(path); }

  describe(e: AnalyticsEvent): string {
    switch (e.type) {
      case 'page_view': return e.source ? `New visit, from ${e.source}` : 'Viewed a page';
      case 'enquire_click': return 'Clicked Enquire';
      case 'whatsapp_click': return 'Opened WhatsApp';
      case 'email_click': return 'Clicked the email address';
      case 'enquiry_submit': {
        const t = tourById(String(e.data?.['tour'] ?? ''));
        return `Sent an enquiry${t ? ` about ${t.name}` : ''}`;
      }
      default: return e.type;
    }
  }

  private y(v: number): number {
    return this.H - this.PB - (v / this.top()) * (this.H - this.PB - 8);
  }
}
