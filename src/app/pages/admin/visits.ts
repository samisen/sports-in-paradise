import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Row, Visit, duration, pageName } from '../../core/analytics/report';
import { AnalyticsEvent } from '../../core/analytics/types';
import { tourById } from '../../core/content/tours';
import { BarListComponent } from './bar-list';

const OUTCOME = {
  enquiry: 'Sent an enquiry',
  whatsapp: 'Opened WhatsApp',
  'enquire-click': 'Clicked Enquire',
  none: '',
} as const;

/** How visitors move through the site: the common routes, and each visit step by step. */
@Component({
  selector: 'app-visits',
  imports: [DatePipe, BarListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <h2>Most common routes</h2>
      <p class="panel-sub">The pages of each visit, in order. ✓ marks a visit that ended with an enquiry.</p>
      <app-bar-list [rows]="journeys()" empty="No visits yet" />
    </section>

    <section class="panel">
      <h2>Latest visits</h2>
      <p class="panel-sub">Open a visit to see it step by step. No visitor can be identified: a visit is an anonymous browser tab.</p>
      <ul class="visit-list">
        @for (v of visits(); track v.id) {
          <li class="visit" [class.is-open]="open() === v.id">
            <button type="button" class="visit-row" (click)="open.set(open() === v.id ? '' : v.id)" [attr.aria-expanded]="open() === v.id">
              <span class="v-time">{{ v.start | date: 'd MMM, HH:mm' }}</span>
              <span class="v-route">{{ v.pages.join(' → ') }}</span>
              <span class="v-meta">{{ v.source }} · {{ v.device }} · {{ v.location }} · {{ dur(v.ms) }}</span>
              @if (outcome(v)) { <span class="tag" [class.tag-green]="v.outcome === 'enquiry'">{{ outcome(v) }}</span> }
            </button>
            @if (open() === v.id) {
              <ol class="steps">
                @for (e of v.events; track $index) {
                  <li>
                    <span class="s-at">{{ offset(e, v) }}</span>
                    <span>{{ describe(e) }}</span>
                  </li>
                }
              </ol>
            }
          </li>
        } @empty { <li class="none">No visits yet</li> }
      </ul>
    </section>
  `,
})
export class VisitsComponent {
  readonly visits = input.required<Visit[]>();
  readonly journeys = input.required<Row[]>();
  readonly open = signal('');

  dur(ms: number): string { return ms ? duration(ms) : '—'; }
  outcome(v: Visit): string { return OUTCOME[v.outcome]; }

  offset(e: AnalyticsEvent, v: Visit): string {
    const s = Math.max(0, Math.round((e.t - v.start) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  describe(e: AnalyticsEvent): string {
    const where = e.data?.['place'] ? ` (${e.data['place']})` : '';
    switch (e.type) {
      case 'page_view': return `Opened ${pageName(e.path)}${e.source ? `, arriving from ${e.source}` : ''}`;
      case 'enquire_click': return `Clicked Enquire on ${pageName(e.path)}${where}`;
      case 'whatsapp_click': return `Opened WhatsApp from ${pageName(e.path)}${where}`;
      case 'email_click': return `Clicked the email address on ${pageName(e.path)}`;
      case 'enquiry_submit': {
        const t = tourById(String(e.data?.['tour'] ?? ''));
        return `Sent an enquiry${t ? ` about ${t.name}` : ''}`;
      }
      default: return e.type;
    }
  }
}
