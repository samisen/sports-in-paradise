import { Injectable, inject, signal } from '@angular/core';
import { clone, getPath, same, setPath } from './paths';
import { SECTIONS, sectionById } from './registry';
import { CONTENT_REPOSITORY } from './repository';
import { ContentOverrides, ContentSection, EMPTY_OVERRIDES, SectionValues } from './types';

/**
 * Applies the admin panel's edits to the site.
 *
 * At start-up it records the defaults (the values in the content files),
 * loads the saved overrides and writes them onto the content objects. The
 * admin editor reads and saves through it.
 */
@Injectable({ providedIn: 'root' })
export class ContentService {
  private readonly repo = inject(CONTENT_REPOSITORY);
  private readonly defaults = new Map<string, SectionValues>();
  private overrides: ContentOverrides = EMPTY_OVERRIDES;

  readonly sections = SECTIONS;
  readonly storeLabel = this.repo.label;
  readonly shared = this.repo.shared;
  /** Bumped on every save, so admin views can refresh. */
  readonly version = signal(0);
  readonly updatedAt = signal('');

  async init(): Promise<void> {
    for (const s of SECTIONS) this.defaults.set(s.id, this.read(s));
    this.overrides = await this.repo.load();
    this.updatedAt.set(this.overrides.updatedAt);
    for (const [id, values] of Object.entries(this.overrides.sections)) {
      const s = sectionById(id);
      if (s) this.write(s, values);
    }
  }

  /** The values as the site shows them now. */
  values(id: string): SectionValues {
    const s = sectionById(id);
    return s ? this.read(s) : {};
  }

  defaultValues(id: string): SectionValues {
    return clone(this.defaults.get(id) ?? {});
  }

  /** Field keys that differ from the defaults. */
  changedKeys(id: string): string[] {
    return Object.keys(this.overrides.sections[id] ?? {});
  }

  async save(id: string, values: SectionValues): Promise<void> {
    const s = sectionById(id);
    if (!s) return;
    const defaults = this.defaults.get(id) ?? {};
    const diff: SectionValues = {};
    for (const f of s.fields) {
      if (!same(values[f.key], defaults[f.key])) diff[f.key] = clone(values[f.key]);
    }
    const sections = { ...this.overrides.sections };
    if (Object.keys(diff).length) sections[id] = diff;
    else delete sections[id];
    await this.persist(sections);
    this.write(s, { ...defaults, ...diff });
  }

  async reset(id: string): Promise<void> {
    const s = sectionById(id);
    if (!s) return;
    const sections = { ...this.overrides.sections };
    delete sections[id];
    await this.persist(sections);
    this.write(s, this.defaults.get(id) ?? {});
  }

  /** Every saved change as JSON, to move between browsers or into Supabase. */
  exportJson(): string {
    return JSON.stringify(this.overrides, null, 2);
  }

  async importJson(text: string): Promise<void> {
    const data = JSON.parse(text) as ContentOverrides;
    if (data?.version !== 1 || typeof data.sections !== 'object') throw new Error('This is not a Sports in Paradise content file.');
    for (const s of SECTIONS) this.write(s, this.defaults.get(s.id) ?? {});
    await this.persist(data.sections);
    for (const [id, values] of Object.entries(data.sections)) {
      const s = sectionById(id);
      if (s) this.write(s, values);
    }
  }

  private async persist(sections: ContentOverrides['sections']): Promise<void> {
    const next: ContentOverrides = { version: 1, updatedAt: new Date().toISOString(), sections };
    await this.repo.save(next);
    this.overrides = next;
    this.updatedAt.set(next.updatedAt);
    this.version.update((v) => v + 1);
  }

  private read(s: ContentSection): SectionValues {
    return Object.fromEntries(s.fields.map((f) => [f.key, clone(getPath(s.root, f.key))]));
  }

  private write(s: ContentSection, values: SectionValues): void {
    for (const f of s.fields) {
      if (f.key in values) setPath(s.root, f.key, values[f.key]);
    }
    s.afterWrite?.();
  }
}
