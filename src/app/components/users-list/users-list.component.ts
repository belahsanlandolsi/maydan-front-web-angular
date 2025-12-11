import { Component, OnInit } from '@angular/core';
import { finalize } from 'rxjs/operators';
import { AuthserviceService } from '../../services/authservice.service';
import { ToastService } from '../../shared/toast.service';
import { DialogService } from '../../shared/dialog.service';

export interface UserRow {
  id: string;
  name?: string;
  email?: string;
  role?: string;
  status?: string;
  [key: string]: any;
}

@Component({
  selector: 'app-users-list',
  templateUrl: './users-list.component.html'
})
export class UsersListComponent implements OnInit {
  users: UserRow[] = [];
  loading = false;
  updatingUserId: string | null = null;
  deletingUserId: string | null = null;
  // statuses used to render <option>s in the template
  statuses = [
    { value: 'ACTIVE', label: 'Active' },
    { value: 'SUSPENDED', label: 'Suspended' },
    { value: 'DELETED', label: 'Deleted' }
  ];

  constructor(
    private auth: AuthserviceService,
    private toast: ToastService,
    private dialog: DialogService
  ) {}

  ngOnInit(): void {
    this.loadUsers();
  }

  loadUsers(): void {
    this.loading = true;
    // Expect auth.getUsers() returns Observable<User[]>
    this.auth.getUsers?.() // use optional chaining so it fails gracefully if method missing
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (res: any) => {
          // normalize into UserRow
          try {
            const arr = Array.isArray(res) ? res : (res?.items || res?.data || []);
            this.users = (arr || []).map((u: any) => this.normalizeUser(u));
          } catch (e) {
            console.warn('Unexpected users response shape', e, res);
            this.users = [];
          }
        },
        error: (err) => {
          console.error('Failed to load users', err);
          this.toast.error(err?.error?.message || 'Failed to load users', 'Error', 4000);
          this.users = [];
        }
      });
  }

  normalizeUser(raw: any): UserRow {
    if (!raw) return { id: '' };
    return {
      id: String(raw.id ?? raw._id ?? raw.userId ?? ''),
      name: raw.name ?? raw.firstName ?? raw.fullName ?? '',
      email: raw.email ?? '',
      role: raw.role ?? raw.userRole ?? 'USER',
      status: (raw.status ?? raw.accountStatus ?? 'ACTIVE').toString()
    };
  }

  updateUserStatus(user: UserRow, event: Event) {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;

    const newStatus = select.value;

    if (!user?.id) return;
    this.updatingUserId = user.id;

    this.auth.updateUser(user.id, { status: newStatus })
      .pipe(finalize(() => (this.updatingUserId = null)))
      .subscribe({
        next: (res) => {
          const updated = this.normalizeUser(res) || { ...user, status: newStatus };

          const idx = this.users.findIndex(u => u.id === user.id);
          if (idx >= 0) {
            this.users[idx] = { ...this.users[idx], ...updated };
          }

          this.toast.success(`Status updated to ${newStatus}`, 'Success', 2500);
        },
        error: (err) => {
          const msg = err?.error?.message || 'Failed to update user status';
          this.toast.error(msg, 'Error', 3500);
        }
      });
  }

  // open edit dialog to update name/email/role (optional helper)
  openEdit(user: UserRow) {
    if (!user) return;
    const fields = [
      { name: 'name', label: 'Name', value: user.name || '' },
      { name: 'email', label: 'Email', value: user.email || '' },
      { name: 'role', label: 'Role', value: user.role || '' }
    ];
    this.dialog.open({
      title: 'Edit user',
      message: 'Update user details',
      fields
    }).then((values: any) => {
      if (!values) return;
      const payload: any = {
        name: String(values.name || '').trim(),
        email: String(values.email || '').trim(),
        role: String(values.role || '').trim()
      };
      this.updatingUserId = user.id;
      this.auth.updateUser?.(user.id, payload)
        .pipe(finalize(() => (this.updatingUserId = null)))
        .subscribe({
          next: (res: any) => {
            const updated = this.normalizeUser(res) || { ...user, ...payload };
            const idx = this.users.findIndex(u => u.id === user.id);
            if (idx >= 0) this.users[idx] = { ...this.users[idx], ...updated };
            this.toast.success('User updated', 'Success', 2500);
          },
          error: (err) => {
            console.error('Failed to update user', err);
            this.toast.error(err?.error?.message || 'Failed to update user', 'Error', 4000);
          }
        });
    }).catch(() => {
      // cancelled
    });
  }

  confirmDelete(user: UserRow) {
    if (!user || !user.id) return;
    this.dialog.open({
      title: 'Delete user',
      message: `Are you sure you want to delete ${user.email || user.name || 'this user'}?`,
      fields: []
    }).then((result: any) => {
      // your DialogService might return something different for confirm; adapt if needed
      // If your dialog returns a boolean or object, check accordingly
      if (!result) return; // cancelled
      this.deleteUser(user);
    }).catch(() => {
      // cancelled
    });
  }

  deleteUser(user: UserRow) {
    if (!user || !user.id) return;
    this.deletingUserId = user.id;
    this.auth.deleteUser?.(user.id)
      .pipe(finalize(() => (this.deletingUserId = null)))
      .subscribe({
        next: () => {
          this.users = this.users.filter(u => u.id !== user.id);
          this.toast.success('User deleted', 'Success', 3000);
        },
        error: (err) => {
          console.error('Delete user failed', err);
          this.toast.error(err?.error?.message || 'Failed to delete user', 'Error', 4000);
        }
      });
  }

  trackById(i: number, u: UserRow) {
    return u?.id ?? i;
  }
}
