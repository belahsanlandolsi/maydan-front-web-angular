// src/app/services/comments.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { map, tap, catchError } from 'rxjs/operators';

export interface CommentDto {
  id?: string;
  entityType: string;
  entityId: string;
  content: string;
  parentId?: string | null;
  createdBy?: any;
  createdAt?: string;
  updatedAt?: string;
  reactions?: any;
  organizationId?: string;
  attachments?: any;
  [k: string]: any;
}

@Injectable({
  providedIn: 'root'
})
export class CommentsService {
  // adjust base if your backend runs on a different port
  private base = 'http://localhost:4009/api/comments';

  constructor(private http: HttpClient) {}

  private headers(): HttpHeaders {
    const token = localStorage.getItem('authToken') || '';
    return new HttpHeaders({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    });
  }

  /**
   * Create a comment.
   *
   * Client-side validation is performed because server's DTO requires organizationId.
   * Returns an Observable that emits the created comment object (normalized).
   */
  createComment(payload: Partial<CommentDto>): Observable<any> {
    // minimal client-side validation (prevents obvious mistakes)
    const missing: string[] = [];
    if (!payload) return throwError(() => new Error('Payload is required'));
    if (!payload.entityType) missing.push('entityType');
    if (!payload.entityId) missing.push('entityId');
    if (!payload.content) missing.push('content');
    if (!payload.organizationId) missing.push('organizationId'); // CreateCommentDto marks this required

    if (missing.length) {
      return throwError(() => new Error(`Missing required fields: ${missing.join(', ')}`));
    }

    // debug log the payload being sent
    console.log('[CommentsService.createComment] sending payload ->', payload);

    return this.http.post<any>(`${this.base}`, payload, { headers: this.headers() }).pipe(
      tap(resp => console.log('[CommentsService.createComment] server response ->', resp)),
      map(resp => {
        // normalize several common server response shapes to return the created comment object
        if (!resp) throw new Error('Empty server response');

        // 1) { status: 'success', comment: { ... } }
        if (resp.status === 'success' && resp.comment) return resp.comment;

        // 2) { comment: { ... } }
        if (resp.comment) return resp.comment;

        // 3) some APIs return { data: {...} }
        if (resp.data && (resp.data.id || resp.data.content)) return resp.data;

        // 4) direct created object
        if (resp.id || resp.content) return resp;

        // otherwise treat as unexpected
        throw new Error(resp?.message || 'Unexpected response format from create comment');
      }),
      catchError(err => {
        // Smart error message extraction for common error shapes
        console.error('[CommentsService.createComment] error ->', err);
        const serverMsg =
          err?.error?.message ||
          err?.error?.error ||
          err?.message ||
          (typeof err === 'string' ? err : null) ||
          'Failed to create comment';
        return throwError(() => new Error(serverMsg));
      })
    );
  }

  listForEntity(entityType: string, entityId: string, opts?: { offset?: number; limit?: number; query?: string; }): Observable<any> {
    let params = new HttpParams();
    if (opts?.offset != null) params = params.set('offset', String(opts.offset));
    if (opts?.limit != null) params = params.set('limit', String(opts.limit));
    if (opts?.query) params = params.set('query', opts.query);
    return this.http.get<any>(`${this.base}/entity/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`, { params, headers: this.headers() });
  }

  getComment(commentId: string): Observable<any> {
    return this.http.get<any>(`${this.base}/${commentId}`, { headers: this.headers() });
  }

  updateComment(commentId: string, payload: Partial<CommentDto>): Observable<any> {
    return this.http.patch<any>(`${this.base}/${commentId}`, payload, { headers: this.headers() }).pipe(
      map(resp => {
        // try to normalize updated object if wrapped by server
        if (resp && resp.comment) return resp.comment;
        return resp;
      }),
      catchError(err => {
        console.error('[CommentsService.updateComment] error ->', err);
        const serverMsg = err?.error?.message || err?.message || 'Failed to update comment';
        return throwError(() => new Error(serverMsg));
      })
    );
  }

  deleteComment(commentId: string): Observable<any> {
    return this.http.delete<any>(`${this.base}/${commentId}`, { headers: this.headers() }).pipe(
      catchError(err => {
        console.error('[CommentsService.deleteComment] error ->', err);
        const serverMsg = err?.error?.message || err?.message || 'Failed to delete comment';
        return throwError(() => new Error(serverMsg));
      })
    );
  }

  addReaction(commentId: string, type: string): Observable<any> {
    return this.http.post<any>(`${this.base}/${encodeURIComponent(commentId)}/reactions`, { type }, { headers: this.headers() }).pipe(
      catchError(err => {
        console.error('[CommentsService.addReaction] error ->', err);
        const serverMsg = err?.error?.message || err?.message || 'Failed to add reaction';
        return throwError(() => new Error(serverMsg));
      })
    );
  }

  removeReaction(commentId: string, type: string): Observable<any> {
    return this.http.delete<any>(`${this.base}/${encodeURIComponent(commentId)}/reactions/${encodeURIComponent(type)}`, { headers: this.headers() }).pipe(
      catchError(err => {
        console.error('[CommentsService.removeReaction] error ->', err);
        const serverMsg = err?.error?.message || err?.message || 'Failed to remove reaction';
        return throwError(() => new Error(serverMsg));
      })
    );
  }

  listMine(opts?: any): Observable<any> {
    const params = new HttpParams({ fromObject: { ...(opts || {}) } });
    return this.http.get<any>(`${this.base}/me`, { params, headers: this.headers() });
  }
}
