import { DOCUMENT, Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { ANALYTICS_STORE } from './store';
import { AnalyticsEvent, Device, EventType } from './types';

const SESSION_KEY = 'sip-visit';
const DEPTHS = [25, 50, 75, 100];
/** Longer than this on one page is a tab left open, not reading. */
const MAX_PAGE_MS = 30 * 60_000;

/**
 * Records what visitors do on the public site: pages seen, how far they
 * scroll, and the clicks that matter (Enquire, WhatsApp, email). Enquiry
 * forms report themselves through `track('enquiry_submit')`.
 *
 * Nothing is recorded on admin pages, or for visitors who ask not to be
 * tracked. Events are batched and sent when the tab is hidden, so tracking
 * never slows a page down.
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly store = inject(ANALYTICS_STORE);

  private queue: AnalyticsEvent[] = [];
  private session = '';
  private firstView = true;
  private path = '/';
  private reached = new Set<number>();
  private started = false;
  /** visible time on the current page not yet reported */
  private visibleMs = 0;
  private visibleSince = 0;

  /** Starts listening. Called once, from the app shell. */
  start(): void {
    const win = this.doc.defaultView;
    // never inside the admin heatmap's preview frame
    if (this.started || !win || win.top !== win.self || this.optedOut(win)) return;
    this.started = true;
    this.session = this.readSession(win);

    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.onPage(e.urlAfterRedirects));

    this.doc.addEventListener('click', (e) => this.onClick(e), { capture: true });
    win.addEventListener('scroll', () => this.onScroll(win), { passive: true });
    this.doc.addEventListener('visibilitychange', () => {
      if (this.doc.visibilityState === 'hidden') {
        this.reportTime();
        void this.flush();
      } else {
        this.visibleSince = Date.now();
      }
    });
    win.setInterval(() => void this.flush(), 10000);
  }

  track(type: EventType, data?: AnalyticsEvent['data']): void {
    if (!this.started || this.isAdmin(this.path)) return;
    this.queue.push({ t: Date.now(), type, s: this.session, path: this.path, ...(data ? { data } : {}) });
  }

  async flush(): Promise<void> {
    if (!this.queue.length) return;
    const batch = this.queue;
    this.queue = [];
    try {
      await this.store.record(batch);
    } catch {
      // keep them for the next try, but never let the queue grow without limit
      this.queue = [...batch, ...this.queue].slice(-500);
    }
  }

  /** Sends the visible time on the current page since the last report. */
  private reportTime(): void {
    if (this.visibleSince) this.visibleMs += Date.now() - this.visibleSince;
    this.visibleSince = 0;
    const ms = Math.min(MAX_PAGE_MS, Math.round(this.visibleMs));
    this.visibleMs = 0;
    if (ms >= 500) this.track('page_time', { ms });
  }

  private onPage(url: string): void {
    const [path, query = ''] = url.split('#')[0].split('?');
    if (!this.firstView) this.reportTime();
    this.visibleMs = 0;
    this.visibleSince = this.doc.visibilityState === 'visible' ? Date.now() : 0;
    this.path = path || '/';
    this.reached.clear();
    if (this.isAdmin(this.path)) return;

    const ev: AnalyticsEvent = { t: Date.now(), type: 'page_view', s: this.session, path: this.path };
    if (this.firstView) {
      this.firstView = false;
      ev.source = this.source(new URLSearchParams(query));
      ev.device = this.device();
      try { ev.tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* old browser */ }
    }
    this.queue.push(ev);
  }

  private onClick(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    this.recordClick(e as MouseEvent, target);

    const a = target.closest('a');
    const href = a?.getAttribute('href') ?? '';
    if (!a) return;
    const label = this.label(a);
    const place = this.place(a);
    if (/wa\.me|whatsapp/i.test(href)) this.track('whatsapp_click', { label, place });
    else if (href.startsWith('mailto:')) this.track('email_click', { label, place });
    else if (/\/enquire/.test(href)) this.track('enquire_click', { label, place });
  }

  /** Which part of the page a link sits in, for "which button works best". */
  private place(el: Element): string {
    if (el.closest('.menu')) return 'Mobile menu';
    if (el.closest('app-header')) return 'Header';
    if (el.closest('app-whatsapp-fab')) return 'Sticky button';
    if (el.closest('app-cta-band')) return 'Closing section';
    if (el.closest('app-footer')) return 'Footer';
    if (el.closest('.facts')) return 'Tour facts bar';
    if (el.closest('.exp')) return 'Experience card';
    if (el.closest('.hero')) return 'Hero';
    if (el.closest('app-enquiry-form')) return 'Enquiry form';
    return 'Page';
  }

  private label(el: Element): string {
    // a card is named by its title, not by all the text inside it
    const title = el.querySelector('h1, h2, h3, .exp-name, .tm-name, .card-title');
    const text = (el.getAttribute('aria-label') || title?.textContent || el.textContent || '')
      .trim()
      .replace(/\s+/g, ' ');
    return text.slice(0, 60) || el.tagName.toLowerCase();
  }

  /**
   * Records where a click landed, relative to the part of the page it is in
   * rather than to the screen, so clicks from screens of different heights
   * land in the same place on the heatmap.
   */
  private recordClick(e: MouseEvent, target: HTMLElement): void {
    const anchor = clickAnchor(target);
    if (!anchor) return;
    const r = anchor.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    const hit = target.closest('a, button, input, select, textarea, label') ?? target;
    this.track('click', {
      a: anchor.key,
      rx: round((e.clientX - r.left) / r.width),
      ry: round((e.clientY - r.top) / r.height),
      label: this.label(hit),
      d: this.device(),
    });
  }

  private onScroll(win: Window): void {
    const max = this.doc.documentElement.scrollHeight - win.innerHeight;
    if (max <= 0) return;
    const pct = ((win.scrollY + 1) / max) * 100;
    for (const d of DEPTHS) {
      if (pct >= d && !this.reached.has(d)) {
        this.reached.add(d);
        this.track('scroll_depth', { depth: d });
      }
    }
  }

  /** utm_source if the link carries one, else the referring site, else "Direct". */
  private source(q: URLSearchParams): string {
    const utm = q.get('utm_source');
    if (utm) return utm.toLowerCase().slice(0, 40);
    const ref = this.doc.referrer;
    if (!ref) return 'Direct';
    try {
      const host = new URL(ref).hostname.replace(/^www\./, '').replace(/^l\./, '').replace(/^lm\./, '');
      if (host === this.doc.location.hostname) return 'Direct';
      if (/instagram/.test(host)) return 'instagram';
      if (/facebook|fb\./.test(host)) return 'facebook';
      if (/google\./.test(host)) return 'google';
      return host;
    } catch {
      return 'Direct';
    }
  }

  private device(): Device {
    const w = this.doc.defaultView?.innerWidth ?? 1200;
    return w < 768 ? 'mobile' : w < 1100 ? 'tablet' : 'desktop';
  }

  private isAdmin(path: string): boolean {
    return path.startsWith('/admin');
  }

  private optedOut(win: Window): boolean {
    const nav = win.navigator as Navigator & { globalPrivacyControl?: boolean };
    return nav.globalPrivacyControl === true || nav.doNotTrack === '1';
  }

  private readSession(win: Window): string {
    try {
      let s = win.sessionStorage.getItem(SESSION_KEY);
      if (!s) {
        s = Math.random().toString(36).slice(2, 12);
        win.sessionStorage.setItem(SESSION_KEY, s);
      }
      return s;
    } catch {
      return Math.random().toString(36).slice(2, 12);
    }
  }
}

/**
 * The part of the page an element belongs to, and a key that finds the same
 * part again in the heatmap preview: `h` header, `b` sticky bar, `f` footer,
 * `m<n>` the page's n-th top-level block (its sections, in order).
 */
export function clickAnchor(el: Element): { key: string; el: Element } | null {
  // the full-screen mobile menu is not on the page itself, so not on the heatmap
  if (el.closest('.menu')) return null;
  const header = el.closest('app-header');
  if (header) return { key: 'h', el: header.querySelector('.site-header') ?? header };
  const bar = el.closest('app-whatsapp-fab');
  if (bar) return { key: 'b', el: bar.querySelector('.bar') ?? bar };
  const footer = el.closest('app-footer');
  if (footer) return { key: 'f', el: footer.querySelector('footer') ?? footer };
  const main = el.closest('main');
  if (!main) return null;
  const page = main.querySelector(':scope > :not(router-outlet)');
  if (!page) return null;
  let block: Element | null = el;
  while (block && block.parentElement !== page) block = block.parentElement;
  if (!block) return null;
  const index = Array.from(page.children).indexOf(block);
  return { key: `m${index}`, el: block };
}

/** The element a heatmap key points to, in a rendered page. */
export function anchorElement(doc: Document, key: string): Element | null {
  if (key === 'h') return doc.querySelector('app-header .site-header');
  if (key === 'b') return doc.querySelector('app-whatsapp-fab .bar');
  if (key === 'f') return doc.querySelector('app-footer footer');
  const page = doc.querySelector('main > :not(router-outlet)');
  return page?.children.item(Number(key.slice(1))) ?? null;
}
