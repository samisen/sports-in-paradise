import { ChangeDetectionStrategy, Component, computed, OnDestroy, ViewEncapsulation, inject, signal } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { adminSession, signIn, signOut, supabaseEnabled } from '../../core/backend/supabase';
import { ContentService } from '../../core/cms/content.service';
import { DemoLockService } from '../../core/access/demo-lock.service';

/**
 * The admin panel's frame: a sidebar, a notice saying where changes are
 * saved, and a sign-in screen in front of it: the demo code until Supabase
 * is connected, Supabase e-mail sign-in after that.
 */
@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NzIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './admin.css',
  // the styles cover every admin page; they are all prefixed with .admin or .login
  encapsulation: ViewEncapsulation.None,
  template: `
    @if (needsCode()) {
      <div class="login">
        <form class="login-card" (submit)="$event.preventDefault(); unlock(code.value)">
          <p class="brand">Sports in Paradise</p>
          <h1>Admin</h1>
          <label>Password <input #code type="password" autocomplete="current-password" required (input)="error.set('')" /></label>
          @if (error()) { <p class="error">{{ error() }}</p> }
          <button class="btn btn-primary" type="submit" [disabled]="lock.checking()">{{ lock.checking() ? 'Signing in…' : 'Sign in' }}</button>
        </form>
      </div>
    } @else if (needsSignIn()) {
      <div class="login">
        <form class="login-card" (submit)="$event.preventDefault(); login(email.value, password.value)">
          <p class="brand">Sports in Paradise</p>
          <h1>Admin</h1>
          <label>Email <input #email type="email" autocomplete="username" required /></label>
          <label>Password <input #password type="password" autocomplete="current-password" required /></label>
          @if (error()) { <p class="error">{{ error() }}</p> }
          <button class="btn btn-primary" type="submit" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
        </form>
      </div>
    } @else {
      <div class="admin">
        <aside class="side">
          <a class="brand" routerLink="/admin">Sports in Paradise <span>Admin</span></a>
          <nav>
            <a routerLink="/admin" routerLinkActive="is-active" [routerLinkActiveOptions]="{ exact: true }"><nz-icon nzType="fund" /> Statistics</a>
            <a routerLink="/admin/content" routerLinkActive="is-active"><nz-icon nzType="read" /> Content</a>
          </nav>
          <div class="side-foot">
            <a href="./" target="_blank" rel="noopener"><nz-icon nzType="eye" /> View site</a>
            @if (signedIn() || !supabase) { <button type="button" (click)="logout()"><nz-icon nzType="user" /> Sign out</button> }
          </div>
        </aside>
        <div class="main">
          @if (!content.shared) {
            <p class="notice">
              <nz-icon nzType="warning" />
              <span><strong>Preview mode.</strong> Changes and statistics are kept in this browser only. Connect Supabase to publish changes for every visitor and to see everyone's statistics.</span>
            </p>
          }
          <router-outlet />
        </div>
      </div>
    }
  `,
})
export class AdminShell implements OnDestroy {
  readonly content = inject(ContentService);
  readonly lock = inject(DemoLockService);
  readonly supabase = supabaseEnabled();
  /** Until Supabase Auth is connected, the panel opens with the demo code. */
  readonly needsCode = computed(() => !this.supabase && !this.lock.adminOpen());
  private readonly meta = inject(Meta);

  readonly needsSignIn = signal(supabaseEnabled() && !adminSession());
  readonly signedIn = signal(!!adminSession());
  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
  }

  async login(email: string, password: string): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await signIn(email, password);
      this.signedIn.set(true);
      this.needsSignIn.set(false);
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  async unlock(code: string): Promise<void> {
    if (!code) return;
    this.error.set('');
    if (!(await this.lock.unlock('admin', code))) this.error.set('That password is not right.');
  }

  logout(): void {
    if (!this.supabase) {
      this.lock.lock('admin');
      return;
    }
    signOut();
    this.signedIn.set(false);
    this.needsSignIn.set(supabaseEnabled());
  }

  ngOnDestroy(): void {
    this.meta.removeTag("name='robots'");
  }
}
