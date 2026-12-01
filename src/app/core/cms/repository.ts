import { InjectionToken } from '@angular/core';
import { rest, supabaseEnabled } from '../backend/supabase';
import { ContentOverrides, EMPTY_OVERRIDES } from './types';

/** Where content overrides are kept. Swap the implementation, not the callers. */
export interface ContentRepository {
  /** Shown in the admin panel, so the team knows who will see a change. */
  readonly label: string;
  /** True when saved changes reach every visitor, not just this browser. */
  readonly shared: boolean;
  load(): Promise<ContentOverrides>;
  save(overrides: ContentOverrides): Promise<void>;
}

const LOCAL_KEY = 'sip-cms';

/** Keeps changes in this browser only: a preview until Supabase is connected. */
export class LocalContentRepository implements ContentRepository {
  readonly label = 'This browser only';
  readonly shared = false;

  async load(): Promise<ContentOverrides> {
    try {
      const v = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null') as ContentOverrides | null;
      return v?.version === 1 ? v : EMPTY_OVERRIDES;
    } catch {
      return EMPTY_OVERRIDES;
    }
  }

  async save(overrides: ContentOverrides): Promise<void> {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(overrides));
  }
}

/**
 * One row, id "live", in the `site_content` table (see docs/supabase.sql).
 * Everyone may read it; only signed-in admins may write it.
 */
export class SupabaseContentRepository implements ContentRepository {
  readonly label = 'Live site (Supabase)';
  readonly shared = true;

  async load(): Promise<ContentOverrides> {
    try {
      const rows = await rest<{ data: ContentOverrides }[]>('site_content?id=eq.live&select=data');
      return rows[0]?.data?.version === 1 ? rows[0].data : EMPTY_OVERRIDES;
    } catch {
      // the site must still render from its defaults if Supabase is down
      return EMPTY_OVERRIDES;
    }
  }

  async save(overrides: ContentOverrides): Promise<void> {
    await rest('site_content', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 'live', data: overrides, updated_at: overrides.updatedAt }),
    });
  }
}

export const CONTENT_REPOSITORY = new InjectionToken<ContentRepository>('ContentRepository', {
  providedIn: 'root',
  factory: () => (supabaseEnabled() ? new SupabaseContentRepository() : new LocalContentRepository()),
});
