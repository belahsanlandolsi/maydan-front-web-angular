// src/app/shared/dialog.service.ts  (or wherever your DialogService lives)
import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export interface DialogConfig {
  title: string;
  message: string;
  fields: { name: string; label: string; type?: string; value?: string }[];
}

@Injectable({ providedIn: 'root' })
export class DialogService {
  private dialogSubject = new BehaviorSubject<DialogConfig | null>(null);
  dialog$ = this.dialogSubject.asObservable();

  private resolver: ((value: any) => void) | null = null;

  open(config: DialogConfig): Promise<any> {
    // push config so UI shows dialog
    this.dialogSubject.next(config);
    return new Promise(resolve => {
      // store resolver to call from submit/close
      this.resolver = resolve;
    });
  }

  submit(values: any) {
    // resolve promise with submitted values
    if (this.resolver) {
      try { this.resolver(values); } catch (e) { /* ignore */ }
    }
    this.cleanup();
  }

  close() {
    // treat close as cancellation: resolve with null so callers can continue
    if (this.resolver) {
      try { this.resolver(null); } catch (e) { /* ignore */ }
    }
    this.cleanup();
  }

  private cleanup() {
    this.dialogSubject.next(null);
    this.resolver = null;
  }
}
