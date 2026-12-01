import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DemoLockService } from '../core/access/demo-lock.service';

/**
 * What a visitor without the code sees: the whole site replaced by a door.
 * It renders in place of the app shell rather than as a route, so nothing
 * behind it is reachable by typing a URL.
 */
@Component({
  selector: 'app-site-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="gate">
      <div class="card">
        <p class="brand">Sports in Paradise</p>
        <h1>Private preview</h1>
        <p class="lede">This site is a work in progress. Enter the access code to continue.</p>
        @if (lock.unavailable) {
          <p class="error" role="alert">This page needs a secure connection (https) to check the code.</p>
        } @else {
          <form (submit)="$event.preventDefault(); submit(code.value)">
            <label>Access code
              <input #code type="password" autocomplete="current-password" spellcheck="false" required
                     [attr.aria-invalid]="wrong() || null" (input)="wrong.set(false)" />
            </label>
            @if (wrong()) { <p class="error" role="alert">That code is not right.</p> }
            <button type="submit" [disabled]="lock.checking()">{{ lock.checking() ? 'Checking…' : 'Enter' }}</button>
          </form>
        }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .gate { min-height: 100svh; display: grid; place-items: center; padding: 24px; background: var(--navy); }
    .card { width: 100%; max-width: 380px; display: grid; gap: 14px; padding: 32px 28px; background: var(--sand); color: var(--navy); font-family: var(--font-sans); }
    .brand { margin: 0; font-size: 11px; letter-spacing: .3em; text-transform: uppercase; color: var(--ink-3); }
    h1 { margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 2.2rem; line-height: 1.1; }
    .lede { margin: 0 0 4px; font-size: 14px; color: var(--ink-2); }
    form { display: grid; gap: 14px; }
    label { display: grid; gap: 4px; font-size: 13px; color: var(--ink-2); }
    input { font: inherit; font-size: 15px; padding: 10px 12px; border: 1px solid #d8cdb9; background: #fff; color: var(--navy); }
    input:focus { outline: 2px solid color-mix(in srgb, var(--jungle) 35%, transparent); border-color: var(--jungle); }
    button { font: inherit; font-size: 14px; padding: 11px 16px; border: 1px solid var(--jungle); background: var(--jungle); color: #fff; cursor: pointer; }
    button:disabled { opacity: .55; cursor: default; }
    .error { margin: 0; color: #a4483b; font-size: 13.5px; }
  `,
})
export class SiteGateComponent {
  readonly lock = inject(DemoLockService);
  readonly wrong = signal(false);

  async submit(code: string): Promise<void> {
    if (!code) return;
    this.wrong.set(!(await this.lock.unlock('site', code)));
  }
}
