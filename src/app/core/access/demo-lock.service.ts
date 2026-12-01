import { DOCUMENT, Injectable, inject, signal } from '@angular/core';

/**
 * Demo locks: one on the whole site, one on the admin panel. Both open with
 * the same code as the Apex demo, so the client has one code for both sites.
 *
 * Only PBKDF2 keys derived from the code are shipped, never the code itself.
 * The check still runs in the browser, so this keeps casual visitors and
 * search engines out and nothing more. It is a stand-in until Supabase Auth
 * arrives; remove it then (see supabase.ts).
 *
 * To change the code, derive new keys with:
 *   node -e "const c=require('crypto');for(const s of ['sports-in-paradise/gate/v1','sports-in-paradise/admin/v1'])console.log(c.pbkdf2Sync('NEW-CODE',s,200000,32,'sha256').toString('hex'))"
 */
const ITERATIONS = 200_000;

const LOCKS = {
  site: {
    salt: 'sports-in-paradise/gate/v1',
    key: 'b0ea5e508c53b2f0e44f6dd3c4e772e956267ad2d0c1dcd252ed8c0ae2670410',
    storage: 'sip-gate',
    hours: 24 * 30,
  },
  admin: {
    salt: 'sports-in-paradise/admin/v1',
    key: 'f35a9028e11d32c6a6b8ff1d248093fe940b80a7568757c7a93ddf30cb696f03',
    storage: 'sip-admin',
    hours: 12,
  },
} as const;

type Lock = keyof typeof LOCKS;

@Injectable({ providedIn: 'root' })
export class DemoLockService {
  private readonly doc = inject(DOCUMENT);

  readonly siteOpen = signal(this.stored('site'));
  readonly adminOpen = signal(this.stored('admin'));
  readonly checking = signal(false);
  /** Web Crypto needs a secure context (https or localhost). */
  readonly unavailable = !this.doc.defaultView?.crypto?.subtle;

  async unlock(lock: Lock, code: string): Promise<boolean> {
    const subtle = this.doc.defaultView?.crypto?.subtle;
    if (!subtle) return false;
    this.checking.set(true);
    try {
      const { salt, key, storage, hours } = LOCKS[lock];
      const enc = new TextEncoder();
      const material = await subtle.importKey('raw', enc.encode(code.trim()), 'PBKDF2', false, ['deriveBits']);
      const bits = await subtle.deriveBits(
        { name: 'PBKDF2', salt: enc.encode(salt), iterations: ITERATIONS, hash: 'SHA-256' },
        material,
        256,
      );
      const derived = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
      if (derived !== key) return false;
      this.write(storage, JSON.stringify({ key, exp: Date.now() + hours * 3_600_000 }));
      this.state(lock).set(true);
      // whoever can open the panel can see the site too
      if (lock === 'admin') this.siteOpen.set(true);
      return true;
    } finally {
      this.checking.set(false);
    }
  }

  lock(lock: Lock): void {
    try {
      this.doc.defaultView?.localStorage.removeItem(LOCKS[lock].storage);
    } catch {
      /* storage unavailable */
    }
    this.state(lock).set(false);
  }

  private state(lock: Lock) {
    return lock === 'site' ? this.siteOpen : this.adminOpen;
  }

  private stored(lock: Lock): boolean {
    try {
      const raw = this.doc.defaultView?.localStorage.getItem(LOCKS[lock].storage);
      const s = raw ? (JSON.parse(raw) as { key: string; exp: number }) : null;
      return s?.key === LOCKS[lock].key && s.exp > Date.now();
    } catch {
      return false;
    }
  }

  private write(name: string, value: string): void {
    try {
      this.doc.defaultView?.localStorage.setItem(name, value);
    } catch {
      /* open for this tab only */
    }
  }
}
