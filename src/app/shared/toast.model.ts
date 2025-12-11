export type ToastSeverity = 'success' | 'info' | 'warn' | 'error' | 'prompt' | 'confirm';

export interface ToastItem {
  id: number;
  severity: ToastSeverity;
  summary?: string;
  detail: string;
  life: number; // ms
  confirm?: boolean;
  resolveKey?: string;
}
