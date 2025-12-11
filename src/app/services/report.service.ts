// src/app/services/report.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

export interface Report {
  id: string;
  name: string;
  description?: string;
  projectId?: string | null;
  organization_id?: string | null;
  status?: string;
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
  ownerId?: string;           // optional owner field (depends on backend)
  created_by_id?: string;     // sometimes used
  pdfUrl?: string | null;     // optional: if the backend returns an url
}

export interface ReportsListQuery {
  offset?: number;
  limit?: number;
  status?: string;
  tags?: string | string[];
  projectId?: string;
  orgId?: string;
  query?: string;
}

@Injectable({
  providedIn: 'root'
})
export class ReportService {
  // Web report microservice (for normal report features)
  private apiUrl = 'http://localhost:4004/api';
  private base = `${this.apiUrl}/reports`;

  // Admin gateway (auth-web) used ONLY for dashboard stats
  private adminBase = 'http://localhost:4000/api/auth/reports';

  constructor(private http: HttpClient) {}

  listReports(query: ReportsListQuery = {}): Observable<any> {
    let params = new HttpParams();
    Object.keys(query).forEach(k => {
      const v: any = (query as any)[k];
      if (v === undefined || v === null || v === '') return;
      if (Array.isArray(v)) params = params.set(k, v.join(','));
      else params = params.set(k, String(v));
    });
    return this.http.get<any>(this.base, { params });
  }

  getReport(reportId: string): Observable<Report> {
    return this.http.get<Report>(`${this.base}/${encodeURIComponent(reportId)}`);
  }

  createReport(dto: any): Observable<any> {
    return this.http.post(this.base, dto);
  }

  updateReport(reportId: string, dto: any): Observable<any> {
    return this.http.patch(`${this.base}/${encodeURIComponent(reportId)}`, dto);
  }

  deleteReport(reportId: string): Observable<any> {
    return this.http.delete(`${this.base}/${encodeURIComponent(reportId)}`);
  }

  generatePdf(reportId: string): Observable<any> {
    return this.http.post(`${this.base}/${encodeURIComponent(reportId)}/generate-pdf`, {});
  }

  getDownloadUrl(reportId: string): Observable<any> {
    return this.http.get(`${this.base}/${encodeURIComponent(reportId)}/download`);
  }

  generateSummary(reportId: string): Observable<any> {
    return this.http.post(`${this.base}/${encodeURIComponent(reportId)}/generate-summary`, {});
  }

  getSummary(reportId: string): Observable<any> {
    return this.http.get(`${this.base}/${encodeURIComponent(reportId)}/ai-summary`);
  }

  listByProject(projectId: string): Observable<any> {
    return this.http.get(`${this.base}/project/${encodeURIComponent(projectId)}`);
  }

  /**
   * Used by DashboardadminComponent to get ALL reports and compute a count.
   * We now go through the auth-web gateway:
   *   GET http://localhost:4000/api/auth/reports?page=1&limit=1000
   *
   * We normalize:
   *  - direct array          -> return as is
   *  - { items: [...] }      -> return items
   */
  listAllreports(): Observable<Report[]> {
    const params = new HttpParams()
      .set('page', '1')
      .set('limit', '1000');

    return this.http.get<any>(this.adminBase, { params }).pipe(
      map(res => {
        if (Array.isArray(res)) {
          return res as Report[];
        }
        if (res && typeof res === 'object' && Array.isArray(res.items)) {
          return res.items as Report[];
        }
        return [] as Report[];
      })
    );
  }

  /**
   * Call backend endpoint to generate a new AI report from notes.
   * Matches backend POST /api/reports/generate-from-notes
   */
  generateFromNotes(dto: any, userId?: string): Observable<any> {
    let params = new HttpParams();
    if (userId) {
      params = params.set('userId', userId);
    }
    return this.http.post(`${this.base}/generate-from-notes`, dto, { params });
  }
}
