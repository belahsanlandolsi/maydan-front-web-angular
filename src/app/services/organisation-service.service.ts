import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

/* ───── enums & interfaces used in your component ───── */

export type OrgPlan = 'FREE' | 'PRO' | 'BUSINESS';
export type UserRole = 'ADMIN' | 'MANAGER' | 'USER';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'DELETED';

export interface Organization {
  id: string;
  name: string;
  status: string;
  plan: OrgPlan;
  ai_credits: number;
  retention?: string;

  // extra fields you use in the UI:
  membersCount?: number;
  projectsCount?: number;
  templatesCount?: number;

  // optional descriptions for the UI header/card
  shortDescription?: string;
  description?: string;

  // optional backend fields
  settings?: any;
  data_retention?: any;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  last_modified_at?: string | null;

  // sometimes you referenced ownerId
  ownerId?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

export interface CreateOrganizationPayload {
  name: string;
  plan: OrgPlan;
  notifications?: string[];
  retention?: string;        // as used in your component
  paymentConfirmed?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class OrganisationServiceService {
  /**
   * WEB backend:
   * organization-web is exposed on 4001:3001
   * and controller is @Controller('organization') with global prefix 'api'
   * => http://localhost:4001/api/organization
   */
  private readonly baseUrl = 'http://localhost:4001/api/organization';

  constructor(private http: HttpClient) {}

  /* ───── Mapping to Nest OrganizationHttpController ───── */

  /** POST /api/organization */
  create(payload: CreateOrganizationPayload): Observable<Organization> {
    const body: any = {
      name: payload.name,
      plan: payload.plan,
      paymentConfirmed: !!payload.paymentConfirmed,
      // Map your UI fields to backend DTO:
      settings: {
        notifications: payload.notifications ?? [],
      },
      data_retention: {
        retentionDays: Number(payload.retention) || 30,
      },
    };

    return this.http.post<Organization>(`${this.baseUrl}`, body);
  }

  /**
   * Used in your component only to check "do I already belong to an org?"
   * Backend provides /organization/me which returns ONE organization (or 404)
   */
  listForUser(): Observable<Organization[]> {
    return this.http.get<Organization>(`${this.baseUrl}/me`).pipe(
      map((org) => (org ? [org] : [])),
    );
  }

  /** GET /api/organization/me */
  getMyOrganization(): Observable<Organization> {
    return this.http.get<Organization>(`${this.baseUrl}/me`);
  }

  /** GET /api/organization?skip&take&sortBy&sortOrder */
  findAll(
    p0: number,
    p1: number,
    params?: {
      skip?: number;
      take?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    },
  ): Observable<Organization[]> {
    let httpParams = new HttpParams();
    if (params?.skip != null) httpParams = httpParams.set('skip', String(params.skip));
    if (params?.take != null) httpParams = httpParams.set('take', String(params.take));
    if (params?.sortBy) httpParams = httpParams.set('sortBy', params.sortBy);
    if (params?.sortOrder) httpParams = httpParams.set('sortOrder', params.sortOrder);

    return this.http.get<Organization[]>(`${this.baseUrl}`, {
      params: httpParams,
    });
  }

  /** GET /api/organization/:id */
  getOne(id: string): Observable<Organization> {
    return this.http.get<Organization>(`${this.baseUrl}/${id}`);
  }

  /**
   * PATCH /api/organization/:id
   * Map to backend UpdateOrganizationDto: { name?, settings?, data_retention?, status? }
   */
  update(id: string, payload: Partial<CreateOrganizationPayload>): Observable<Organization> {
    const body: any = {};

    if (payload.name !== undefined) {
      body.name = payload.name;
    }
    if (payload.plan !== undefined) {
      body.plan = payload.plan;
    }
    if (payload.notifications !== undefined || payload.retention !== undefined) {
      body.settings = {
        notifications: payload.notifications ?? [],
      };
      body.data_retention = {
        retentionDays: Number(payload.retention) || 30,
      };
    }
    if (payload.paymentConfirmed !== undefined) {
      body.paymentConfirmed = payload.paymentConfirmed;
    }

    return this.http.patch<Organization>(`${this.baseUrl}/${id}`, body);
  }

  /** DELETE /api/organization/:id */
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  /** GET /api/organization/dashboard/:id */
  getDashboard(id: string): Observable<{
    userCount: number;
    projectCount: number;
    templateCount: number;
  }> {
    return this.http.get<{
      userCount: number;
      projectCount: number;
      templateCount: number;
    }>(`${this.baseUrl}/dashboard/${id}`);
  }

  /** GET /api/organization/:id/members */
  listMembers(orgId: string): Observable<User[]> {
    return this.http.get<User[]>(`${this.baseUrl}/${orgId}/members`);
  }

  /**
   * DELETE /api/organization/:id/members/:userId
   */
  removeMember(orgId: string, userId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${orgId}/members/${userId}`);
  }

  /**
   * PATCH /api/organization/:id/invite
   */
  inviteUser(
    organizationId: string,
    email: string,
    role: 'ADMIN' | 'MANAGER' | 'USER',
  ): Observable<any> {
    return this.http.patch<any>(`${this.baseUrl}/${organizationId}/invite`, {
      email,
      role,
    });
  }

  /**
   * GET /api/organization/users/available
   * This matches your Nest controller `@Get('users/available')`.
   * Used to list users with role USER to assign to an organization.
   */
  listAvailableUsers(): Observable<User[]> {
    return this.http.get<User[]>(`${this.baseUrl}/users/available`);
  }
}
