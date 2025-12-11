// src/app/services/projectservice.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

export interface Project {
  id: string;
  name: string;
  description?: string;
  organizationId?: string;
  ownerId?: string;
  createdAt?: string;
  [k: string]: any;
}

export interface ProjectListResponse {
  items: Project[];
  offset: number;
  limit: number;
  total: number;
}

@Injectable({ providedIn: 'root' })
export class ProjectService {
  // Web project microservice (normal project features)
  private base = 'http://localhost:4002/api/projects';

  // Admin gateway (auth-web) for global project list in dashboard
  private adminBase = 'http://localhost:4000/api/auth/projects';

  constructor(private http: HttpClient) {}

  listProjects(params?: {
    orgId?: string;
    query?: string;
    offset?: number;
    limit?: number;
  }): Observable<ProjectListResponse> {
    let httpParams = new HttpParams();
    if (params?.orgId) httpParams = httpParams.set('orgId', params.orgId);
    if (params?.query) httpParams = httpParams.set('query', params.query);
    if (params?.offset != null) httpParams = httpParams.set('offset', String(params.offset));
    if (params?.limit != null) httpParams = httpParams.set('limit', String(params.limit));

    return this.http.get<ProjectListResponse>(`${this.base}/my`, { params: httpParams });
  }

  createProject(payload: Partial<Project>): Observable<Project> {
    return this.http.post<Project>(this.base, payload);
  }

  // update project (PATCH)
  updateProject(projectId: string, payload: Partial<Project>): Observable<Project> {
    return this.http.patch<Project>(`${this.base}/${encodeURIComponent(projectId)}`, payload);
  }

  // fetch a single project
  getProject(projectId: string): Observable<Project> {
    return this.http.get<Project>(`${this.base}/${encodeURIComponent(projectId)}`);
  }

  /**
   * Used by DashboardadminComponent to get ALL projects for counting.
   * We now call the admin gateway:
   *   GET http://localhost:4000/api/auth/projects?page=1&limit=1000
   *
   * And normalize:
   *  - array => used directly
   *  - { items: [] } => return items
   */
  listAllProjects(): Observable<Project[]> {
    const params = new HttpParams()
      .set('page', '1')
      .set('limit', '1000');

    return this.http.get<any>(this.adminBase, { params }).pipe(
      map(res => {
        if (Array.isArray(res)) {
          return res as Project[];
        }
        if (res && typeof res === 'object' && Array.isArray(res.items)) {
          return res.items as Project[];
        }
        return [] as Project[];
      })
    );
  }
}
