import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { ContentService } from '../../core/cms/content.service';
import { clone, same } from '../../core/cms/paths';
import { sectionById } from '../../core/cms/registry';
import { Field, SectionValues } from '../../core/cms/types';
import { Photo } from '../../core/media';
import { PhotoFieldComponent } from './photo-field';

type Item = Record<string, unknown>;

/** Edits one section. The form is built from the section's field list. */
@Component({
  selector: 'app-admin-editor',
  imports: [RouterLink, NzIconModule, PhotoFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'warn($event)' },
  template: `
    @if (def(); as s) {
      <header class="page-head">
        <div>
          <a class="back" routerLink="/admin/content"><nz-icon nzType="arrow-left" /> Content</a>
          <h1>{{ s.title }}</h1>
          <p>{{ s.description }}</p>
        </div>
        <div class="head-actions">
          <a class="btn" [routerLink]="s.preview" target="_blank"><nz-icon nzType="eye" /> View on site</a>
          @if (changed().size) { <button class="btn" type="button" (click)="reset()">Reset to default</button> }
        </div>
      </header>

      <form class="fields" (submit)="$event.preventDefault(); save()">
        @for (f of s.fields; track f.key) {
          <div class="field" [class.is-changed]="changed().has(f.key)">
            <div class="field-head">
              <label [attr.for]="'f-' + f.key">{{ f.label }}</label>
              @if (changed().has(f.key)) { <span class="tag tag-green">Edited</span> }
            </div>
            @if (f.help) { <p class="help">{{ f.help }}</p> }

            @switch (f.type) {
              @case ('textarea') {
                <textarea [id]="'f-' + f.key" rows="4" [value]="str(f.key)" (input)="set(f.key, val($event))"></textarea>
              }
              @case ('number') {
                <input [id]="'f-' + f.key" type="number" [value]="str(f.key)" (input)="set(f.key, num($event))" />
              }
              @case ('select') {
                <select [id]="'f-' + f.key" (change)="set(f.key, val($event))">
                  @for (o of f.options; track o.value) { <option [value]="o.value" [selected]="o.value === str(f.key)">{{ o.label }}</option> }
                </select>
              }
              @case ('lines') {
                <div class="rows">
                  @for (line of arr(f.key); track $index; let i = $index, first = $first, last = $last) {
                    <div class="row">
                      <textarea rows="2" [value]="line" (input)="setAt(f.key, i, val($event))" [attr.aria-label]="f.label + ' ' + (i + 1)"></textarea>
                      <span class="row-tools">
                        <button type="button" (click)="move(f.key, i, -1)" [disabled]="first" aria-label="Move up"><nz-icon nzType="up" /></button>
                        <button type="button" (click)="move(f.key, i, 1)" [disabled]="last" aria-label="Move down"><nz-icon nzType="down" /></button>
                        <button type="button" (click)="removeAt(f.key, i)" aria-label="Remove"><nz-icon nzType="close" /></button>
                      </span>
                    </div>
                  }
                  <button class="btn btn-sm" type="button" (click)="add(f.key, '')"><nz-icon nzType="plus" /> Add a row</button>
                </div>
              }
              @case ('list') {
                <div class="items">
                  @for (it of items(f.key); track $index; let i = $index, first = $first, last = $last) {
                    <div class="item">
                      <div class="item-head">
                        <span>{{ f.itemLabel }} {{ i + 1 }}</span>
                        <span class="row-tools">
                          <button type="button" (click)="move(f.key, i, -1)" [disabled]="first" aria-label="Move up"><nz-icon nzType="up" /></button>
                          <button type="button" (click)="move(f.key, i, 1)" [disabled]="last" aria-label="Move down"><nz-icon nzType="down" /></button>
                          <button type="button" (click)="removeAt(f.key, i)" aria-label="Remove"><nz-icon nzType="close" /></button>
                        </span>
                      </div>
                      <div class="item-fields">
                        @for (sub of f.item; track sub.key) {
                          <label [class.wide]="sub.type === 'textarea'">{{ sub.label }}
                            @switch (sub.type) {
                              @case ('textarea') { <textarea rows="3" [value]="cell(it, sub.key)" (input)="setItem(f.key, i, sub.key, val($event))"></textarea> }
                              @case ('select') {
                                <select (change)="setItem(f.key, i, sub.key, val($event))">
                                  @for (o of sub.options; track o.value) { <option [value]="o.value" [selected]="o.value === cell(it, sub.key)">{{ o.label }}</option> }
                                </select>
                              }
                              @default { <input type="text" [value]="cell(it, sub.key)" (input)="setItem(f.key, i, sub.key, val($event))" /> }
                            }
                          </label>
                        }
                      </div>
                    </div>
                  }
                  <button class="btn btn-sm" type="button" (click)="add(f.key, blank(f))"><nz-icon nzType="plus" /> Add {{ (f.itemLabel ?? 'item').toLowerCase() }}</button>
                </div>
              }
              @case ('photo') {
                <app-photo-field [photo]="photo(f.key)" (photoChange)="set(f.key, $event)" />
              }
              @case ('photos') {
                <div class="items">
                  @for (p of photos(f.key); track $index; let i = $index, first = $first, last = $last) {
                    <div class="item">
                      <div class="item-head">
                        <span>Photo {{ i + 1 }}</span>
                        <span class="row-tools">
                          <button type="button" (click)="move(f.key, i, -1)" [disabled]="first" aria-label="Move up"><nz-icon nzType="up" /></button>
                          <button type="button" (click)="move(f.key, i, 1)" [disabled]="last" aria-label="Move down"><nz-icon nzType="down" /></button>
                          <button type="button" (click)="removeAt(f.key, i)" aria-label="Remove"><nz-icon nzType="close" /></button>
                        </span>
                      </div>
                      <app-photo-field [photo]="p" (photoChange)="setAt(f.key, i, $event)" />
                    </div>
                  }
                  <button class="btn btn-sm" type="button" (click)="add(f.key, blankPhoto())"><nz-icon nzType="plus" /> Add a photo</button>
                </div>
              }
              @default {
                <input [id]="'f-' + f.key" [type]="f.type === 'url' ? 'url' : 'text'" [value]="str(f.key)" (input)="set(f.key, val($event))" />
              }
            }
          </div>
        }

        <div class="savebar" [class.is-dirty]="dirty()">
          <span class="save-state">
            @switch (status()) {
              @case ('saving') { Saving… }
              @case ('error') { <span class="error">Could not save: {{ error() }}</span> }
              @default {
                @if (dirty()) { Unsaved changes } @else if (status() === 'saved') { <nz-icon nzType="check" /> Saved to {{ content.storeLabel.toLowerCase() }} } @else { No changes }
              }
            }
          </span>
          <button class="btn" type="button" (click)="discard()" [disabled]="!dirty()">Discard</button>
          <button class="btn btn-primary" type="submit" [disabled]="!dirty() || status() === 'saving'">Save</button>
        </div>
      </form>
    } @else {
      <p>This section does not exist. <a routerLink="/admin/content">Back to content</a></p>
    }
  `,
})
export class AdminEditor {
  /** From the route, /admin/content/:section */
  readonly section = input.required<string>();
  readonly content = inject(ContentService);

  readonly def = computed(() => sectionById(this.section()));
  readonly draft = signal<SectionValues>({});
  private readonly saved = signal<SectionValues>({});
  readonly status = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  readonly error = signal('');

  readonly dirty = computed(() => !same(this.draft(), this.saved()));
  readonly changed = computed(() => {
    this.content.version();
    return new Set(this.content.changedKeys(this.section()));
  });

  constructor() {
    effect(() => {
      const id = this.section();
      untracked(() => this.load(id));
    });
  }

  // ---- reading the draft, typed for the template ----
  str(key: string): string { const v = this.draft()[key]; return v == null ? '' : String(v); }
  arr(key: string): string[] { return (this.draft()[key] as string[]) ?? []; }
  items(key: string): Item[] { return (this.draft()[key] as Item[]) ?? []; }
  cell(it: Item, key: string): string { const v = it[key]; return v == null ? '' : String(v); }
  photo(key: string): Photo | null { return (this.draft()[key] as Photo) ?? null; }
  photos(key: string): Photo[] { return (this.draft()[key] as Photo[]) ?? []; }
  val(e: Event): string { return (e.target as HTMLInputElement).value; }
  num(e: Event): number { return Number((e.target as HTMLInputElement).value) || 0; }

  // ---- changing it ----
  set(key: string, value: unknown): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
    this.status.set('idle');
  }
  private list(key: string): unknown[] { return [...((this.draft()[key] as unknown[]) ?? [])]; }
  setAt(key: string, i: number, value: unknown): void { const l = this.list(key); l[i] = value; this.set(key, l); }
  setItem(key: string, i: number, field: string, value: unknown): void {
    const l = this.list(key) as Item[];
    l[i] = { ...l[i], [field]: value };
    this.set(key, l);
  }
  add(key: string, value: unknown): void { this.set(key, [...this.list(key), value]); }
  removeAt(key: string, i: number): void { const l = this.list(key); l.splice(i, 1); this.set(key, l); }
  move(key: string, i: number, by: number): void {
    const l = this.list(key);
    const j = i + by;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    this.set(key, l);
  }
  blank(f: Field): Item {
    return Object.fromEntries((f.item ?? []).map((s) => [s.key, s.type === 'select' ? s.options?.[0]?.value ?? '' : '']));
  }
  blankPhoto(): Photo { return { id: '', w: 1600, h: 1067, by: '', alt: '' }; }

  // ---- saving ----
  async save(): Promise<void> {
    this.status.set('saving');
    try {
      await this.content.save(this.section(), this.draft());
      this.saved.set(clone(this.draft()));
      this.status.set('saved');
    } catch (e) {
      this.error.set((e as Error).message);
      this.status.set('error');
    }
  }

  discard(): void {
    this.draft.set(clone(this.saved()));
    this.status.set('idle');
  }

  async reset(): Promise<void> {
    if (!confirm('Put every field in this section back to the original text and photos?')) return;
    await this.content.reset(this.section());
    this.load(this.section());
  }

  warn(e: BeforeUnloadEvent): void {
    if (this.dirty()) e.preventDefault();
  }

  private load(id: string): void {
    const v = this.content.values(id);
    this.saved.set(clone(v));
    this.draft.set(clone(v));
    this.status.set('idle');
  }
}
