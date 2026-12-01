import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Row } from '../../core/analytics/report';

/**
 * Labelled horizontal bars, one series, for counts or shares. The value is
 * always printed beside its bar, so the list reads as a table too.
 */
@Component({
  selector: 'app-bar-list',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="bars">
      @for (r of rows(); track r.label) {
        <li>
          <span class="b-label" [class.cap]="capitalize()" [title]="r.label">{{ r.label }}</span>
          <span class="b-track"><span class="b-fill" [style.width.%]="width(r.value)"></span></span>
          <span class="b-value">
            @switch (mode()) {
              @case ('share') { {{ share(r.value) | number: '1.0-0' }}% }
              @case ('percent') { {{ r.value | number: '1.0-0' }}% }
              @case ('count-share') { {{ r.value | number }} <em>{{ share(r.value, rows()[0]?.value) | number: '1.0-0' }}%</em> }
              @default { {{ r.value | number }} }
            }
          </span>
        </li>
      } @empty {
        <li class="none">{{ empty() }}</li>
      }
    </ul>
  `,
})
export class BarListComponent {
  readonly rows = input.required<Row[]>();
  /** count: the number · share: % of the total · percent: values already % · count-share: number and % of the first row */
  readonly mode = input<'count' | 'share' | 'percent' | 'count-share'>('count');
  readonly capitalize = input(false);
  readonly empty = input('No data yet');

  private readonly total = computed(() => this.rows().reduce((a, r) => a + r.value, 0));
  private readonly max = computed(() => Math.max(0, ...this.rows().map((r) => r.value)));

  width(v: number): number {
    if (this.mode() === 'percent') return v;
    if (this.mode() === 'share') return this.share(v);
    if (this.mode() === 'count-share') return this.share(v, this.rows()[0]?.value);
    return this.max() ? (v / this.max()) * 100 : 0;
  }

  share(v: number, of = this.total()): number {
    return of ? (v / of) * 100 : 0;
  }
}
