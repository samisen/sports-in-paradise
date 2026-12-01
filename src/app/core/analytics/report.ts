import { TOURS } from '../content/tours';
import { AnalyticsEvent } from './types';

export interface Row {
  label: string;
  value: number;
}

export interface PageRow {
  path: string;
  label: string;
  views: number;
  /** average visible time per view, ms */
  avgMs: number;
  /** share of views that scrolled to 75% */
  read: number;
}

export interface TourFunnel {
  label: string;
  visits: number;
  clicked: number;
  enquiries: number;
}

export interface PlaceRow {
  place: string;
  enquire: number;
  whatsapp: number;
  total: number;
}

export interface Visit {
  id: string;
  start: number;
  source: string;
  device: string;
  location: string;
  ms: number;
  pages: string[];
  outcome: 'enquiry' | 'whatsapp' | 'enquire-click' | 'none';
  events: AnalyticsEvent[];
}

export interface Report {
  visits: number;
  pageViews: number;
  pagesPerVisit: number;
  enquiries: number;
  whatsapp: number;
  /** visits that sent an enquiry or used WhatsApp, % */
  contactRate: number;
  /** visits that saw one page and did nothing else, % */
  bounceRate: number;
  /** average visible time per visit, ms */
  avgVisitMs: number;
  daily: { date: string; visits: number; pageViews: number }[];
  pages: PageRow[];
  tours: Row[];
  sources: Row[];
  devices: Row[];
  locations: Row[];
  funnel: Row[];
  scroll: Row[];
  enquiriesByTour: Row[];
  tourFunnels: TourFunnel[];
  places: PlaceRow[];
  journeys: Row[];
  visitList: Visit[];
  /** every click with a position, for the heatmap */
  clicks: AnalyticsEvent[];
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

/** "Europe/Istanbul" → "Turkey". Unlisted zones show their city. */
const ZONES: Record<string, string> = {
  'Europe/Istanbul': 'Turkey', 'Europe/London': 'United Kingdom', 'Europe/Dublin': 'Ireland', 'Europe/Berlin': 'Germany',
  'Europe/Paris': 'France', 'Europe/Amsterdam': 'Netherlands', 'Europe/Brussels': 'Belgium', 'Europe/Madrid': 'Spain',
  'Europe/Rome': 'Italy', 'Europe/Zurich': 'Switzerland', 'Europe/Vienna': 'Austria', 'Europe/Stockholm': 'Sweden',
  'Europe/Oslo': 'Norway', 'Europe/Copenhagen': 'Denmark', 'Europe/Helsinki': 'Finland', 'Europe/Lisbon': 'Portugal',
  'Europe/Athens': 'Greece', 'Europe/Warsaw': 'Poland', 'Europe/Moscow': 'Russia', 'Asia/Makassar': 'Indonesia (Bali)',
  'Asia/Jakarta': 'Indonesia', 'Asia/Singapore': 'Singapore', 'Asia/Dubai': 'United Arab Emirates', 'Asia/Qatar': 'Qatar',
  'Asia/Riyadh': 'Saudi Arabia', 'Asia/Tokyo': 'Japan', 'Asia/Seoul': 'South Korea', 'Asia/Shanghai': 'China',
  'Asia/Hong_Kong': 'Hong Kong', 'Asia/Kolkata': 'India', 'Asia/Calcutta': 'India', 'Asia/Bangkok': 'Thailand',
  'Asia/Kuala_Lumpur': 'Malaysia', 'Asia/Manila': 'Philippines', 'Pacific/Auckland': 'New Zealand',
  'America/New_York': 'United States', 'America/Chicago': 'United States', 'America/Denver': 'United States',
  'America/Los_Angeles': 'United States', 'America/Toronto': 'Canada', 'America/Vancouver': 'Canada',
  'America/Sao_Paulo': 'Brazil', 'America/Mexico_City': 'Mexico', 'Africa/Johannesburg': 'South Africa',
};

export function zoneLabel(tz: string | undefined): string {
  if (!tz) return 'Unknown';
  if (ZONES[tz]) return ZONES[tz];
  if (tz.startsWith('Australia/')) return 'Australia';
  return tz.split('/').pop()!.replace(/_/g, ' ');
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

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const ACTIONS = new Set(['enquire_click', 'whatsapp_click', 'email_click', 'enquiry_submit']);

/** Everything the dashboard shows, for the last `days` days up to `now`. */
export function summarize(all: AnalyticsEvent[], days: number, now = Date.now()): Report {
  const start = new Date(now - (days - 1) * DAY);
  start.setHours(0, 0, 0, 0);
  const events = all.filter((e) => e.t >= start.getTime() && e.t <= now);

  // ---- group by visit ----
  const bySession = new Map<string, AnalyticsEvent[]>();
  for (const e of events) {
    const list = bySession.get(e.s);
    if (list) list.push(e);
    else bySession.set(e.s, [e]);
  }

  const views = events.filter((e) => e.type === 'page_view');
  const sessionsWith = (pred: (e: AnalyticsEvent) => boolean) => new Set(events.filter(pred).map((e) => e.s));

  // ---- daily series, empty days kept ----
  const daily = new Map<string, { visits: Set<string>; pageViews: number }>();
  for (let i = 0; i < days; i++) daily.set(dayKey(start.getTime() + i * DAY + DAY / 2), { visits: new Set(), pageViews: 0 });
  for (const e of views) {
    const d = daily.get(dayKey(e.t));
    if (d) { d.visits.add(e.s); d.pageViews++; }
  }

  // ---- pages: views, time, reading ----
  const pageStats = new Map<string, { views: number; ms: number; read: number }>();
  const stat = (path: string) => {
    let s = pageStats.get(path);
    if (!s) pageStats.set(path, (s = { views: 0, ms: 0, read: 0 }));
    return s;
  };
  for (const e of events) {
    if (e.type === 'page_view') stat(e.path).views++;
    else if (e.type === 'page_time') stat(e.path).ms += Number(e.data?.['ms'] ?? 0);
    else if (e.type === 'scroll_depth' && e.data?.['depth'] === 75) stat(e.path).read++;
  }
  const pages: PageRow[] = [...pageStats.entries()]
    .filter(([, s]) => s.views)
    .map(([path, s]) => ({ path, label: pageName(path), views: s.views, avgMs: s.ms / s.views, read: pct(Math.min(s.read, s.views), s.views) }))
    .sort((a, b) => b.views - a.views);

  // ---- experiences ----
  const tours = TOURS.map((t) => ({ label: t.name, value: pageStats.get(`/tours/${t.id}`)?.views ?? 0 })).sort((a, b) => b.value - a.value);
  const enquiriesByTour = new Map<string, number>();
  for (const e of events) {
    if (e.type !== 'enquiry_submit') continue;
    const t = TOURS.find((x) => x.id === e.data?.['tour']);
    bump(enquiriesByTour, t?.name ?? 'Not sure yet');
  }
  const tourFunnels: TourFunnel[] = TOURS.map((t) => {
    const path = `/tours/${t.id}`;
    return {
      label: t.name,
      visits: sessionsWith((e) => e.type === 'page_view' && e.path === path).size,
      clicked: sessionsWith((e) => (e.type === 'enquire_click' || e.type === 'whatsapp_click') && e.path === path).size,
      enquiries: events.filter((e) => e.type === 'enquiry_submit' && e.data?.['tour'] === t.id).length,
    };
  });

  // ---- where the buttons that work are ----
  const places = new Map<string, PlaceRow>();
  for (const e of events) {
    if (e.type !== 'enquire_click' && e.type !== 'whatsapp_click') continue;
    const place = String(e.data?.['place'] ?? 'Page');
    const row = places.get(place) ?? { place, enquire: 0, whatsapp: 0, total: 0 };
    if (e.type === 'enquire_click') row.enquire++;
    else row.whatsapp++;
    row.total++;
    places.set(place, row);
  }

  // ---- audience ----
  const sources = new Map<string, number>();
  const devices = new Map<string, number>([['mobile', 0], ['desktop', 0], ['tablet', 0]]);
  const locations = new Map<string, number>();
  for (const e of views) {
    if (e.source) bump(sources, e.source);
    if (e.device) bump(devices, e.device);
    if (e.source) bump(locations, zoneLabel(e.tz));
  }

  // ---- visits: duration, bounce, journeys ----
  let totalMs = 0;
  let bounced = 0;
  const journeys = new Map<string, number>();
  const visitList: Visit[] = [];
  for (const [id, list] of bySession) {
    const pv = list.filter((e) => e.type === 'page_view');
    if (!pv.length) continue;
    const ms = list.filter((e) => e.type === 'page_time').reduce((a, e) => a + Number(e.data?.['ms'] ?? 0), 0);
    totalMs += ms;
    if (pv.length === 1 && !list.some((e) => ACTIONS.has(e.type))) bounced++;

    const steps = pv.map((e) => pageName(e.path)).filter((p, i, arr) => p !== arr[i - 1]);
    const sent = list.some((e) => e.type === 'enquiry_submit');
    const wa = list.some((e) => e.type === 'whatsapp_click');
    const path = steps.slice(0, 4).join(' → ') + (steps.length > 4 ? ' → …' : '') + (sent ? ' ✓' : '');
    bump(journeys, path);

    const first = pv[0];
    visitList.push({
      id,
      start: first.t,
      source: first.source ?? 'Direct',
      device: first.device ?? '',
      location: zoneLabel(first.tz),
      ms,
      pages: steps,
      outcome: sent ? 'enquiry' : wa ? 'whatsapp' : list.some((e) => e.type === 'enquire_click') ? 'enquire-click' : 'none',
      events: list.filter((e) => e.type !== 'scroll_depth' && e.type !== 'click' && e.type !== 'page_time'),
    });
  }
  visitList.sort((a, b) => b.start - a.start);

  const visits = bySession.size;
  const enquiries = events.filter((e) => e.type === 'enquiry_submit').length;
  const contacted = sessionsWith((e) => e.type === 'enquiry_submit' || e.type === 'whatsapp_click');

  return {
    visits,
    pageViews: views.length,
    pagesPerVisit: visits ? Math.round((views.length / visits) * 10) / 10 : 0,
    enquiries,
    whatsapp: events.filter((e) => e.type === 'whatsapp_click').length,
    contactRate: pct(contacted.size, visits),
    bounceRate: pct(bounced, visits),
    avgVisitMs: visits ? totalMs / visits : 0,
    daily: [...daily.entries()].map(([date, d]) => ({ date, visits: d.visits.size, pageViews: d.pageViews })),
    pages,
    tours,
    sources: top(sources, 6),
    devices: [...devices.entries()].map(([label, value]) => ({ label, value })),
    locations: top(locations, 8),
    funnel: [
      { label: 'Visited', value: visits },
      { label: 'Viewed an experience', value: sessionsWith((e) => e.type === 'page_view' && e.path.startsWith('/tours/')).size },
      { label: 'Clicked Enquire or WhatsApp', value: sessionsWith((e) => e.type === 'enquire_click' || e.type === 'whatsapp_click').size },
      { label: 'Sent an enquiry', value: sessionsWith((e) => e.type === 'enquiry_submit').size },
    ],
    scroll: [25, 50, 75, 100].map((d) => ({
      label: `${d}%`,
      value: views.length ? Math.round((events.filter((e) => e.type === 'scroll_depth' && e.data?.['depth'] === d).length / views.length) * 100) : 0,
    })),
    enquiriesByTour: top(enquiriesByTour, 8),
    tourFunnels,
    places: [...places.values()].sort((a, b) => b.total - a.total),
    journeys: top(journeys, 10),
    visitList: visitList.slice(0, 40),
    clicks: events.filter((e) => e.type === 'click'),
    recent: events.filter((e) => ACTIONS.has(e.type) || (e.type === 'page_view' && e.source)).slice(-12).reverse(),
  };
}

/** "3m 05s", "42s". */
export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}
