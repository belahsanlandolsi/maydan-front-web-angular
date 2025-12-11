import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { AuthserviceService } from '../../services/authservice.service';
import { Router } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { ToastService } from '../../shared/toast.service';

@Component({
  selector: 'app-register-component',
  templateUrl: './register-component.component.html',
  styleUrls: ['./register-component.component.css']
})
export class RegisterComponentComponent implements OnInit {
  form: FormGroup;
  loading = false;
  error: string | null = null;
  success: string | null = null;

  constructor(
    private fb: FormBuilder,
    private auth: AuthserviceService,
    private router: Router,
    private toast: ToastService
  ) {
    this.form = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', [Validators.required]],
      agree: [false, [Validators.requiredTrue]]
    }, { validators: [this.passwordsMatchValidator] });
  }

  ngOnInit() {}

  // typed as ValidatorFn
  passwordsMatchValidator: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
    const password = group.get('password')?.value;
    const confirm = group.get('confirmPassword')?.value;
    return password !== confirm ? { passwordsMismatch: true } : null;
  };

  get name() { return this.form.get('name')!; }
  get email() { return this.form.get('email')!; }
  get password() { return this.form.get('password')!; }
  get confirmPassword() { return this.form.get('confirmPassword')!; }
  get agree() { return this.form.get('agree')!; }

  submit() {
    this.error = null;
    this.success = null;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const fullName = (this.name.value || '').trim();
    const [firstName, ...rest] = fullName.split(/\s+/);
    const lastName = rest.join(' ') || '';

    const payload = {
      firstName,
      lastName,
      email: this.email.value,
      password: this.password.value,
      role: 'USER',
      status: 'ACTIVE'
    };

    this.loading = true;

    this.auth.register(payload as any) 
      .pipe(finalize(() => this.loading = false))
      .subscribe({
        next: (res) => {
          if (res?.accessToken) {
            this.success = 'Registration successful — you are now logged in.';
            this.toast.success('You are now logged in.', 'Registered successfully', 1500);
            setTimeout(() => this.router.navigate(['']), 1600);
            return;
          }
          this.success = 'Account created. Please log in.';
          this.toast.success('Account created. Please log in.', 'Registered successfully', 1500);
          setTimeout(() => this.router.navigate(['']), 1600);
        },
        error: (err) => {
          if (err?.error?.message) {
            this.error = Array.isArray(err.error.message) ? err.error.message.join(', ') : err.error.message;
          } else {
            this.error = err?.error?.detail || err?.message || 'Registration failed. Try again.';
          }
        }
      });
  }
}
