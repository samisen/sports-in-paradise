import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { ContentService } from '../../core/cms/content.service';
import { SectionGroup } from '../../core/cms/types';

const GROUPS: SectionGroup[] = ['Home page', 'Experiences', 'Site', 'Booking and FAQ'];

/** The list of editable sections, grouped, with what has been changed. */
@Component({
  selector: 'app-admin-content',
  imports: [DatePipe, RouterLink, NzIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-head">
      <div>
        <h1>Content</h1>
        <p>Text, prices and photos across the site. Saved to: <strong>{{ content.storeLabel }}</strong>
          @if (content.updatedAt()) { · last saved {{ content.updatedAt() | date: 'd MMM y, HH:mm' }} }</p>
      </div>
      <div class="head-actions">
        <button class="btn" type="button" (click)="download()"><nz-icon nzType="send" /> Export</button>
        <label class="btn"><nz-icon nzType="plus" /> Import <input type="file" accept="application/json" (change)="upload($event)" hidden /></label>
      </div>
    </header>
    @if (message()) { <p class="flash">{{ message() }}</p> }

    @for (g of groups(); track g.name) {
      <section class="group">
        <h2>{{ g.name }}</h2>
        <div class="cards">
          @for (s of g.sections; track s.id) {
            <a class="card" [routerLink]="['/admin/content', s.id]">
              <span class="card-title">{{ s.title }}</span>
              <span class="card-text">{{ s.description }}</span>
              <span class="card-foot">
                @if (s.changed) { <span class="tag tag-green">{{ s.changed }} edited</span> } @else { <span class="tag">Default</span> }
                <span class="go">Edit <nz-icon nzType="arrow-right" /></span>
              </span>
            </a>
          }
        </div>
      </section>
    }
    <p class="foot-note">
      Pages not listed here (Our story, Wellness, How it works and the legal pages) are still edited in the code.
      They are next in line for the admin panel.
    </p>
  `,
})
export class AdminContent {
  readonly content = inject(ContentService);
  readonly message = signal('');

  readonly groups = computed(() => {
    this.content.version();
    return GROUPS.map((name) => ({
      name,
      sections: this.content.sections
        .filter((s) => s.group === name)
        .map((s) => ({ ...s, changed: this.content.changedKeys(s.id).length })),
    }));
  });

  download(): void {
    const blob = new Blob([this.content.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sports-in-paradise-content-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async upload(e: Event): Promise<void> {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      await this.content.importJson(await file.text());
      this.message.set('Imported. The site now shows the imported content.');
    } catch (err) {
      this.message.set((err as Error).message);
    }
  }
}
