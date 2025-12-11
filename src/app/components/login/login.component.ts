import { Component, OnInit, OnDestroy, ElementRef, ViewChild } from '@angular/core';
import { NgForm } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { AuthserviceService } from '../../services/authservice.service';
import { ToastService } from '../../shared/toast.service';
import { OrganisationServiceService } from '../../services/organisation-service.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent implements OnInit, OnDestroy {
  loading = false;
  error: string | null = null;
  rememberMe = true;
  returnUrl = '/';

  // Theme menu state used by the template
  themeMenuOpen = false;

  // track listener so we can remove it on destroy
  private prefersDarkMediaQuery?: MediaQueryList;
  private prefersChangeListener?: (e: MediaQueryListEvent) => void;

  // References to theme button and menu to detect outside clicks
  @ViewChild('themeBtn', { read: ElementRef, static: false }) themeBtn?: ElementRef;
  @ViewChild('themeMenu', { read: ElementRef, static: false }) themeMenu?: ElementRef;

  // Document listeners (store so we can remove)
  private documentClickListener = (e: MouseEvent) => this.onDocumentClick(e);
  private documentKeyListener = (e: KeyboardEvent) => this.onDocumentKey(e);

  constructor(
    private auth: AuthserviceService,
    private router: Router,
    private route: ActivatedRoute,
    private toast: ToastService,
    private organizationService: OrganisationServiceService
  ) {
    const q = this.route.snapshot.queryParams['returnUrl'];
    if (q) this.returnUrl = q;
  }

  ngOnInit(): void {
    this.applySavedTheme();

    // attach document listeners
    document.addEventListener('click', this.documentClickListener);
    document.addEventListener('keydown', this.documentKeyListener);
  }

  ngOnDestroy(): void {
    // cleanup listener if added
    if (this.prefersDarkMediaQuery && this.prefersChangeListener) {
      try {
        this.prefersDarkMediaQuery.removeEventListener('change', this.prefersChangeListener);
      } catch {
        try { this.prefersDarkMediaQuery.removeListener(this.prefersChangeListener as any); } catch {}
      }
    }

    // remove document listeners
    try {
      document.removeEventListener('click', this.documentClickListener);
      document.removeEventListener('keydown', this.documentKeyListener);
    } catch {}

  }

  // toggle the small menu (used by (click)="toggleThemeMenu()")
  toggleThemeMenu(): void {
    this.themeMenuOpen = !this.themeMenuOpen;
  }

  // set theme explicitly: 'light' | 'dark' | 'auto'
  setTheme(mode: 'light' | 'dark' | 'auto'): void {
    localStorage.setItem('theme', mode);
    this.applyTheme(mode);
    this.themeMenuOpen = false;
  }

  // apply theme saved or auto
  applySavedTheme(): void {
    const saved = localStorage.getItem('theme') as 'light' | 'dark' | 'auto' | null;
    this.applyTheme(saved || 'auto');
  }

  // apply theme logic: add/remove 'dark' class on <html>
  applyTheme(mode: 'light' | 'dark' | 'auto' | null): void {
    const html = document.documentElement;
    // remove any existing listener first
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
    } else { // auto -> follow system
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      html.classList.toggle('dark', mql.matches);

      // listen to changes so auto updates if user changes OS theme
      const listener = (e: MediaQueryListEvent) => {
        html.classList.toggle('dark', e.matches);
      };
      // store for cleanup
      this.prefersDarkMediaQuery = mql;
      this.prefersChangeListener = listener;
      try {
        mql.addEventListener('change', listener);
      } catch {
        // older browsers
        (mql as any).addListener(listener);
      }
    }
  }

  // handle clicks outside the menu to close it
  private onDocumentClick(e: MouseEvent): void {
    if (!this.themeMenuOpen) return;
    const target = e.target as Node;
    // if click inside menu or button, ignore
    if (this.themeMenu && this.themeMenu.nativeElement.contains(target)) return;
    if (this.themeBtn && this.themeBtn.nativeElement.contains(target)) return;
    // else close
    this.themeMenuOpen = false;
  }

  // handle escape key to close menu
  private onDocumentKey(e: KeyboardEvent): void {
    if (!this.themeMenuOpen) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      this.themeMenuOpen = false;
    }
  }

  // ======= your original onSubmit (kept intact) =======
  onSubmit(form: NgForm) {
    this.error = null;

    if (!form.valid) {
      form.control.markAllAsTouched();
      return;
    }
    const { email, password } = form.value;
    this.loading = true;

    this.auth.login({ email, password }).subscribe({
      next: (res) => {
        this.loading = false;
        this.toast.success('Logged in successfully', 'Welcome', 1500);
        try {
          this.auth.processAuthResponse(res as any, this.rememberMe);
        } catch (e) {
          console.warn('Failed to process auth response', e);
        }
        const tokenUser = this.auth.getUser();
        const roleFromToken = tokenUser?.role ? String(tokenUser.role).toUpperCase() : '';
        const roleFromResponse = (res as any)?.user?.role ? String((res as any).user.role).toUpperCase() : '';
        const role = roleFromToken || roleFromResponse || '';
        if (this.returnUrl && this.returnUrl !== '/') {
          this.router.navigateByUrl(this.returnUrl);
          return;
        }

        if (role === 'MANAGER') {
          this.router.navigateByUrl('/home/organisationlist');
        } else if (role === 'USER') {
          this.router.navigateByUrl('/home/ListeMyOrganazation');
        } else if (role === 'ADMIN') {
          this.router.navigateByUrl('/home/dashboard');
        }
        else {
          this.router.navigateByUrl('/');
        }
      },
      error: (err) => {
        this.loading = false;
        const msg = err?.error?.message || err?.message || 'Login failed — please try again';
        this.error = msg;
        this.toast.error(this.error ?? 'An unknown error occurred', 'Login failed', 4000);
      }
    });
  }
}
