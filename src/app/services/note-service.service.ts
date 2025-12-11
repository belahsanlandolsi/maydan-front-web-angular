import { Injectable } from '@angular/core';
import { HttpClient, HttpParams, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Note {
  id?: string;
  content: string;
  name?: string | null;
  timeline?: string | null;
  zone?: string | null;
  attachments?: any;
  projectId?: string | null;
  reportId?: string | null;
  date?: string | null;
  status?: string | null;
  createdAt?: string;
  updatedAt?: string;
  [k: string]: any;
}

@Injectable({
  providedIn: 'root'
})
export class NoteServiceService {
  private base = 'http://localhost:4005/api/note';

  constructor(private http: HttpClient) {}

  private headers(): HttpHeaders {
    const token = localStorage.getItem('authToken') || '';
    const h = new HttpHeaders({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    });
    return h;
  }

  /**
   * List notes for a project (supports optional pagination/search).
   * Returns whatever the backend returns: array OR { items: [], total: number }.
   */
  listNotes(
    projectId?: string | null,
    opts?: { offset?: number; limit?: number; query?: string; reportId?: string | null }
  ): Observable<any> {
    let params = new HttpParams();
    if (projectId) params = params.set('projectId', projectId);
    if (opts?.offset != null) params = params.set('offset', String(opts.offset));
    if (opts?.limit != null) params = params.set('limit', String(opts.limit));
    if (opts?.query) params = params.set('query', opts.query);
    if (opts?.reportId) params = params.set('reportId', opts.reportId);

    return this.http.get<any>(this.base, { params, headers: this.headers() });
  }

  // Create note (JSON payload). If you need attachments upload, we can add FormData variant.
  createNote(payload: Partial<Note>): Observable<Note> {
    return this.http.post<Note>(this.base, payload, { headers: this.headers() });
  }

  updateNote(noteId: string, payload: Partial<Note>): Observable<Note> {
    return this.http.patch<Note>(`${this.base}/${noteId}`, payload, { headers: this.headers() });
  }

  deleteNote(noteId: string): Observable<any> {
    return this.http.delete(`${this.base}/${noteId}`, { headers: this.headers() });
  }
}
