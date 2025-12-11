import { Component } from '@angular/core';
import { NgForm } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { AuthserviceService } from '../../services/authservice.service';
import { ToastService } from '../../shared/toast.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-forget-password',
  templateUrl: './forget-password.component.html',
  styleUrls: ['./forget-password.component.css']
})
export class ForgetPasswordComponent {
  email = '';
  loading = false;
  successMessage: string | null = null;
  errorMessage: string | null = null;

  constructor(private authService: AuthserviceService , private toast:ToastService, private router:Router) {}

  onSubmit(form: NgForm) {
    this.successMessage = null;
    this.errorMessage = null;

    if (!form.valid) {
      // mark controls touched to show validation messages
      Object.values(form.controls).forEach(ctrl => ctrl.markAsTouched());
      return;
    }

    this.loading = true;
    this.authService.requestPasswordReset(this.email)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (res) => {
          this.successMessage = res?.message ?? 'If an account with that email exists, we sent a reset link.';
          form.resetForm();
          this.toast.success("Email reset password sent successfully!")
          this.router.navigate(['/resetpassword']);

        },
        error: (err) => {
          console.error('Reset request error', err);
          this.errorMessage = err?.error?.message || err?.message || 'Unable to process request. Please try again later.';
        }
      });
  }
}
