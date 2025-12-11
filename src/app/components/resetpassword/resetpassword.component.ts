import { Component, OnInit } from '@angular/core';
import { NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { AuthResponseBackend, AuthserviceService } from '../../services/authservice.service';
import { ToastService } from '../../shared/toast.service';

@Component({
  selector: 'app-resetpassword',
  templateUrl: './resetpassword.component.html',
  styleUrls: ['./resetpassword.component.css']
})
export class ResetpasswordComponent implements OnInit {
  // token is a string so it binds nicely to ngModel
  token: string = '';
  newPassword = '';
  confirmPassword = '';
  loading = false;
  errorMessage: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthserviceService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    // try to get token from query param "token" or path params if present
    const qToken = this.route.snapshot.queryParamMap.get('token');
    const pToken = this.route.snapshot.paramMap.get('token');
    this.token = (qToken || pToken || '').trim();

    // optionally subscribe to queryParams if you want to support token changes after init
    // this.route.queryParams.subscribe(q => this.token = (q['token'] ?? this.token) );
  }

  get passwordMismatch(): boolean {
    // only check mismatch when at least one field has a value
    if (!this.newPassword && !this.confirmPassword) return false;
    return this.newPassword !== this.confirmPassword;
  }

  private showSuccess(message: string) {
    // prefer convenience helper if available
    if (this.toast && typeof (this.toast as any).success === 'function') {
      try { (this.toast as any).success(message); return; } catch { /* fallback */ }
    }
    // fallback to show(severity, summary, detail)
    if (this.toast && typeof (this.toast as any).show === 'function') {
      (this.toast as any).show('success', 'Success', message);
    }
  }

  private showError(message: string) {
    if (this.toast && typeof (this.toast as any).error === 'function') {
      try { (this.toast as any).error(message); return; } catch { /* fallback */ }
    }
    if (this.toast && typeof (this.toast as any).show === 'function') {
      (this.toast as any).show('error', 'Error', message);
    }
  }

  onSubmit(form: NgForm) {
    this.errorMessage = null;

    if (!form.valid) {
      Object.values(form.controls).forEach((ctrl: any) => ctrl.markAsTouched());
      return;
    }

    if (!this.token || !this.token.trim()) {
      this.errorMessage = 'Reset token not found. Please paste the token from your email.';
      this.showError(this.errorMessage);
      return;
    }

    if (this.passwordMismatch) {
      this.errorMessage = 'Passwords do not match.';
      this.showError(this.errorMessage);
      return;
    }

    this.loading = true;

    // call your service (remember param defaults to true to persist tokens if returned)
    this.authService.resetPassword(this.token.trim(), this.newPassword, true)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (res: AuthResponseBackend) => {
          // success toast and redirect to login
          this.showSuccess('Password reset successful. Please login.');

          this.router.navigate(['']);
        },
        error: (err) => {
          console.error('Reset failed', err);
          const msg = err?.error?.message || err?.message || 'Unable to reset password. Please try again.';
          this.errorMessage = msg;
          this.showError(msg);
        }
      });
  }
}
