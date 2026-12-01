import { TOURS } from '../content/tours';
import { AnalyticsEvent, Device } from './types';

/**
 * Made-up visits for demonstrating the dashboard before real traffic exists.
 * The dashboard labels them as sample data wherever they are shown; they are
 * generated in memory and never stored.
 */
export function sampleEvents(days = 90, now = Date.now()): AnalyticsEvent[] {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T>(items: [T, number][]): T => {
    let r = rnd() * items.reduce((a, [, w]) => a + w, 0);
    for (const [v, w] of items) if ((r -= w) <= 0) return v;
    return items[0][0];
  };

  const out: AnalyticsEvent[] = [];
  const tourPaths = TOURS.map((t, i): [string, number] => [`/tours/${t.id}`, [5, 3, 2, 3, 2][i] ?? 1]);

  for (let d = days - 1; d >= 0; d--) {
    const dayStart = now - d * 86_400_000;
    const growth = 1 + (days - d) / days;
    const weekend = new Date(dayStart).getDay() % 6 === 0 ? 1.3 : 1;
    const count = Math.round((14 + rnd() * 10) * growth * weekend);

    for (let v = 0; v < count; v++) {
      const s = `sample-${d}-${v}`;
      let t = dayStart - rnd() * 80_000_000;
      const device = pick<Device>([['mobile', 68], ['desktop', 27], ['tablet', 5]]);
      const source = pick([['instagram', 46], ['Direct', 24], ['google', 18], ['facebook', 7], ['padel-club-newsletter', 5]]);
      const tz = pick([
        ['Australia/Sydney', 22], ['Europe/London', 16], ['Europe/Berlin', 11], ['Europe/Istanbul', 10], ['Asia/Singapore', 8],
        ['Europe/Amsterdam', 7], ['Asia/Dubai', 6], ['Asia/Makassar', 6], ['Europe/Paris', 5], ['America/New_York', 4], ['Pacific/Auckland', 5],
      ]);
      let path = pick([['/', 70], ...tourPaths] as [string, number][]);
      out.push({ t, type: 'page_view', s, path, source, device, tz });
      const stay = () => Math.round((path.startsWith('/tours/') ? 50_000 : 25_000) + rnd() * 120_000);

      const pages = 1 + Math.floor(rnd() * 4);
      for (let p = 0; p < pages; p++) {
        for (const depth of [25, 50, 75, 100]) {
          if (rnd() < 0.82 - depth / 140) out.push({ t: t + depth * 400, type: 'scroll_depth', s, path, data: { depth } });
        }
        const ms = stay();
        out.push({ t: t + ms, type: 'page_time', s, path, data: { ms } });
        if (p === pages - 1 || (pages === 1 && rnd() < 0.5)) break;
        t += ms + 2_000;
        path = pick([...tourPaths, ['/how-it-works', 2], ['/about', 2], ['/faq', 1], ['/wellness', 1]] as [string, number][]);
        out.push({ t, type: 'page_view', s, path });
      }

      const onTour = path.startsWith('/tours/');
      if (rnd() < (onTour ? 0.12 : 0.04)) {
        t += 15_000;
        const place = pick(device === 'mobile'
          ? [['Sticky button', 55], ['Closing section', 20], ['Tour facts bar', onTour ? 20 : 0], ['Hero', 5]]
          : [['Header', 30], ['Tour facts bar', onTour ? 30 : 0], ['Closing section', 25], ['Hero', 10], ['Sticky button', 5]]);
        if (rnd() < 0.45) {
          out.push({ t, type: 'whatsapp_click', s, path, data: { label: 'WhatsApp', place } });
        } else {
          out.push({ t, type: 'enquire_click', s, path, data: { label: 'Enquire', place } });
          if (rnd() < 0.4) {
            out.push({ t: t + 5_000, type: 'page_view', s, path: '/enquire' });
            out.push({ t: t + 90_000, type: 'enquiry_submit', s, path: '/enquire', data: { mode: 'general', tour: onTour ? path.slice(7) : 'unsure' } });
          }
        }
      }
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
