import { Component, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ReportService } from '../../services/report.service';
import { catchError, of } from 'rxjs';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

@Component({
  selector: 'app-reportdetails',
  templateUrl: './reportdetails.component.html',
  styleUrls: ['./reportdetails.component.css']
})
export class ReportdetailsComponent implements OnInit, OnDestroy {
  reportId: string | null = null;
  report: any | null = null;

  loading = false;
  error: string | null = null;

  // PDF flow
  pdfLoading = false;                 // used when requesting generation
  pdfDownloadInProgress = false;      // used while polling/waiting for URL
  pdfStatus: string | null = null;    // user-visible status line
  downloading = false;
  downloadUrl: string | null = null;

  // Generate from notes
  generateFromNotesLoading = false;
  generateFromNotesResult: string | null = null;

  // Generated report + raw server response
  generatedReport: any | null = null;
  generatedRaw: any | null = null;

  // Parsed summary & sanitized HTML blocks
  parsedSummary: any | null = null;
  sanitizedSections: Array<{ key: string; title: string; html: SafeHtml }> = [];

  // Polling internals
  private pdfPollTimer: any = null;
  private pdfPollAttempts = 0;
  private readonly pdfPollIntervalMs = 2000; // 2s between polls
  private readonly pdfPollMaxAttempts = 20;   // ~40s total

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private reportService: ReportService,
    private sanitizer: DomSanitizer
  ) {}

  ngOnInit(): void {
    this.reportId = this.route.snapshot.paramMap.get('id');
    if (!this.reportId) {
      this.error = 'No report id provided.';
      return;
    }
    this.loadReport();
  }

  ngOnDestroy(): void {
    this.clearPdfPoll();
  }

  loadReport() {
    this.loading = true;
    this.error = null;
    this.reportService.getReport(this.reportId!).pipe(
      catchError(err => {
        console.error('load report failed', err);
        this.error = err?.error?.message || err?.message || 'Failed to load report';
        this.loading = false;
        return of(null);
      })
    ).subscribe((r: any) => {
      this.loading = false;
      if (!r) {
        this.report = null;
        return;
      }
      this.report = r?.report ?? r;
      this.restoreGeneratedReportIfAny();
    });
  }

  // ---------- PDF helpers (new generate & download) ----------
  /**
   * Single entrypoint: if PDF URL exists -> open it.
   * Otherwise request generation and then poll for URL and open when available.
   */
  generateAndDownloadPdf() {
    // Which report should we generate for? prefer generatedReport, fallback to main report
    const targetReportId = this.generatedReport?.id ?? this.report?.id;
    if (!targetReportId) {
      this.error = 'No report id available to generate PDF.';
      return;
    }

    // If we already have an URL cached, open it immediately
    const existingUrl = this.downloadUrl ?? this.generatedReport?.generated_pdf_url ?? null;
    if (existingUrl) {
      window.open(existingUrl, '_blank');
      return;
    }

    // Reset status and start request + polling
    this.pdfStatus = 'Requesting PDF generation...';
    this.pdfLoading = true;
    this.pdfDownloadInProgress = true;
    this.clearPdfPoll();

    // Call backend to request generation
    this.reportService.generatePdf(targetReportId).subscribe({
      next: (res: any) => {
        this.pdfLoading = false;
        // if backend returned an URL immediately, download it
        const immediate = res?.url ?? res?.downloadUrl ?? res?.generated_pdf_url ?? null;
        if (immediate) {
          this.downloadUrl = immediate;
          this.pdfStatus = 'PDF ready — opening...';
          window.open(immediate, '_blank');
          this.pdfDownloadInProgress = false;
          return;
        }

        // otherwise start polling the download endpoint
        this.pdfStatus = 'PDF generation enqueued — waiting for file...';
        this.pdfPollAttempts = 0;
        this.startPdfPoll(targetReportId);
      },
      error: (err) => {
        console.error('generatePdf failed', err);
        this.pdfLoading = false;
        this.pdfDownloadInProgress = false;
        this.pdfStatus = err?.error?.message || err?.message || 'Failed to request PDF generation';
      }
    });
  }

  /**
   * Start polling GET /reports/:reportId/download until it returns a url or timeout.
   */
  private startPdfPoll(reportId: string) {
    this.clearPdfPoll();
    this.pdfPollTimer = setInterval(() => {
      this.pdfPollAttempts++;
      this.pdfStatus = `Checking for PDF (${this.pdfPollAttempts}/${this.pdfPollMaxAttempts})...`;
      this.reportService.getDownloadUrl(reportId).pipe(
        catchError(err => {
          // don't fail immediately; we'll keep polling up to max attempts
          console.debug('poll getDownloadUrl error', err);
          return of(null);
        })
      ).subscribe((res: any) => {
        const url = res?.url ?? res?.downloadUrl ?? res ?? null;
        if (url) {
          // success: clear poll, open url
          this.clearPdfPoll();
          this.downloadUrl = url;
          this.pdfStatus = 'PDF ready — opening...';
          this.pdfDownloadInProgress = false;
          window.open(url, '_blank');
        } else {
          // no url yet
          if (this.pdfPollAttempts >= this.pdfPollMaxAttempts) {
            this.clearPdfPoll();
            this.pdfDownloadInProgress = false;
            this.pdfStatus = 'Timed out waiting for PDF. Try again later.';
          }
        }
      });
    }, this.pdfPollIntervalMs);
  }

  private clearPdfPoll() {
    if (this.pdfPollTimer) {
      clearInterval(this.pdfPollTimer);
      this.pdfPollTimer = null;
    }
  }

  // Keep existing onDownload behavior but prefer generateAndDownload
  onDownload() {
    // Try to open existing URL first; otherwise generate & download
    const existingUrl = this.downloadUrl ?? this.generatedReport?.generated_pdf_url ?? null;
    if (existingUrl) {
      window.open(existingUrl, '_blank');
      return;
    }
    // fallback: generate & download
    this.generateAndDownloadPdf();
  }

  // ---------- Generate from notes ----------
  generateFromNotes() {
    const noteIds = this.getNoteIdsFromReportMetadata(this.report);

    if (!noteIds || noteIds.length === 0) {
      const input = prompt('No notes found on this report. Enter note IDs (comma-separated) or a single noteId:');
      if (input === null) return;
      const ids = input.split(',').map(s => s.trim()).filter(Boolean);
      if (ids.length === 0) {
        alert('No note IDs provided.');
        return;
      }
      this.prepareAndCallGenerateFromNotesApi(ids);
      return;
    }

    this.prepareAndCallGenerateFromNotesApi(noteIds);
  }

  private prepareAndCallGenerateFromNotesApi(noteIds: string[]) {
    let projectId = this.report?.projectId;
    if (!projectId) {
      const p = prompt('Report has no projectId — please enter a projectId to use for generation:');
      if (p === null) return;
      projectId = p.trim();
      if (!projectId) {
        alert('projectId is required to generate report from notes.');
        return;
      }
    }

    const dto: any = { noteIds, projectId };
    if ((this.report as any)?.organization_id) dto.organization_id = (this.report as any).organization_id;

    this.callGenerateFromNotesApi(dto);
  }

  private callGenerateFromNotesApi(dto: { noteIds: string[]; projectId: string; organization_id?: string }) {
    this.generateFromNotesLoading = true;
    this.generateFromNotesResult = null;
    this.generatedReport = null;
    this.generatedRaw = null;
    this.parsedSummary = null;
    this.sanitizedSections = [];

    this.reportService.generateFromNotes(dto).subscribe({
      next: (res: any) => {
        this.generateFromNotesLoading = false;
        this.generatedRaw = res;
        const reportObj = res?.report ?? res?.result ?? (res?.id ? res : null) ?? res;
        this.setGeneratedReport(reportObj, /* persist */ true);
        this.generateFromNotesResult = res?.message ?? 'Report generated successfully.';
      },
      error: (err) => {
        console.error('generateFromNotes failed', err);
        this.generateFromNotesLoading = false;
        this.generateFromNotesResult = err?.error?.message || err?.message || 'Failed to generate report from notes';
      }
    });
  }

  private setGeneratedReport(reportObj: any, persist: boolean) {
    if (!reportObj) return;
    this.generatedReport = reportObj;

    const summaryStr: string | undefined = reportObj?.summary ?? null;
    if (summaryStr) this.tryParseAndSanitizeSummary(summaryStr);
    else {
      this.parsedSummary = null;
      this.sanitizedSections = [];
    }

    if (persist && this.report?.id && reportObj?.id) {
      try {
        const key = this.getLocalStorageKey(this.report.id);
        const payload = { generatedId: reportObj.id, generatedReport: reportObj, timestamp: Date.now() };
        localStorage.setItem(key, JSON.stringify(payload));
      } catch (e) {
        console.warn('failed to persist generated report to localStorage', e);
      }
    }
  }

  private restoreGeneratedReportIfAny() {
    if (!this.report?.id) return;
    const key = this.getLocalStorageKey(this.report.id);
    const raw = localStorage.getItem(key);
    if (!raw) return;

    try {
      const cached = JSON.parse(raw);
      const generatedId = cached?.generatedId;
      const cachedReport = cached?.generatedReport ?? null;

      if (generatedId) {
        this.reportService.getReport(generatedId).pipe(
          catchError(err => {
            console.warn('Failed to fetch generated report from server, using cache if available', err);
            return of(null);
          })
        ).subscribe((res: any) => {
          if (res) {
            const normalized = res?.report ?? res;
            this.setGeneratedReport(normalized, /*persist=*/ false);
          } else if (cachedReport) {
            this.setGeneratedReport(cachedReport, /*persist=*/ false);
          }
        });
      } else if (cachedReport) {
        this.setGeneratedReport(cachedReport, /*persist=*/ false);
      }
    } catch (e) {
      console.warn('invalid cached generated report in localStorage', e);
    }
  }

  private tryParseAndSanitizeSummary(summaryStr: string) {
    try {
      const parsed = typeof summaryStr === 'string' ? JSON.parse(summaryStr) : summaryStr;
      this.parsedSummary = parsed;

      const sections = parsed?.sections ?? {};
      const titles = parsed?.titles ?? {};

      this.sanitizedSections = Object.keys(sections).map((key) => {
        const parts = sections[key];
        const html = Array.isArray(parts) ? parts.join('') : String(parts ?? '');
        const title = titles?.[key] ?? this.humanizeKey(key);
        return { key, title, html: this.sanitizer.bypassSecurityTrustHtml(html) as SafeHtml };
      });
    } catch (e) {
      console.warn('Failed to parse summary JSON, storing raw string.', e);
      this.parsedSummary = null;
      this.sanitizedSections = [];
    }
  }

  // ---------- Helpers used by the template ----------
  getSection(key: string) {
    return this.sanitizedSections.find(s => s.key === key) ?? null;
  }

  getSectionHtml(key: string): SafeHtml | null {
    const s = this.getSection(key);
    return s ? s.html : null;
  }

  getReportYear(): string {
    const from = this.parsedSummary?.range?.from ?? this.generatedReport?.created_at ?? this.generatedReport?.createdAt;
    if (!from) return '';
    const d = new Date(from);
    if (isNaN(d.getTime())) return '';
    return String(d.getFullYear());
  }

  projectName(obj: any): string {
    return obj?.project?.name ?? obj?.projectName ?? (obj?.projectId ? '—' : '—');
  }

  organizationName(obj: any): string {
    return obj?.organization?.name ?? obj?.organizationName ?? (obj?.organization_id ? '—' : '—');
  }

  formatRange(range: any): string {
    if (!range) return '';
    const from = range.from ? new Date(range.from).toLocaleString() : '';
    const to = range.to ? new Date(range.to).toLocaleString() : '';
    if (from && to) return `${from} — ${to}`;
    return from || to || '';
  }

  private getNoteIdsFromReportMetadata(report: any | null): string[] | null {
    if (!report) return null;
    const meta: any = report?.metadata;
    if (!meta) return null;
    if (Array.isArray(meta.noteIds) && meta.noteIds.length > 0) {
      return meta.noteIds.map((v: any) => String(v)).filter(Boolean);
    }
    if (Array.isArray(meta) && meta.length > 0 && typeof meta[0] === 'string') {
      return meta.map((v: any) => String(v)).filter(Boolean);
    }
    if (typeof meta === 'string') {
      try {
        const parsed = JSON.parse(meta);
        if (parsed && Array.isArray(parsed.noteIds) && parsed.noteIds.length > 0) {
          return parsed.noteIds.map((v: any) => String(v)).filter(Boolean);
        }
      } catch (e) { /* ignore */ }
    }
    return null;
  }

  private getLocalStorageKey(sourceReportId: string) {
    return `generatedReport::${sourceReportId}`;
  }

  private humanizeKey(key: string): string {
    if (!key) return '';
    return key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
  }
}
