import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { timeout, catchError } from 'rxjs/operators';

export type SummarizeReq = { text: string; userId?: string; orgId?: string; cost?: number; reason?: string };
export type ExtractReq   = { text: string; userId?: string; orgId?: string; cost?: number; reason?: string };
export type TaggingReq   = { meta: string; userId?: string; orgId?: string; cost?: number; reason?: string };
export type TranslateReq = { text: string; from?: string; to: string; orgId?: string; cost?: number; reason?: string };

export type SummarizeRes = { status?: number; message?: string; summary?: string | null };
export type ExtractRes   = { status?: number; message?: string; fields?: Record<string, any> | null };
export type TaggingRes   = { status?: number; message?: string; tags?: string[] | null };
export type TranslateRes = { status?: number; message?: string; translated?: string; from?: string };

export type TranslateJobCreate = { jobId: string };
export type TranslateJobRes = {
  status: number;
  state: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed' | 'paused';
  result?: any;
  message?: string;
};

export type ExtractFromImageReq = {
  fileName?: string;
  orgId?: string;
  userId?: string;
  lang?: string;
  cost?: number;
  reason?: string;
};

export type ExtractFromImageRes = {
  status?: number;
  message?: string;
  fields?: Record<string, any> | null;
  ocrTextPreview?: string;
};

const BASE = 'http://localhost:4008/api/ai';
const LONG_AI_TIMEOUT = 120_000;  // 120 sec
const DEFAULT_TIMEOUT_MS = 300_000;

@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly TIMEOUT_MS = DEFAULT_TIMEOUT_MS;

  constructor(private http: HttpClient) {}

  private api(path: string) {
    return `${BASE}${path.startsWith('/') ? path : '/' + path}`;
  }


  private mapBillingMessage(msg?: string): string {
    const m = (msg || '').toLowerCase();
    if (m.includes('timeout of')) return 'AI_TIMEOUT';
    if (m.includes('insufficient') || m.includes('balance') || m.includes('reservation'))
      return 'INSUFFICIENT_CREDITS';

    return msg || 'AI service request failed';
  }

  private handleError(err: any) {
    const msg = this.mapBillingMessage(
      err?.error?.message ||
      err?.message ||
      err?.toString?.() ||
      'AI service request failed'
    );
    return throwError(() => new Error(msg));
  }

  private withTimeout<T>(obs: Observable<T>, ms = this.TIMEOUT_MS): Observable<T> {
    return obs.pipe(
      timeout(ms),
      catchError((err) => {
        if (err?.name === 'TimeoutError') {
          return throwError(() => new Error(`Request timed out after ${ms / 1000}s`));
        }
        return this.handleError(err);
      })
    );
  }

  /** ---------- API methods ---------- */

  summarize(dto: SummarizeReq): Observable<SummarizeRes> {
    const obs = this.http.post<SummarizeRes>(this.api('/summarize'), dto);
    return this.withTimeout(obs, LONG_AI_TIMEOUT);
  }

  extract(dto: ExtractReq): Observable<ExtractRes> {
    const obs = this.http.post<ExtractRes>(this.api('/extract'), dto);
    return this.withTimeout(obs, LONG_AI_TIMEOUT);
  }

  mediaTagging(dto: TaggingReq): Observable<TaggingRes> {
    const obs = this.http.post<TaggingRes>(this.api('/media-tagging'), dto);
    return this.withTimeout(obs, LONG_AI_TIMEOUT);
  }

  translate(dto: TranslateReq): Observable<TranslateRes> {
    const obs = this.http.post<TranslateRes>(this.api('/translate'), dto);
    return this.withTimeout(obs, LONG_AI_TIMEOUT);
  }

  translateEnqueue(dto: TranslateReq): Observable<TranslateJobCreate> {
    const obs = this.http.post<TranslateJobCreate>(this.api('/translate/jobs'), dto);
    return this.withTimeout(obs, 30_000);
  }

  translateJob(id: string): Observable<TranslateJobRes> {
    const obs = this.http.get<TranslateJobRes>(this.api(`/translate/jobs/${encodeURIComponent(id)}`));
    return this.withTimeout(obs, 30_000);
  }

  extractFromImage(file: File, opts?: ExtractFromImageReq): Observable<ExtractFromImageRes> {
    const fd = new FormData();
    const name = opts?.fileName || file.name || 'image.jpg';

    fd.append('image', file, name);
    if (opts?.orgId) fd.append('orgId', opts.orgId);
    if (opts?.userId) fd.append('userId', opts.userId);
    if (opts?.lang) fd.append('lang', opts.lang);
    if (typeof opts?.cost === 'number') fd.append('cost', String(opts.cost));
    if (opts?.reason) fd.append('reason', opts.reason);

    const obs = this.http.post<ExtractFromImageRes>(this.api('/extract-from-image'), fd);
    return this.withTimeout(obs, LONG_AI_TIMEOUT);
  }
}
