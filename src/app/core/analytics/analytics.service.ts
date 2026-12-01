import { DOCUMENT, Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { ANALYTICS_STORE } from './store';
import { AnalyticsEvent, Device, EventType } from './types';

const SESSION_KEY = 'sip-visit';
const DEPTHS = [25, 50, 75, 100];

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

  /** Starts listening. Called once, from the app shell. */
  start(): void {
    const win = this.doc.defaultView;
    if (this.started || !win || this.optedOut(win)) return;
    this.started = true;
    this.session = this.readSession(win);

    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.onPage(e.urlAfterRedirects));

    this.doc.addEventListener('click', (e) => this.onClick(e), { capture: true });
    win.addEventListener('scroll', () => this.onScroll(win), { passive: true });
    this.doc.addEventListener('visibilitychange', () => {
      if (this.doc.visibilityState === 'hidden') void this.flush();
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

  private onPage(url: string): void {
    const [path, query = ''] = url.split('#')[0].split('?');
    this.path = path || '/';
    this.reached.clear();
    if (this.isAdmin(this.path)) return;

    const ev: AnalyticsEvent = { t: Date.now(), type: 'page_view', s: this.session, path: this.path };
    if (this.firstView) {
      this.firstView = false;
      ev.source = this.source(new URLSearchParams(query));
      ev.device = this.device();
    }
    this.queue.push(ev);
  }

  private onClick(e: Event): void {
    const a = (e.target as HTMLElement | null)?.closest('a');
    const href = a?.getAttribute('href') ?? '';
    if (!a) return;
    const label = (a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (/wa\.me|whatsapp/i.test(href)) this.track('whatsapp_click', { label });
    else if (href.startsWith('mailto:')) this.track('email_click', { label });
    else if (/\/enquire/.test(href)) this.track('enquire_click', { label });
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
