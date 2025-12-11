import { Component } from '@angular/core';
import { ToastService } from '../toast.service';
import { ToastItem } from '../toast.model';

@Component({
  selector: 'app-toastcontainer',
  templateUrl: './toastcontainer.component.html',
  styleUrls: ['./toastcontainer.component.css']
})
export class ToastcontainerComponent {
  constructor(public toastService: ToastService) {}

  dismiss(id: number) {
    this.toastService.remove(id);
  }

  icon(severity: string) {
    // map severity to emoji or icon as you like
    if (severity === 'success') return '✔️';
    if (severity === 'error') return '⛔';
    if (severity === 'warn') return '⚠️';
    if (severity === 'info') return 'ℹ️';
    if (severity === 'confirm') return '❓';
    return '';
  }

  wrapperClass(sev: string) {
    const base = 'w-full max-w-md';

    const map: Record<string,string> = {
      success: base + ' bg-white border-l-4 border-green-400 text-green-800',
      info:    base + ' bg-white border-l-4 border-indigo-400 text-indigo-800',
      warn:    base + ' bg-white border-l-4 border-yellow-400 text-yellow-800',
      error:   base + ' bg-white border-l-4 border-red-300 text-red-800',
      confirm: base + ' bg-white border-l-4 border-blue-400 text-gray-900 font-semibold'
    };

    return map[sev] || map['info'];
  }


  onConfirm(t: ToastItem, answer: boolean) {
    if (!t || !t.resolveKey) {
      // safety fallback
      this.dismiss(t.id);
      return;
    }
    // tell service to resolve
    this.toastService._resolveConfirm(t.resolveKey, answer);
    // note: service removes toast as part of resolution
  }

}
