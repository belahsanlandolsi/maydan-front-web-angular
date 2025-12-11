// src/app/services/authservice.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, BehaviorSubject, tap } from 'rxjs';

export interface AuthResponseBackend {
  access_token?: string;
  refresh_token?: string;
  accessToken?: string;
  refreshToken?: string;
  user?: { id: string; email: string; role: string } | null;
}

export interface JwtPayload {
  id?: string;
  email?: string;
  role?: string;
  iat?: number;
  exp?: number;
  [key: string]: any;
}

export interface PageQuery {
  page?: number;
  limit?: number;
  search?: string;
  orgId?: string;
  projectId?: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthserviceService {
  // WEB BACKEND (auth-web: 4000 -> 3000)
  apiUrl = 'http://localhost:4000/api';

  private readonly TOKEN_KEY = 'maydan_token';
  private readonly REFRESH_KEY = 'maydan_refresh';

  private userSubject = new BehaviorSubject<JwtPayload | null>(this.getPayloadFromToken());
  user$ = this.userSubject.asObservable();

  constructor(private http: HttpClient) {}

  private api(path: string) {
    return `${this.apiUrl}/auth${path}`;
  }

  /* ───── AUTH BASIC FLOW ───── */

  register(body: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role?: string;
    status?: string;
  }): Observable<AuthResponseBackend> {
    return this.http.post<AuthResponseBackend>(this.api('/register'), body).pipe(
      tap(res => {
        this.processAuthResponse(res, true);
      })
    );
  }

  login(body: { email: string; password: string }, remember = true): Observable<AuthResponseBackend> {
    return this.http.post<AuthResponseBackend>(this.api('/login'), body).pipe(
      tap(res => {
        this.processAuthResponse(res, remember);
      })
    );
  }

  processAuthResponse(res: AuthResponseBackend, remember = true) {
    const access = (res as any).accessToken || res.access_token;
    const refresh = (res as any).refreshToken || res.refresh_token;
    if (access) {
      this.setTokens(access, refresh, remember);
    }
    return this.getPayloadFromToken();
  }

  private setTokens(accessToken: string, refreshToken?: string, remember = true) {
    // Clear any previous tokens
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.REFRESH_KEY);
    sessionStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem(this.REFRESH_KEY);

    if (remember) {
      localStorage.setItem(this.TOKEN_KEY, accessToken);
      if (refreshToken) localStorage.setItem(this.REFRESH_KEY, refreshToken);
    } else {
      sessionStorage.setItem(this.TOKEN_KEY, accessToken);
      if (refreshToken) sessionStorage.setItem(this.REFRESH_KEY, refreshToken);
    }

    const payload = this.decodePayload(accessToken);
    this.userSubject.next(payload);
  }

  setAccessTokenOnly(accessToken: string, remember = true) {
    if (remember) localStorage.setItem(this.TOKEN_KEY, accessToken);
    else sessionStorage.setItem(this.TOKEN_KEY, accessToken);

    const payload = this.decodePayload(accessToken);
    this.userSubject.next(payload);
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY) ?? sessionStorage.getItem(this.TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(this.REFRESH_KEY) ?? sessionStorage.getItem(this.REFRESH_KEY);
  }

  logout() {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.REFRESH_KEY);
    sessionStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem(this.REFRESH_KEY);
    this.userSubject.next(null);
  }

  refreshToken(): Observable<AuthResponseBackend> {
    const refresh = this.getRefreshToken();
    if (!refresh) throw new Error('No refresh token available');

    return this.http.post<AuthResponseBackend>(this.api('/refresh-token'), { refreshToken: refresh }).pipe(
      tap(res => {
        const access = (res as any).accessToken || res.access_token;
        const newRefresh = (res as any).refreshToken || res.refresh_token;
        const remember = !!localStorage.getItem(this.TOKEN_KEY);

        if (access)
          this.setTokens(access, newRefresh ?? this.getRefreshToken() ?? undefined, remember);
      })
    );
  }

  /* ───── PASSWORD RESET & EMAIL VERIFY ───── */

  requestPasswordReset(email: string): Observable<any> {
    return this.http.post<any>(this.api('/request-password-reset'), {
      email: String(email || '').trim()
    });
  }

  resetPassword(token: string, newPassword: string, remember = true): Observable<AuthResponseBackend> {
    const body = {
      token: String(token || '').trim(),
      newPassword: String(newPassword || '')
    };

    return this.http.post<AuthResponseBackend>(this.api('/reset-password'), body).pipe(
      tap(res => this.processAuthResponse(res, remember))
    );
  }

  requestEmailVerification(email: string): Observable<any> {
    return this.http.post<any>(this.api('/verify-email/request'), { email });
  }

  confirmEmailVerification(token: string): Observable<any> {
    return this.http.post<any>(this.api('/verify-email/confirm'), { token });
  }

  /* ───── CURRENT USER ───── */

  getUser(): JwtPayload | null {
    return this.userSubject.value;
  }

  getUserRole(): string | null {
    const user = this.getUser();
    return user?.role ?? null;
  }

  isLoggedIn(): boolean {
    const token = this.getToken();
    if (!token) return false;

    const payload = this.decodePayload(token);
    if (!payload || !payload.exp) return true;

    return payload.exp > Math.floor(Date.now() / 1000);
  }

  getCurrentUser(): Observable<any> {
    return this.http.get<any>(this.api('/me'));
  }

  /* ───── ADMIN: USERS ───── */

  getUsers(): Observable<any> {
    // GET /api/auth/admin/users
    return this.http.get<any>(this.api('/admin/users'));
  }

  updateUser(id: string, dto: Partial<any>): Observable<any> {
    if (!id) throw new Error('updateUser requires an id');
    // PATCH /api/auth/admin/users/:id
    return this.http.patch<any>(this.api(`/admin/users/${encodeURIComponent(id)}`), dto);
  }

  deleteUser(id: string): Observable<any> {
    if (!id) throw new Error('deleteUser requires an id');
    // DELETE /api/auth/users/:id
    return this.http.delete<any>(this.api(`/users/${encodeURIComponent(id)}`));
  }

  updateUserEmail(id: string, email: string): Observable<any> {
    return this.http.patch<any>(this.api(`/admin/users/email/${encodeURIComponent(id)}`), { email });
  }

  updateUserRole(id: string, role: string): Observable<any> {
    // PATCH /api/auth/users/:id/role
    return this.http.patch<any>(this.api(`/users/${encodeURIComponent(id)}/role`), { role });
  }

  updateUserStatus(id: string, status: string): Observable<any> {
    // PATCH /api/auth/users/:id/status
    return this.http.patch<any>(this.api(`/users/${encodeURIComponent(id)}/status`), { status });
  }

  /* ───── ADMIN: PROJECTS & REPORTS (for Dashboard) ───── */

  listProjects(q?: { page?: number; limit?: number; orgId?: string }): Observable<any> {
    let params = new HttpParams();
    if (q?.page != null) params = params.set('page', String(q.page));
    if (q?.limit != null) params = params.set('limit', String(q.limit));
    if (q?.orgId) params = params.set('orgId', q.orgId);

    // GET /api/auth/projects
    return this.http.get<any>(this.api('/projects'), { params });
  }

  listReports(q?: { page?: number; limit?: number; orgId?: string; projectId?: string }): Observable<any> {
    let params = new HttpParams();
    if (q?.page != null) params = params.set('page', String(q.page));
    if (q?.limit != null) params = params.set('limit', String(q.limit));
    if (q?.orgId) params = params.set('orgId', q.orgId);
    if (q?.projectId) params = params.set('projectId', q.projectId);

    // GET /api/auth/reports
    return this.http.get<any>(this.api('/reports'), { params });
  }

  /* ───── ADMIN: ORGANIZATIONS & CREDITS ───── */

  listOrganizations(q?: { page?: number; limit?: number; search?: string }): Observable<any> {
    let params = new HttpParams();
    if (q?.page != null) params = params.set('page', String(q.page));
    if (q?.limit != null) params = params.set('limit', String(q.limit));
    if (q?.search) params = params.set('search', q.search);

    // GET /api/auth/organizations
    return this.http.get<any>(this.api('/organizations'), { params });
  }

  topUpOrgCredits(id: string, delta: number): Observable<any> {
    // PATCH /api/auth/organizations/:id/credits
    return this.http.patch<any>(this.api(`/organizations/${encodeURIComponent(id)}/credits`), {
      delta
    });
  }

  /* ───── SEARCH USERS FOR INVITE ───── */

  searchUsersForInvite(options: {
    q?: string;
    projectId?: string;
    limit?: number;
    cursor?: string;
  }): Observable<any[]> {
    let params = new HttpParams();
    if (options.q) params = params.set('q', options.q);
    if (options.projectId) params = params.set('projectId', options.projectId);
    if (options.limit != null) params = params.set('limit', String(options.limit));
    if (options.cursor) params = params.set('cursor', options.cursor);

    // GET /api/auth/users/search
    return this.http.get<any[]>(this.api('/users/search'), { params });
  }

  /* ───── JWT HELPERS ───── */

  private decodePayload(token: string): JwtPayload | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;

      const payload = parts[1];
      const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + (4 - (base64.length % 4)) % 4, '=');

      const json = decodeURIComponent(
        atob(padded)
          .split('')
          .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );

      return JSON.parse(json);
    } catch (e) {
      console.warn('Failed to decode JWT payload', e);
      return null;
    }
  }

  private getPayloadFromToken(): JwtPayload | null {
    const token = this.getToken();
    return token ? this.decodePayload(token) : null;
  }
}
