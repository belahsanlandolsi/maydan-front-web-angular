// src/app/services/template.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map, tap } from 'rxjs/operators';

/**
 * Client-side DTOs / interfaces that mirror your backend DTOs/responses.
 * Tweak fields as needed to match your API exactly.
 */

export enum TemplateStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
  DELETED = 'DELETED',
}

export interface Template {
  id: string;
  name: string;
  description?: string;
  content: any;
  version?: number;
  tags: string[];
  status?: TemplateStatus;
  is_shared?: boolean;
  shared_with_orgs?: any;
  organization_id: string;
  projectId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  // other fields your backend returns
}

export interface TemplateCreateDto {
  name: string;
  description?: string;
  content: any; // JSON
  version?: number;
  tags: string[];
  status?: TemplateStatus;
  is_shared?: boolean;
  shared_with_orgs?: any;
  organization_id: string;
  projectId?: string;
}

export interface TemplatesListQuery {
  offset?: number;
  limit?: number;
  tags?: string | string[]; // either comma-separated or array
  orgId?: string;
  shared?: boolean | string;
  // add any other query params you expect
}

export interface TemplatesListResponse {
  items: Template[];
  total?: number;
  cursor?: string;
}

/** What your export endpoint returns — adjust to your API */
export interface ExportRequestResponse {
  jobId?: string;
  status?: string;
  message?: string;
}

export interface TemplateVersion {
  id: string;
  templateId: string;
  version: number;
  content: any;
  createdAt?: string;
  createdBy?: string;
}

/**
 * TemplateService
 */
@Injectable({
  providedIn: 'root',
})
export class TemplateService {
  // adjust if different
  private apiUrl = 'http://localhost:4003/api';
  private base = `${this.apiUrl}/templates`;

  constructor(private http: HttpClient) {}

  private buildParams(obj: Record<string, any> = {}) {
    let params = new HttpParams();
    Object.keys(obj).forEach((k) => {
      const val = obj[k];
      if (val === undefined || val === null || val === '') return;
      if (Array.isArray(val)) {
        // join arrays as comma separated (backend may accept repeated keys instead)
        params = params.set(k, val.join(','));
      } else if (typeof val === 'boolean') {
        params = params.set(k, String(val));
      } else {
        params = params.set(k, String(val));
      }
    });
    return params;
  }

  /**
   * Create a template
   */
  createTemplate(dto: TemplateCreateDto): Observable<Template> {
    return this.http.post<Template>(this.base, dto);
  }

  /**
   * List templates with optional filters/pagination
   */
  listTemplates(query: TemplatesListQuery = {}): Observable<TemplatesListResponse> {
    const params = this.buildParams(query as any);
    return this.http.get<TemplatesListResponse>(this.base, { params });
  }

  /**
   * Get single template by id
   */
  getTemplate(templateId: string): Observable<Template> {
    return this.http.get<Template>(`${this.base}/${encodeURIComponent(templateId)}`);
  }

  /**
   * Update template
   */
  updateTemplate(templateId: string, dto: Partial<TemplateCreateDto>): Observable<Template> {
    return this.http.patch<Template>(`${this.base}/${encodeURIComponent(templateId)}`, dto).pipe(
      tap((updated) => {
        // optional: you can emit events or update local cache here if you have one
      })
    );
  }

  /**
   * Delete template
   */
  deleteTemplate(templateId: string): Observable<{ success?: boolean; message?: string }> {
    return this.http.delete<{ success?: boolean; message?: string }>(`${this.base}/${encodeURIComponent(templateId)}`);
  }

  /**
   * Clone template
   */
  cloneTemplate(templateId: string): Observable<Template> {
    return this.http.post<Template>(`${this.base}/${encodeURIComponent(templateId)}/clone`, {});
  }

  /**
   * List template versions
   */
  listVersions(templateId: string): Observable<TemplateVersion[]> {
    return this.http.get<TemplateVersion[]>(`${this.base}/${encodeURIComponent(templateId)}/versions`);
  }

  /**
   * Request export to PDF.
   * Your controller returns HTTP 202 — likely a job accepted response.
   * This method returns whatever the API returns (e.g. jobId).
   */
  exportToPdf(templateId: string): Observable<ExportRequestResponse> {
    return this.http.post<ExportRequestResponse>(`${this.base}/${encodeURIComponent(templateId)}/export/pdf`, {});
  }

  /**
   * If your backend exposes a download endpoint when the export job is ready,
   * you can create a helper to download the file as a blob and trigger browser download.
   * Example below (uncomment and adapt backend path if present).
   */
  downloadPdfFile(downloadUrl: string, filename = 'template.pdf'): Observable<Blob> {
    // downloadUrl can be absolute or relative path returned by your export job status
    return this.http.get(downloadUrl, { responseType: 'blob' }).pipe(
      tap((blob) => {
        // auto-download
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      })
    );
  }

  /**
   * Convenience: search templates by free-text
   * (If your backend supports q= parameter; otherwise use listTemplates)
   */
  searchTemplates(q: string, extra: Partial<TemplatesListQuery> = {}): Observable<TemplatesListResponse> {
    const params = this.buildParams({ q, ...extra } as any);
    return this.http.get<TemplatesListResponse>(this.base, { params });
  }
}
