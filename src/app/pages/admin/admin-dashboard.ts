import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { AnalyticsService } from '../../core/analytics/analytics.service';
import { Report, duration, pageName, summarize } from '../../core/analytics/report';
import { sampleEvents } from '../../core/analytics/sample';
import { ANALYTICS_STORE } from '../../core/analytics/store';
import { AnalyticsEvent } from '../../core/analytics/types';
import { tourById } from '../../core/content/tours';
import { BarListComponent } from './bar-list';
import { HeatmapComponent } from './heatmap';
import { VisitsComponent } from './visits';

const RANGES = [7, 30, 90] as const;
const DAY = 86_400_000;

const TABS = [
  { id: 'overview', label: 'Traffic' },
  { id: 'behaviour', label: 'On the page' },
  { id: 'actions', label: 'Actions and funnels' },
  { id: 'heatmap', label: 'Click heatmap' },
  { id: 'visits', label: 'Visits and routes' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** A round number at or above `v`, for the top of a chart's scale. */
function niceMax(v: number): number {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((n) => n >= v) ?? v;
}

/** The site's own statistics: traffic, behaviour, actions, a click heatmap and visits. */
@Component({
  selector: 'app-admin-dashboard',
  imports: [DatePipe, DecimalPipe, NzIconModule, BarListComponent, HeatmapComponent, VisitsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-head">
      <div>
        <h1>Statistics</h1>
        <p>What visitors do on the site, counted without cookies or personal details. Source: <strong>{{ sample() ? 'sample data' : store.label }}</strong></p>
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

    <nav class="tabs" role="tablist">
      @for (t of tabs; track t.id) {
        <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" [class.is-on]="tab() === t.id" (click)="tab.set(t.id)">{{ t.label }}</button>
      }
    </nav>

    @let rep = r();
    @switch (tab()) {
      <!-- ================= TRAFFIC ================= -->
      @case ('overview') {
        <section class="kpis">
          <div class="kpi"><span class="k-label">Visits</span><span class="k-value">{{ rep.visits | number }}</span><span class="k-sub">{{ rep.pagesPerVisit }} pages each</span></div>
          <div class="kpi"><span class="k-label">Page views</span><span class="k-value">{{ rep.pageViews | number }}</span></div>
          <div class="kpi"><span class="k-label">Average visit</span><span class="k-value">{{ dur(rep.avgVisitMs) }}</span><span class="k-sub">time the site was on screen</span></div>
          <div class="kpi"><span class="k-label">Left after one page</span><span class="k-value">{{ rep.bounceRate }}%</span><span class="k-sub">bounce rate</span></div>
          <div class="kpi"><span class="k-label">Got in touch</span><span class="k-value">{{ rep.contactRate }}%</span><span class="k-sub">{{ rep.enquiries }} enquiries · {{ rep.whatsapp }} WhatsApp</span></div>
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
                @for (g of grid(); track g.v) { <line class="grid" [attr.x1]="PL" [attr.x2]="W" [attr.y1]="g.y" [attr.y2]="g.y" /> }
                @for (b of bars(); track b.date; let i = $index) {
                  <rect class="bar" [class.is-hover]="hover() === i" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" rx="2" />
                  <rect class="hit" [attr.x]="b.x - b.gap / 2" y="0" [attr.width]="b.w + b.gap" [attr.height]="H - PB" (mouseenter)="hover.set(i)" />
                }
                <line class="axis" [attr.x1]="PL" [attr.x2]="W" [attr.y1]="H - PB" [attr.y2]="H - PB" />
              </svg>
              @for (g of grid(); track g.v) { <span class="y-label" [style.top.%]="(g.y / H) * 100">{{ g.v }}</span> }
              <div class="x-labels">@for (x of xLabels(); track x) { <span>{{ x | date: 'd MMM' }}</span> }</div>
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
            <h2>Where visitors come from</h2>
            <p class="panel-sub">First page of each visit. Add <code>?utm_source=…</code> to links you share to name them.</p>
            <app-bar-list [rows]="rep.sources" empty="No visits yet" />
          </section>
          <section class="panel">
            <h2>Where they are</h2>
            <p class="panel-sub">From the visitor's time zone, not their IP address, so it is approximate.</p>
            <app-bar-list [rows]="rep.locations" empty="No visits yet" />
          </section>
          <section class="panel">
            <h2>Devices</h2>
            <p class="panel-sub">Share of visits</p>
            <app-bar-list [rows]="rep.devices" mode="share" [capitalize]="true" />
          </section>
          <section class="panel">
            <h2>Latest activity</h2>
            <ul class="activity">
              @for (e of rep.recent; track $index) {
                <li>
                  <span class="a-time">{{ e.t | date: 'd MMM, HH:mm' }}</span>
                  <span class="a-what">{{ describe(e) }}</span>
                </li>
              } @empty { <li class="none">Nothing yet</li> }
            </ul>
          </section>
        </div>
      }

      <!-- ================= ON THE PAGE ================= -->
      @case ('behaviour') {
        <section class="panel">
          <h2>Pages</h2>
          <p class="panel-sub">How long each page stays on screen, and how many visitors read it to three quarters of the way down.</p>
          <div class="table-wrap tall">
            <table>
              <thead><tr><th>Page</th><th class="num">Views</th><th class="num">Average time</th><th class="num">Read to 75%</th></tr></thead>
              <tbody>
                @for (p of rep.pages; track p.path) {
                  <tr>
                    <td>{{ p.label }}</td>
                    <td class="num">{{ p.views | number }}</td>
                    <td class="num">{{ dur(p.avgMs) }}</td>
                    <td class="num"><span class="cell-bar"><span [style.width.%]="p.read"></span></span>{{ p.read | number: '1.0-0' }}%</td>
                  </tr>
                } @empty { <tr><td colspan="4" class="none">No page views yet</td></tr> }
              </tbody>
            </table>
          </div>
        </section>
        <div class="panels-2">
          <section class="panel">
            <h2>How far people read, all pages</h2>
            <p class="panel-sub">Share of page views that scrolled this far down</p>
            <app-bar-list [rows]="rep.scroll" mode="percent" />
          </section>
          <section class="panel">
            <h2>Interest by experience</h2>
            <p class="panel-sub">Views of each tour page</p>
            <app-bar-list [rows]="rep.tours" />
          </section>
        </div>
      }

      <!-- ================= ACTIONS AND FUNNELS ================= -->
      @case ('actions') {
        <div class="panels-2">
          <section class="panel">
            <h2>From visit to enquiry</h2>
            <p class="panel-sub">Visits that reached each step</p>
            <app-bar-list [rows]="rep.funnel" mode="count-share" />
          </section>
          <section class="panel">
            <h2>Enquiries by experience</h2>
            <p class="panel-sub">Which tour the enquiry form was sent about</p>
            <app-bar-list [rows]="rep.enquiriesByTour" empty="No enquiries yet" />
          </section>
        </div>

        <section class="panel">
          <h2>Each experience, from page to enquiry</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Experience</th><th class="num">Visits to the page</th><th class="num">Clicked Enquire or WhatsApp there</th><th class="num">Enquiries sent</th><th class="num">Page to enquiry</th></tr></thead>
              <tbody>
                @for (t of rep.tourFunnels; track t.label) {
                  <tr>
                    <td>{{ t.label }}</td>
                    <td class="num">{{ t.visits | number }}</td>
                    <td class="num">{{ t.clicked | number }} <em class="muted">{{ share(t.clicked, t.visits) | number: '1.0-0' }}%</em></td>
                    <td class="num">{{ t.enquiries | number }}</td>
                    <td class="num">{{ share(t.enquiries, t.visits) | number: '1.0-1' }}%</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <h2>Which buttons people use</h2>
          <p class="panel-sub">Enquire and WhatsApp clicks, by where the button sits on the page</p>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Button</th><th class="num">Enquire</th><th class="num">WhatsApp</th><th class="num">Total</th></tr></thead>
              <tbody>
                @for (p of rep.places; track p.place) {
                  <tr><td>{{ p.place }}</td><td class="num">{{ p.enquire | number }}</td><td class="num">{{ p.whatsapp | number }}</td><td class="num"><strong>{{ p.total | number }}</strong></td></tr>
                } @empty { <tr><td colspan="4" class="none">No clicks yet</td></tr> }
              </tbody>
            </table>
          </div>
        </section>
      }

      @case ('heatmap') {
        <section class="panel">
          <app-heatmap [clicks]="rep.clicks" [sample]="sample()" />
        </section>
      }

      @case ('visits') {
        <app-visits [visits]="rep.visitList" [journeys]="rep.journeys" />
      }
    }
  `,
})
export class AdminDashboard {
  readonly store = inject(ANALYTICS_STORE);
  private readonly analytics = inject(AnalyticsService);

  readonly ranges = RANGES;
  readonly tabs = TABS;
  readonly tab = signal<Tab>('overview');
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

  dur(ms: number): string { return ms ? duration(ms) : '—'; }
  share(v: number, of: number): number { return of ? (v / of) * 100 : 0; }

  describe(e: AnalyticsEvent): string {
    const page = pageName(e.path);
    switch (e.type) {
      case 'page_view': return `New visit from ${e.source}, landed on ${page}`;
      case 'enquire_click': return `Clicked Enquire on ${page}`;
      case 'whatsapp_click': return `Opened WhatsApp from ${page}`;
      case 'email_click': return `Clicked the email address on ${page}`;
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
