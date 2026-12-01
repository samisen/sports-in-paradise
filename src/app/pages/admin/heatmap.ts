import {
  ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import { anchorElement, clickAnchor } from '../../core/analytics/analytics.service';
import { Row, pageName } from '../../core/analytics/report';
import { AnalyticsEvent } from '../../core/analytics/types';
import { TOURS } from '../../core/content/tours';

interface Dot { a: string; rx: number; ry: number; label: string }

const FRAME = { desktop: { w: 1280, h: 800 }, mobile: { w: 390, h: 760 } } as const;
type Screen = keyof typeof FRAME;

const PAGES = ['/', '/tours', ...TOURS.map((t) => `/tours/${t.id}`), '/enquire', '/how-it-works', '/about', '/wellness', '/faq'];

/**
 * A click heatmap: the real page in a preview frame, with every recorded click
 * drawn where it landed. Clicks are stored relative to the section they fell
 * in, so they line up whatever the visitor's screen height was.
 *
 * The preview is the live site at the chosen width. It does not count as a
 * visit, and links in it are disabled so the map stays on one page.
 */
@Component({
  selector: 'app-heatmap',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="hm-controls">
      <label>Page
        <select (change)="path.set($any($event.target).value)">
          @for (p of pageOptions(); track p.path) { <option [value]="p.path" [selected]="p.path === path()">{{ p.label }} ({{ p.count }} clicks)</option> }
        </select>
      </label>
      <div class="seg" role="group" aria-label="Screen">
        <button type="button" [class.is-on]="screen() === 'desktop'" (click)="screen.set('desktop')">Desktop</button>
        <button type="button" [class.is-on]="screen() === 'mobile'" (click)="screen.set('mobile')">Mobile</button>
      </div>
      <span class="hm-count">{{ dots().length | number }} clicks shown @if (sample()) { · sample data }</span>
    </div>

    <div class="hm-layout">
      <div class="hm-stage" #stage>
        <div class="hm-frame" [style.width.px]="frame().w * scale()" [style.height.px]="frame().h * scale()">
          <iframe
            #iframe
            title="Page preview with clicks"
            [src]="src()"
            [style.width.px]="frame().w"
            [style.height.px]="frame().h"
            [style.transform]="'scale(' + scale() + ')'"
            (load)="onLoad()"
          ></iframe>
          @if (loading()) { <span class="hm-loading">Loading the page…</span> }
        </div>
        <p class="hm-legend"><span class="hm-swatch"></span> Fewer clicks <span class="hm-swatch strong"></span> More clicks · scroll inside the preview to see the whole page</p>
      </div>

      <aside class="hm-side">
        <h3>Most clicked on this page</h3>
        <ul class="bars">
          @for (r of topClicked(); track r.label) {
            <li>
              <span class="b-label" [title]="r.label">{{ r.label }}</span>
              <span class="b-track"><span class="b-fill" [style.width.%]="(r.value / (topClicked()[0].value || 1)) * 100"></span></span>
              <span class="b-value">{{ r.value | number }}</span>
            </li>
          } @empty { <li class="none">No clicks recorded on this page yet</li> }
        </ul>
      </aside>
    </div>
  `,
})
export class HeatmapComponent {
  readonly clicks = input.required<AnalyticsEvent[]>();
  readonly sample = input(false);

  private readonly doc = inject(DOCUMENT);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly iframe = viewChild.required<ElementRef<HTMLIFrameElement>>('iframe');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  readonly path = signal('/');
  readonly screen = signal<Screen>('desktop');
  readonly loading = signal(true);
  readonly scale = signal(0.6);
  private readonly sampleDots = signal<Dot[]>([]);

  readonly frame = computed(() => FRAME[this.screen()]);
  /**
   * Always one of this site's own pages, from the fixed PAGES list, so it is
   * safe to hand to the frame; Angular blocks frame addresses otherwise.
   */
  readonly src = computed(() => {
    const path = PAGES.includes(this.path()) ? this.path() : '/';
    return this.sanitizer.bypassSecurityTrustResourceUrl(new URL(path.slice(1), this.doc.baseURI).href);
  });

  private readonly realDots = computed<Dot[]>(() =>
    this.clicks()
      .filter((e) => e.path === this.path() && this.matchesScreen(String(e.data?.['d'] ?? 'desktop')))
      .map((e) => ({ a: String(e.data?.['a'] ?? ''), rx: Number(e.data?.['rx']), ry: Number(e.data?.['ry']), label: String(e.data?.['label'] ?? '') })),
  );
  readonly dots = computed(() => (this.sample() ? this.sampleDots() : this.realDots()));

  readonly topClicked = computed<Row[]>(() => {
    const m = new Map<string, number>();
    for (const d of this.dots()) m.set(d.label, (m.get(d.label) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([label, value]) => ({ label, value }));
  });

  readonly pageOptions = computed(() =>
    PAGES.map((path) => ({
      path,
      label: pageName(path),
      count: this.sample() ? 0 : this.clicks().filter((e) => e.path === path).length,
    })),
  );

  constructor() {
    // fit the preview to the space available
    const ro = new ResizeObserver(() => this.fit());
    effect(() => { ro.observe(this.stage().nativeElement); });
    inject(DestroyRef).onDestroy(() => ro.disconnect());
    effect(() => { this.screen(); this.fit(); });
    // repaint when the data changes without the page reloading
    effect(() => { this.dots(); if (!this.loading()) this.paint(); });
    effect(() => { this.src(); this.loading.set(true); });
  }

  onLoad(): void {
    const win = this.iframe().nativeElement.contentWindow;
    const doc = this.iframe().nativeElement.contentDocument;
    if (!win || !doc) return;
    // wait for the app inside to render the page
    let tries = 0;
    const ready = () => {
      if (doc.querySelector('main > :not(router-outlet)') || tries++ > 40) {
        this.prepare(doc);
        win.setTimeout(() => {
          if (this.sample()) this.sampleDots.set(this.simulate(doc));
          this.loading.set(false);
          this.paint();
        }, 400);
      } else {
        win.setTimeout(ready, 150);
      }
    };
    ready();
  }

  private fit(): void {
    const width = this.stage()?.nativeElement.clientWidth ?? 800;
    this.scale.set(Math.min(1, width / this.frame().w));
  }

  private matchesScreen(d: string): boolean {
    return this.screen() === 'mobile' ? d === 'mobile' : d !== 'mobile';
  }

  /** Shows the page as a visitor sees it once scrolled: no fade-ins, no navigation. */
  private prepare(doc: Document): void {
    if (doc.getElementById('sip-heat-style')) return;
    const style = doc.createElement('style');
    style.id = 'sip-heat-style';
    style.textContent = `
      *, *::before, *::after { transition: none !important; animation: none !important; }
      [data-reveal] { opacity: 1 !important; transform: none !important; }
      .sip-heat { position: absolute; inset: 0; pointer-events: none; z-index: 9999; }
      .sip-dot { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
        background: radial-gradient(circle, rgba(226, 69, 24, var(--o)) 0%, rgba(226, 69, 24, calc(var(--o) * .55)) 35%, rgba(226, 69, 24, 0) 70%); }
    `;
    doc.head.appendChild(style);
    doc.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
  }

  /** Draws the dots into the page, inside the section each click belongs to. */
  private paint(): void {
    const doc = this.iframe()?.nativeElement.contentDocument;
    if (!doc?.body) return;
    doc.querySelectorAll('.sip-heat').forEach((n) => n.remove());

    // group nearby clicks so a hot spot reads as one stronger mark
    const cells = new Map<string, { a: string; rx: number; ry: number; n: number }>();
    for (const d of this.dots()) {
      const key = `${d.a}|${Math.round(d.rx * 60)}|${Math.round(d.ry * 60)}`;
      const c = cells.get(key);
      if (c) c.n++;
      else cells.set(key, { a: d.a, rx: d.rx, ry: d.ry, n: 1 });
    }
    const max = Math.max(1, ...[...cells.values()].map((c) => c.n));

    const layers = new Map<string, HTMLElement>();
    for (const c of cells.values()) {
      let layer = layers.get(c.a);
      if (!layer) {
        const host = anchorElement(doc, c.a) as HTMLElement | null;
        if (!host) continue;
        if (doc.defaultView?.getComputedStyle(host).position === 'static') host.style.position = 'relative';
        layer = doc.createElement('div');
        layer.className = 'sip-heat';
        host.appendChild(layer);
        layers.set(c.a, layer);
      }
      const dot = doc.createElement('span');
      dot.className = 'sip-dot';
      dot.style.left = `${c.rx * 100}%`;
      dot.style.top = `${c.ry * 100}%`;
      dot.style.setProperty('--o', String(0.28 + 0.62 * Math.sqrt(c.n / max)));
      layer.appendChild(dot);
    }
  }

  /**
   * Sample mode: made-up clicks on the page's real links and buttons, most on
   * the calls to action, so the map shows what a busy page would look like.
   */
  private simulate(doc: Document): Dot[] {
    let seed = this.path().length * 31 + (this.screen() === 'mobile' ? 7 : 3);
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const out: Dot[] = [];
    const mobile = this.screen() === 'mobile';
    doc.querySelectorAll<HTMLElement>('a, button').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const anchor = clickAnchor(el);
      if (!anchor) return;
      if (mobile ? anchor.key === 'h' && !el.classList.contains('menu-btn') : anchor.key === 'b' && !el.classList.contains('wa')) return;
      const href = el.getAttribute('href') ?? '';
      const weight = /enquire/.test(href) ? 26 : /wa\.me/.test(href) ? 16 : el.closest('.exp') ? 14 : anchor.key === 'h' ? 6 : anchor.key === 'f' ? 1.5 : 3;
      const n = Math.round(weight * (0.5 + rnd()));
      const ar = anchor.el.getBoundingClientRect();
      const title = el.querySelector('h1, h2, h3, .exp-name');
      const label = (el.getAttribute('aria-label') || title?.textContent || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60) || el.tagName.toLowerCase();
      for (let i = 0; i < n; i++) {
        const x = r.left + r.width * (0.2 + rnd() * 0.6);
        const y = r.top + r.height * (0.2 + rnd() * 0.6);
        out.push({ a: anchor.key, rx: (x - ar.left) / ar.width, ry: (y - ar.top) / ar.height, label });
      }
    });
    return out;
  }
}
