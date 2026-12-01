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
      let path = pick([['/', 70], ...tourPaths] as [string, number][]);
      out.push({ t, type: 'page_view', s, path, source, device });

      const pages = 1 + Math.floor(rnd() * 4);
      for (let p = 0; p < pages; p++) {
        for (const depth of [25, 50, 75, 100]) {
          if (rnd() < 0.82 - depth / 140) out.push({ t: t + depth * 400, type: 'scroll_depth', s, path, data: { depth } });
        }
        if (p === pages - 1) break;
        t += 20_000 + rnd() * 90_000;
        path = pick([...tourPaths, ['/how-it-works', 2], ['/about', 2], ['/faq', 1], ['/wellness', 1]] as [string, number][]);
        out.push({ t, type: 'page_view', s, path });
      }

      const onTour = path.startsWith('/tours/');
      if (rnd() < (onTour ? 0.12 : 0.04)) {
        t += 15_000;
        if (rnd() < 0.45) {
          out.push({ t, type: 'whatsapp_click', s, path, data: { label: 'WhatsApp' } });
        } else {
          out.push({ t, type: 'enquire_click', s, path, data: { label: 'Enquire' } });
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
