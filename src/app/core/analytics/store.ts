import { InjectionToken } from '@angular/core';
import { rest, supabaseEnabled } from '../backend/supabase';
import { AnalyticsEvent } from './types';

/** Where events go, and where the dashboard reads them from. */
export interface AnalyticsStore {
  readonly label: string;
  /** True when the dashboard sees every visitor, not just this browser. */
  readonly shared: boolean;
  record(events: AnalyticsEvent[]): Promise<void>;
  /** Events at or after `since` (ms). */
  list(since: number): Promise<AnalyticsEvent[]>;
  clear?(): Promise<void>;
}

const LOCAL_KEY = 'sip-stats';
/** Enough for weeks of one person's browsing, small enough for localStorage. */
const LOCAL_CAP = 8000;

/**
 * Keeps events in this browser. Until Supabase is connected the dashboard can
 * only show what happened in the browser it is opened in, which is enough to
 * check that tracking works.
 */
export class LocalAnalyticsStore implements AnalyticsStore {
  readonly label = 'This browser only';
  readonly shared = false;

  async record(events: AnalyticsEvent[]): Promise<void> {
    const all = [...this.read(), ...events].slice(-LOCAL_CAP);
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); } catch { /* full or blocked */ }
  }

  async list(since: number): Promise<AnalyticsEvent[]> {
    return this.read().filter((e) => e.t >= since);
  }

  async clear(): Promise<void> {
    try { localStorage.removeItem(LOCAL_KEY); } catch { /* blocked */ }
  }

  private read(): AnalyticsEvent[] {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as AnalyticsEvent[]; } catch { return []; }
  }
}

/**
 * The `analytics_events` table (see docs/supabase.sql). Anyone may insert;
 * only signed-in admins may read.
 */
export class SupabaseAnalyticsStore implements AnalyticsStore {
  readonly label = 'All visitors (Supabase)';
  readonly shared = true;

  async record(events: AnalyticsEvent[]): Promise<void> {
    await rest('analytics_events', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(events.map((e) => ({
        at: new Date(e.t).toISOString(), type: e.type, session: e.s, path: e.path,
        source: e.source ?? null, device: e.device ?? null, tz: e.tz ?? null, data: e.data ?? null,
      }))),
    });
  }

  async list(since: number): Promise<AnalyticsEvent[]> {
    type Row = { at: string; type: AnalyticsEvent['type']; session: string; path: string; source: string | null; device: AnalyticsEvent['device'] | null; tz: string | null; data: AnalyticsEvent['data'] | null };
    const rows = await rest<Row[]>(
      `analytics_events?select=at,type,session,path,source,device,tz,data&at=gte.${new Date(since).toISOString()}&order=at.asc&limit=50000`,
    );
    return rows.map((r) => ({
      t: Date.parse(r.at), type: r.type, s: r.session, path: r.path,
      source: r.source ?? undefined, device: r.device ?? undefined, tz: r.tz ?? undefined, data: r.data ?? undefined,
    }));
  }
}

export const ANALYTICS_STORE = new InjectionToken<AnalyticsStore>('AnalyticsStore', {
  providedIn: 'root',
  factory: () => (supabaseEnabled() ? new SupabaseAnalyticsStore() : new LocalAnalyticsStore()),
});
