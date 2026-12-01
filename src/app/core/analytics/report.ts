import { TOURS } from '../content/tours';
import { AnalyticsEvent } from './types';

export interface Row {
  label: string;
  value: number;
}

export interface Report {
  visits: number;
  pageViews: number;
  pagesPerVisit: number;
  enquiries: number;
  whatsapp: number;
  /** visits that sent an enquiry or used WhatsApp */
  contactRate: number;
  /** one entry per day of the range, oldest first */
  daily: { date: string; visits: number; pageViews: number }[];
  pages: Row[];
  tours: Row[];
  sources: Row[];
  devices: Row[];
  /** visits that reached each step */
  funnel: Row[];
  /** share of page views that reached 25, 50, 75 and 100% */
  scroll: Row[];
  recent: AnalyticsEvent[];
}

const PAGE_NAMES: Record<string, string> = {
  '/': 'Home',
  '/tours': 'All experiences',
  '/enquire': 'Enquire',
  '/wellness': 'Wellness',
  '/how-it-works': 'How it works',
  '/about': 'Our story',
  '/faq': 'FAQ',
  '/departures': 'Departures',
  '/plan-your-group-trip': 'Group trips',
  '/where-we-stay': 'Where we stay',
  '/journal': 'Journal',
};

export function pageName(path: string): string {
  const tour = TOURS.find((t) => path === `/tours/${t.id}`);
  return tour?.name ?? PAGE_NAMES[path] ?? path;
}

const DAY = 86_400_000;

export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function top(counts: Map<string, number>, n = 8): Row[] {
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, value]) => ({ label, value }));
}

function bump(m: Map<string, number>, k: string, by = 1): void {
  m.set(k, (m.get(k) ?? 0) + by);
}

/** Everything the dashboard shows, for the last `days` days up to `now`. */
export function summarize(all: AnalyticsEvent[], days: number, now = Date.now()): Report {
  const start = new Date(now - (days - 1) * DAY);
  start.setHours(0, 0, 0, 0);
  const events = all.filter((e) => e.t >= start.getTime() && e.t <= now);

  const views = events.filter((e) => e.type === 'page_view');
  const visits = new Set(events.map((e) => e.s));
  const sessionsWith = (pred: (e: AnalyticsEvent) => boolean) => new Set(events.filter(pred).map((e) => e.s));

  // daily series, with empty days kept so the chart has no gaps
  const daily = new Map<string, { visits: Set<string>; pageViews: number }>();
  for (let i = 0; i < days; i++) daily.set(dayKey(start.getTime() + i * DAY + DAY / 2), { visits: new Set(), pageViews: 0 });
  for (const e of views) {
    const d = daily.get(dayKey(e.t));
    if (d) { d.visits.add(e.s); d.pageViews++; }
  }

  const pages = new Map<string, number>();
  const tours = new Map<string, number>(TOURS.map((t) => [t.name, 0]));
  for (const e of views) {
    bump(pages, pageName(e.path));
    const t = TOURS.find((x) => e.path === `/tours/${x.id}`);
    if (t) bump(tours, t.name);
  }
  const sources = new Map<string, number>();
  const devices = new Map<string, number>([['mobile', 0], ['desktop', 0], ['tablet', 0]]);
  for (const e of views) {
    if (e.source) bump(sources, e.source);
    if (e.device) bump(devices, e.device);
  }

  const enquiries = events.filter((e) => e.type === 'enquiry_submit').length;
  const whatsapp = events.filter((e) => e.type === 'whatsapp_click').length;
  const contacted = sessionsWith((e) => e.type === 'enquiry_submit' || e.type === 'whatsapp_click');

  const funnel: Row[] = [
    { label: 'Visited', value: visits.size },
    { label: 'Viewed an experience', value: sessionsWith((e) => e.type === 'page_view' && e.path.startsWith('/tours/')).size },
    { label: 'Clicked Enquire or WhatsApp', value: sessionsWith((e) => e.type === 'enquire_click' || e.type === 'whatsapp_click').size },
    { label: 'Sent an enquiry', value: sessionsWith((e) => e.type === 'enquiry_submit').size },
  ];

  const scroll = [25, 50, 75, 100].map((d) => ({
    label: `${d}%`,
    value: views.length ? Math.round((events.filter((e) => e.type === 'scroll_depth' && e.data?.['depth'] === d).length / views.length) * 100) : 0,
  }));

  return {
    visits: visits.size,
    pageViews: views.length,
    pagesPerVisit: visits.size ? Math.round((views.length / visits.size) * 10) / 10 : 0,
    enquiries,
    whatsapp,
    contactRate: visits.size ? Math.round((contacted.size / visits.size) * 1000) / 10 : 0,
    daily: [...daily.entries()].map(([date, d]) => ({ date, visits: d.visits.size, pageViews: d.pageViews })),
    pages: top(pages),
    tours: [...tours.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })),
    sources: top(sources, 6),
    devices: [...devices.entries()].map(([label, value]) => ({ label, value })),
    funnel,
    scroll,
    recent: events.filter((e) => e.type !== 'scroll_depth').slice(-12).reverse(),
  };
}
