import { Component, OnInit, OnDestroy, Output, EventEmitter } from '@angular/core';
import { Subscription } from 'rxjs';
import { Router } from '@angular/router';
import { AuthserviceService, JwtPayload } from '../../services/authservice.service';
import { ToastService } from '../../shared/toast.service';

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css']
})
export class NavbarComponent implements OnInit, OnDestroy {
  @Output() toggleSidebar = new EventEmitter<void>();

  user: JwtPayload | null = null;
  displayName = '';
  initials = '';
  private sub?: Subscription;

  private prefersDarkMediaQuery?: MediaQueryList;
  private prefersChangeListener?: (e: MediaQueryListEvent) => void;

  constructor(
    private auth: AuthserviceService,
    private router: Router,
    private toast: ToastService
  ) {}

  ngOnInit() {
    // subscribe to user observable if available
    try {
      const maybeObs = (this.auth as any).user$ ?? (this.auth as any).currentUser$ ?? null;
      if (maybeObs && typeof maybeObs.subscribe === 'function') {
        this.sub = maybeObs.subscribe((u: any) => {
          this.user = u;
          this.updateDisplayInfo();
        });
      }
    } catch {}

    // init from current token
    try {
      const cur = (this.auth as any).getUser ? (this.auth as any).getUser() : null;
      if (cur) {
        this.user = cur;
        this.updateDisplayInfo();
      }
    } catch {}

    // apply saved theme (default to light)
    this.applySavedTheme();
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    if (this.prefersDarkMediaQuery && this.prefersChangeListener) {
      try {
        this.prefersDarkMediaQuery.removeEventListener('change', this.prefersChangeListener);
      } catch {
        try { this.prefersDarkMediaQuery.removeListener(this.prefersChangeListener as any); } catch {}
      }
    }
  }

  // <<< NEW: small wrapper that emits the output (safer & easier to debug) >>>
  onToggleSidebar(): void {
    // debug line — remove if you don't want console logs
    console.debug('NavbarComponent: emitting toggleSidebar');
    this.toggleSidebar.emit();
  }

  private updateDisplayInfo() {
    if (!this.user) {
      this.displayName = '';
      this.initials = '';
      return;
    }
    const firstName = (this.user as any).firstName || (this.user as any).first_name || '';
    const lastName = (this.user as any).lastName || (this.user as any).last_name || '';

    if (firstName || lastName) {
      this.displayName = `${firstName} ${lastName}`.trim();
    } else if (this.user.email) {
      const local = String(this.user.email).split('@')[0] || '';
      const parts = local.split(/[._\-]/).filter(Boolean);
      this.displayName = parts.length >= 2 ? parts.map(p => this.capitalize(p)).join(' ') : this.capitalize(local);
    } else {
      this.displayName = 'User';
    }

    if (firstName && lastName) {
      this.initials = (firstName[0] + lastName[0]).toUpperCase();
    } else {
      const nameParts = this.displayName.split(/\s+/).filter(Boolean);
      if (nameParts.length >= 2) {
        this.initials = (nameParts[0][0] + nameParts[nameParts.length - 1][0]).toUpperCase();
      } else if (this.displayName.length >= 2) {
        this.initials = (this.displayName[0] + this.displayName[1]).toUpperCase();
      } else {
        this.initials = (this.displayName[0] || 'U').toUpperCase();
      }
    }
  }

  private capitalize(s: string) {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  logout() {
    this.auth.logout();
    this.toast.success('You have been logged out', 'Signed out', 1200);
    this.router.navigateByUrl('/');
  }

  get role(): string | null {
    return this.user?.role ? String(this.user.role).toUpperCase() : null;
  }

  // THEME HELPERS (unchanged)
  setTheme(mode: 'light' | 'dark' | 'auto'): void {
    localStorage.setItem('theme', mode);
    this.applyTheme(mode);
  }

  applySavedTheme(): void {
    const saved = localStorage.getItem('theme') as 'light' | 'dark' | 'auto' | null;
    this.applyTheme(saved || 'light');
  }

  applyTheme(mode: 'light' | 'dark' | 'auto' | null): void {
    const html = document.documentElement;
    if (this.prefersDarkMediaQuery && this.prefersChangeListener) {
      try {
        this.prefersDarkMediaQuery.removeEventListener('change', this.prefersChangeListener);
      } catch {
        try { this.prefersDarkMediaQuery.removeListener(this.prefersChangeListener as any); } catch {}
      }
      this.prefersDarkMediaQuery = undefined;
      this.prefersChangeListener = undefined;
    }

    if (mode === 'dark') {
      html.classList.add('dark');
    } else if (mode === 'light') {
      html.classList.remove('dark');
    } else {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      html.classList.toggle('dark', mql.matches);
      const listener = (e: MediaQueryListEvent) => html.classList.toggle('dark', e.matches);
      this.prefersDarkMediaQuery = mql;
      this.prefersChangeListener = listener;
      try { mql.addEventListener('change', listener); } catch { (mql as any).addListener(listener); }
    }
  }
}
