import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { supabaseEnabled, uploadPhoto } from '../../core/backend/supabase';
import { PHOTOS, Photo } from '../../core/media';

/** Every photo already on the site, for the "choose from library" grid. */
const LIBRARY: Photo[] = Object.values(PHOTOS).flatMap((set) => Object.values(set) as Photo[]);

export function thumb(p: Photo | null | undefined, w = 320): string {
  if (!p?.id) return '';
  return /^https?:\/\//.test(p.id) ? p.id : `https://images.unsplash.com/${p.id}?auto=format&fit=crop&w=${w}&q=60`;
}

/**
 * One photograph: a preview, its address, its description and credit, and
 * three ways to replace it — pick one from the library, paste an address, or
 * (once Supabase is connected) upload a file.
 */
@Component({
  selector: 'app-photo-field',
  imports: [NzIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = photo();
    <div class="photo-field">
      <span class="pf-thumb">
        @if (p?.id) { <img [src]="thumb(p)" [alt]="p?.alt ?? ''" loading="lazy" /> } @else { <span>No photo</span> }
      </span>
      <div class="pf-body">
        <label>Address or Unsplash id
          <input type="text" [value]="p?.id ?? ''" (change)="setAddress($any($event.target).value)" placeholder="https://… or photo-…" />
        </label>
        <label>Description (for screen readers and search)
          <input type="text" [value]="p?.alt ?? ''" (input)="patch({ alt: $any($event.target).value })" />
        </label>
        <label>Photographer credit
          <input type="text" [value]="p?.by ?? ''" (input)="patch({ by: $any($event.target).value })" />
        </label>
        <div class="pf-actions">
          <button class="btn btn-sm" type="button" (click)="open.set(!open())"><nz-icon nzType="picture" /> {{ open() ? 'Close library' : 'Choose from library' }}</button>
          @if (canUpload) {
            <label class="btn btn-sm"><nz-icon nzType="plus" /> {{ uploading() ? 'Uploading…' : 'Upload' }}
              <input type="file" accept="image/*" hidden (change)="upload($event)" />
            </label>
          }
        </div>
        @if (error()) { <p class="error">{{ error() }}</p> }
      </div>
    </div>
    @if (open()) {
      <div class="library">
        @for (l of library; track l.id) {
          <button type="button" class="lib-item" [class.is-current]="l.id === p?.id" (click)="choose(l)" [title]="l.alt">
            <img [src]="thumb(l, 200)" [alt]="l.alt" loading="lazy" />
          </button>
        }
      </div>
    }
  `,
})
export class PhotoFieldComponent {
  readonly photo = input<Photo | null>(null);
  readonly photoChange = output<Photo>();

  readonly library = LIBRARY;
  readonly canUpload = supabaseEnabled();
  readonly open = signal(false);
  readonly uploading = signal(false);
  readonly error = signal('');
  readonly thumb = thumb;

  choose(p: Photo): void {
    this.photoChange.emit({ ...p });
    this.open.set(false);
  }

  patch(part: Partial<Photo>): void {
    this.photoChange.emit({ ...(this.photo() ?? { id: '', w: 1600, h: 1067, by: '', alt: '' }), ...part });
  }

  setAddress(raw: string): void {
    const id = raw.trim();
    if (!id) return;
    this.patch({ id });
    // read the real size, so the page reserves the right space for it
    const img = new Image();
    img.onload = () => this.patch({ id, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => this.error.set('That address does not load as an image.');
    this.error.set('');
    img.src = thumb({ id, w: 0, h: 0, by: '', alt: '' }, 1200);
  }

  async upload(e: Event): Promise<void> {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.uploading.set(true);
    this.error.set('');
    try {
      this.setAddress(await uploadPhoto(file));
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.uploading.set(false);
    }
  }
}
