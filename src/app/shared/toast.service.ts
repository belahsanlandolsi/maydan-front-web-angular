import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ToastItem, ToastSeverity } from './toast.model';

@Injectable({ providedIn: 'root' })
export class ToastService {
  public toasts$ = new BehaviorSubject<ToastItem[]>([]);
  readonly changes = this.toasts$.asObservable();
  private id = 1;
  private confirmResolvers = new Map<string, (val: boolean) => void>();

  show(severity: ToastSeverity, summary: string | undefined, detail: string, life = 3000) {
    const t: ToastItem = { id: this.id++, severity, summary, detail, life };
    this.toasts$.next([t, ...this.toasts$.value]);
    return t.id;
  }

  success(detail: string, summary = 'Success', life = 3000) { return this.show('success', summary, detail, life); }
  info(detail: string, summary = 'Info', life = 3000) { return this.show('info', summary, detail, life); }
  warn(detail: string, summary = 'Warning', life = 3000) { return this.show('warn', summary, detail, life); }
  error(detail: string, summary = 'Error', life = 4000) { return this.show('error', summary, detail, life); }

  remove(id: number) {
    this.toasts$.next(this.toasts$.value.filter(t => t.id !== id));
  }

  clear() { this.toasts$.next([]); }

  confirm(summary: string | undefined, detail: string, life = 0): Promise<boolean> {
    const key = `confirm_${Date.now()}_${Math.random()}`;
    const id = this.id++;
    const item: ToastItem = {
      id,
      severity: 'confirm',
      summary,
      detail,
      life,
      confirm: true,
      resolveKey: key
    };
    this.toasts$.next([item, ...this.toasts$.value]);
    return new Promise<boolean>((resolve) => {
      this.confirmResolvers.set(key, (val: boolean) => {
        this.remove(id);
        this.confirmResolvers.delete(key);
        resolve(val);
      });
    });
  }

  _resolveConfirm(key: string, value: boolean) {
    const fn = this.confirmResolvers.get(key);
    if (fn) fn(value);
  }
}
