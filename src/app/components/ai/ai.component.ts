import {
  Component,
  Input,
  OnInit,
  Optional,
} from '@angular/core';
import { AiService } from '../../services/ai.service';
import { ToastService } from '../../shared/toast.service';
import { OrganisationServiceService } from '../../services/organisation-service.service';
import { finalize, catchError, timeout } from 'rxjs/operators';
import { of } from 'rxjs';

type TabKey = 'summarize' | 'extract' | 'translate';

@Component({
  selector: 'app-ai',
  templateUrl: './ai.component.html',
  styleUrls: ['./ai.component.css']
})
export class AiComponent implements OnInit {
  @Input() org: any | null = null;

  tab: TabKey = 'summarize';
  inputText = '';
  translateFrom = 'auto';
  translateTo = 'ar';
  result: string | null = null;
  loading = false;
  error: string | null = null;
  imageFile: File | null = null;
  credits = 0;
  copied = false;

  quickTags = [
    { label: 'Bug → TL;DR', payload: 'Summarize the following bug into a short TL;DR:' },
    { label: 'Form fields', payload: 'Extract form-like fields from the following text:' },
    { label: 'Media tags', payload: 'Produce short media tags for the following metadata:' },
  ];

  private readonly TIMEOUT_MS = 300_000;

  constructor(
    private ai: AiService,
    private toast: ToastService,
    @Optional() private orgService?: OrganisationServiceService
  ) {}

  ngOnInit(): void {
    this.initializeCredits();
  }

  private initializeCredits() {
    if (this.org && typeof this.org.ai_credits === 'number') {
      this.credits = this.org.ai_credits;
      return;
    }
    if (this.orgService && typeof this.orgService.getMyOrganization === 'function') {
      this.orgService.getMyOrganization().subscribe({
        next: (o: any) => {
          this.org = o || this.org;
          if (this.org && typeof this.org.ai_credits === 'number') this.credits = this.org.ai_credits;
        }
      });
    }
  }

  setTab(t: TabKey) {
    this.tab = t;
    this.result = null;
    this.error = null;
  }

  pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        this.inputText = (this.inputText ? this.inputText + '\n' : '') + text;
        this.toast?.success?.('Pasted from clipboard', 'OK', 1200);
      } else {
        this.toast?.info?.('Clipboard empty', 'Info', 1200);
      }
    } catch (e) {
      console.warn('Clipboard read failed', e);
      this.toast?.error?.('Cannot access clipboard', 'Error', 2000);
    }
  };

  clearInput() {
    this.inputText = '';
    this.result = null;
    this.error = null;
  }

  onFileSelected(ev: Event) {
    const input = ev.target as HTMLInputElement | null;
    if (!input || !input.files || input.files.length === 0) {
      this.imageFile = null;
      return;
    }
    this.imageFile = input.files[0];
  }

  run() {
    this.result = null;
    this.error = null;

    if (this.tab === 'extract' && this.imageFile) {
      this.runExtractFromImage();
      return;
    }

    if (!this.inputText || !this.inputText.trim()) {
      this.error = 'Please provide text to process (or upload an image for OCR).';
      return;
    }

    if (this.tab === 'summarize') {
      this.runSummarize();
    } else if (this.tab === 'extract') {
      this.runExtract();
    } else if (this.tab === 'translate') {
      this.runTranslate();
    }
  }

  // If backend returned a "billing-like" response in body (200-with-body) or as HTTP error,
  // return:
  //  - { handled: true } => we showed message and should stop
  //  - { fallback: true } => try again without orgId
  //  - null => not a billing response, proceed normally
  private handleBillingResponseMaybe(res: any, operationLabel = 'AI operation'): { handled?: true; fallback?: true } | null {
    if (!res || typeof res !== 'object') return null;

    if (typeof res.status === 'number' && res.status !== 200) {
      const code = res.status;
      const msg = res.message || res?.error || 'Unknown billing error';

      if (code === 402) {
        this.toast.error('Not enough organization AI credits. Please top up or use a different plan.', 'Insufficient credits', 7000);
        this.error = 'Insufficient AI credits for this operation.';
        return { handled: true };
      }

      if (code === 503) {
        this.toast.warn('AI billing service temporarily unavailable — attempting a fallback (no org credits).', 'Billing unavailable', 6000);
        return { fallback: true };
      }

      this.toast.error(`${operationLabel} failed: ${msg}`, 'Error', 6000);
      this.error = msg;
      return { handled: true };
    }

    return null;
  }

  // ---------- helper to map Http errors to sentinel objects ----------
  private mapHttpError(err: any) {
    // HttpErrorResponse shape: err.status, err.error (body), err.message
    try {
      const code = err?.status ?? 0;
      const body = err?.error;
      const message = (body && (body.message || body.error || JSON.stringify(body))) || err?.message || 'Request failed';

      // Treat known billing HTTP codes specially
      if (code === 402 || code === 403 || code === 503) {
        return { __billing_error: true, code, message, body };
      }

      return { __error: true, message };
    } catch (e) {
      return { __error: true, message: 'Unknown error' };
    }
  }

  // ------------ Summarize / Extract / Translate flows -------------
  private runSummarize() {
    this.loading = true;
    this.result = null;
    this.error = null;

    const payload = { text: this.inputText, orgId: this.org?.id, userId: undefined };

    this.ai.summarize(payload).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err: any) => {
        // If it's an HTTP-level billing error, map it to a sentinel we can inspect
        const mapped = this.mapHttpError(err);
        return of(mapped);
      }),
      finalize(() => (this.loading = false))
    ).subscribe((res: any) => {
      if (res && res.__error) {
        this.error = res.message || 'Summarize failed';
        return;
      }

      // If backend responded with billing sentinel (HTTP 402/503) we map and decide
      if (res && res.__billing_error) {
        const code = res.code;
        const message = res.message;
        if (code === 402) {
          this.toast.error('Not enough organization AI credits. Please top up or use a different plan.', 'Insufficient credits', 7000);
          this.error = 'Insufficient AI credits for this operation.';
          return;
        }
        if (code === 503) {
          // fallback: retry without orgId
          this.toast.info('Billing unavailable — retrying summary without org credits (fallback).', 'Fallback', 4000);
          this.doSummarizeFallback();
          return;
        }
        this.toast.error(`Summarize failed: ${message}`, 'Error', 6000);
        this.error = message;
        return;
      }

      // Also handle in-body billing shape like { status:503, message:... }
      const maybe = this.handleBillingResponseMaybe(res, 'Summarize');
      if (maybe) {
        if (maybe.handled) return;
        if (maybe.fallback) {
          this.doSummarizeFallback();
          return;
        }
      }

      // normal success
      this.result = res?.summary ?? res?.result ?? JSON.stringify(res);
      this.toast.success('Summarization complete', 'Success', 2000);
    });
  }

  private doSummarizeFallback() {
    this.loading = true;
    this.ai.summarize({ text: this.inputText, orgId: undefined, userId: undefined }).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err:any) => {
        const mapped = this.mapHttpError(err);
        return of(mapped);
      }),
      finalize(() => (this.loading = false))
    ).subscribe((r2:any) => {
      if (r2 && r2.__error) { this.error = r2.message; return; }
      if (r2 && r2.__billing_error) {
        this.toast.error(`Fallback summarize failed: ${r2.message}`, 'Error', 6000);
        this.error = r2.message;
        return;
      }
      const maybe2 = this.handleBillingResponseMaybe(r2, 'Summarize (fallback)');
      if (maybe2 && maybe2.handled) return;
      this.result = r2?.summary ?? r2?.result ?? JSON.stringify(r2);
      this.toast.success('Summarization complete (fallback)', 'Success', 2000);
    });
  }

  private runExtract() {
    this.loading = true;
    this.result = null;
    this.error = null;

    const payload = { text: this.inputText, orgId: this.org?.id };

    this.ai.extract(payload).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err: any) => of(this.mapHttpError(err))),
      finalize(() => (this.loading = false))
    ).subscribe((res: any) => {
      if (res && res.__error) {
        this.error = res.message || 'Extract failed';
        return;
      }
      if (res && res.__billing_error) {
        const code = res.code;
        if (code === 402) {
          this.toast.error('Not enough organization AI credits. Please top up or use a different plan.', 'Insufficient credits', 7000);
          this.error = 'Insufficient AI credits for this operation.';
          return;
        }
        if (code === 503) {
          this.toast.info('Billing unavailable — retrying extraction without org credits (fallback).', 'Fallback', 4000);
          this.doExtractFallback();
          return;
        }
      }

      const maybe = this.handleBillingResponseMaybe(res, 'Extract');
      if (maybe) {
        if (maybe.handled) return;
        if (maybe.fallback) {
          this.doExtractFallback();
          return;
        }
      }

      if (res?.fields) {
        try { this.result = JSON.stringify(res.fields, null, 2); } catch { this.result = String(res.fields); }
      } else {
        this.result = res?.result ?? JSON.stringify(res);
      }
      this.toast.success('Extraction complete', 'Success', 2000);
    });
  }

  private doExtractFallback() {
    this.loading = true;
    this.ai.extract({ text: this.inputText, orgId: undefined }).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err:any) => of(this.mapHttpError(err))),
      finalize(() => (this.loading = false))
    ).subscribe((r2:any) => {
      if (r2 && r2.__error) { this.error = r2.message; return; }
      if (r2 && r2.__billing_error) {
        this.toast.error(`Fallback extract failed: ${r2.message}`, 'Error', 6000);
        this.error = r2.message;
        return;
      }
      const m2 = this.handleBillingResponseMaybe(r2, 'Extract (fallback)');
      if (m2 && m2.handled) return;
      if (r2?.fields) {
        try { this.result = JSON.stringify(r2.fields, null, 2); } catch { this.result = String(r2.fields); }
      } else {
        this.result = r2?.result ?? JSON.stringify(r2);
      }
      this.toast.success('Extraction complete (fallback)', 'Success', 2000);
    });
  }

  private runTranslate() {
    this.loading = true;
    this.result = null;
    this.error = null;

    const from = this.translateFrom === 'auto' ? undefined : this.translateFrom;
    const payload = { text: this.inputText, to: this.translateTo, from, orgId: this.org?.id };

    this.ai.translate(payload).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err: any) => of(this.mapHttpError(err))),
      finalize(() => (this.loading = false))
    ).subscribe((res: any) => {
      if (res && res.__error) { this.error = res.message; return; }
      if (res && res.__billing_error) {
        const code = res.code;
        if (code === 402) {
          this.toast.error('Not enough organization AI credits. Please top up or use a different plan.', 'Insufficient credits', 7000);
          this.error = 'Insufficient AI credits for this operation.';
          return;
        }
        if (code === 503) {
          this.toast.info('Billing unavailable — retrying translation without org credits (fallback).', 'Fallback', 4000);
          this.doTranslateFallback(from);
          return;
        }
      }

      const maybe = this.handleBillingResponseMaybe(res, 'Translate');
      if (maybe) {
        if (maybe.handled) return;
        if (maybe.fallback) {
          this.doTranslateFallback(from);
          return;
        }
      }

      this.result = res?.translated ?? res?.translatedText ?? res?.result ?? JSON.stringify(res);
      this.toast.success('Translation complete', 'Success', 2000);
    });
  }

  private doTranslateFallback(from?: string) {
    this.loading = true;
    this.ai.translate({ text: this.inputText, to: this.translateTo, from, orgId: undefined }).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err:any) => of(this.mapHttpError(err))),
      finalize(() => (this.loading = false))
    ).subscribe((r2:any) => {
      if (r2 && r2.__error) { this.error = r2.message; return; }
      if (r2 && r2.__billing_error) {
        this.toast.error(`Fallback translate failed: ${r2.message}`, 'Error', 6000);
        this.error = r2.message;
        return;
      }
      const m2 = this.handleBillingResponseMaybe(r2, 'Translate (fallback)');
      if (m2 && m2.handled) return;
      this.result = r2?.translated ?? r2?.translatedText ?? r2?.result ?? JSON.stringify(r2);
      this.toast.success('Translation complete (fallback)', 'Success', 2000);
    });
  }

  private runExtractFromImage() {
    if (!this.imageFile) {
      this.error = 'Select an image first.';
      return;
    }
    this.loading = true;
    this.result = null;
    this.error = null;

    this.ai.extractFromImage(this.imageFile, { orgId: this.org?.id }).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err: any) => of(this.mapHttpError(err))),
      finalize(() => (this.loading = false))
    ).subscribe((res: any) => {
      if (res && res.__error) { this.error = res.message; return; }
      if (res && res.__billing_error) {
        const code = res.code;
        if (code === 402) {
          this.toast.error('Not enough organization AI credits. Please top up or use a different plan.', 'Insufficient credits', 7000);
          this.error = 'Insufficient AI credits for this operation.';
          return;
        }
        if (code === 503) {
          this.toast.info('Billing unavailable — retrying OCR+extract without org credits (fallback).', 'Fallback', 4000);
          this.doExtractFromImageFallback();
          return;
        }
      }

      const maybe = this.handleBillingResponseMaybe(res, 'OCR+Extract');
      if (maybe) {
        if (maybe.handled) return;
        if (maybe.fallback) {
          this.doExtractFromImageFallback();
          return;
        }
      }

      if (res?.fields) {
        try { this.result = JSON.stringify(res.fields, null, 2); } catch { this.result = String(res.fields); }
      } else if (res?.ocrTextPreview) {
        this.result = `OCR preview:\n\n${res.ocrTextPreview}\n\n\nFull response:\n${JSON.stringify(res)}`;
      } else {
        this.result = JSON.stringify(res);
      }
      this.toast.success('Image OCR + extract complete', 'Success', 2000);
    });
  }

  private doExtractFromImageFallback() {
    this.loading = true;
    this.ai.extractFromImage(this.imageFile!, { orgId: undefined }).pipe(
      timeout(this.TIMEOUT_MS),
      catchError((err:any) => of(this.mapHttpError(err))),
      finalize(() => (this.loading = false))
    ).subscribe((r2:any) => {
      if (r2 && r2.__error) { this.error = r2.message; return; }
      if (r2 && r2.__billing_error) {
        this.toast.error(`Fallback OCR+extract failed: ${r2.message}`, 'Error', 6000);
        this.error = r2.message;
        return;
      }
      const m2 = this.handleBillingResponseMaybe(r2, 'OCR+Extract (fallback)');
      if (m2 && m2.handled) return;
      if (r2?.fields) {
        try { this.result = JSON.stringify(r2.fields, null, 2); } catch { this.result = String(r2.fields); }
      } else if (r2?.ocrTextPreview) {
        this.result = `OCR preview:\n\n${r2.ocrTextPreview}\n\n\nFull response:\n${JSON.stringify(r2)}`;
      } else {
        this.result = JSON.stringify(r2);
      }
      this.toast.success('Image OCR + extract complete (fallback)', 'Success', 2000);
    });
  }

  applyQuickTag(tagPayload: string) {
    const prefix = `${tagPayload}\n\n`;
    if (!this.inputText) this.inputText = prefix;
    else this.inputText = prefix + this.inputText;
  }

  formatCredits(n: number) {
    if (n == null) return '0';
    if (n < 1000) return String(n);
    return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k';
  }

  copyResult() {
    if (!this.result) return;

    navigator.clipboard.writeText(this.result.toString()).then(() => {
      this.copied = true;
      setTimeout(() => (this.copied = false), 1500);
    });
  }
}
