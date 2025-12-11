// imports unchanged
import { Component, OnInit, AfterViewInit } from '@angular/core';
import { OrganisationServiceService, User } from '../../services/organisation-service.service';
import { ReportService } from '../../services/report.service';
import { Project, ProjectService } from '../../services/projectservice.service';

declare const feather: any;

interface PlanCounts {
  free: number;
  pro: number;
  business: number;
}

interface StatusCounts {
  active: number;
  suspended: number;
  deleted: number;
}

@Component({
  selector: 'app-dashboardadmin',
  templateUrl: './dashboardadmin.component.html',
  styleUrls: ['./dashboardadmin.component.css']
})
export class DashboardadminComponent implements OnInit, AfterViewInit {

  // counts
  totalUsers: number = 0;
  totalOrganizations: number = 0;
  totalProjects: number = 0;
  totalReports: number = 0;

  // loading flags
  usersLoading = false;
  organizationsLoading = false;
  projectsLoading = false;
  reportsLoading = false;

  // errors
  usersError: string | null = null;
  organizationsError: string | null = null;
  projectsError: string | null = null;
  reportsError: string | null = null;

  // plan distribution
  planCounts: PlanCounts = { free: 0, pro: 0, business: 0 };
  planPercent: PlanCounts = { free: 0, pro: 0, business: 0 };

  // user status distribution
  statusCounts: StatusCounts = { active: 0, suspended: 0, deleted: 0 };
  statusPercent: StatusCounts = { active: 0, suspended: 0, deleted: 0 };

  constructor(
    private orgService: OrganisationServiceService,
    private projectService: ProjectService,
    private reportService: ReportService
  ) {}

  ngOnInit(): void {
    this.loadTotalUsers();
    this.loadTotalOrganizations();
    this.loadTotalProjects();
    this.loadTotalReports();
  }

  ngAfterViewInit(): void {
    try { if (typeof feather !== 'undefined') feather.replace(); } catch (e) { /* ignore */ }
  }

  // ---------------- USERS ----------------
  loadTotalUsers(): void {
    this.usersLoading = true;
    this.usersError = null;

    this.orgService.listAvailableUsers().subscribe({
      next: (usersResp) => {
        // normalize response: accept array or { items: [] }
        let arr: any[] = [];
        if (Array.isArray(usersResp)) {
          arr = usersResp;
        } else if (usersResp && typeof usersResp === 'object' && Array.isArray((usersResp as any).items)) {
          arr = (usersResp as any).items;
        }

        this.totalUsers = arr.length;

        // compute status counts
        const counts: StatusCounts = { active: 0, suspended: 0, deleted: 0 };
        arr.forEach(u => {
          const statusRaw = String(u?.status ?? '').toUpperCase();
          if (statusRaw === 'SUSPENDED') counts.suspended++;
          else if (statusRaw === 'DELETED') counts.deleted++;
          else counts.active++; // treat unknown/missing as ACTIVE by default
        });

        this.statusCounts = counts;
        this.computeStatusPercents();
      },
      error: (err) => {
        console.error('Failed to load available users', err);
        this.usersError = err?.error?.message || err?.message || 'Failed to load users';
        this.totalUsers = 0;
        this.statusCounts = { active: 0, suspended: 0, deleted: 0 };
        this.statusPercent = { active: 0, suspended: 0, deleted: 0 };
      },
      complete: () => {
        this.usersLoading = false;
      }
    });
  }

  private computeStatusPercents(): void {
    const total = Math.max(1, this.totalUsers); // avoid divide by zero
    this.statusPercent = {
      active: Math.round((this.statusCounts.active / total) * 100),
      suspended: Math.round((this.statusCounts.suspended / total) * 100),
      deleted: Math.round((this.statusCounts.deleted / total) * 100),
    };
    if (this.totalUsers === 0) {
      this.statusPercent = { active: 0, suspended: 0, deleted: 0 };
    }
  }

  // ---------------- ORGANIZATIONS ----------------
  loadTotalOrganizations(): void {
    this.organizationsLoading = true;
    this.organizationsError = null;

    this.orgService.findAll(0, 9999).subscribe({
      next: (orgs) => {
        let arr: any[] = [];

        // Case 1: direct array
        if (Array.isArray(orgs)) {
          arr = orgs;
        }
        // Case 2: { items: [...] }
        else if (orgs && typeof orgs === 'object' && Array.isArray((orgs as any).items)) {
          arr = (orgs as any).items;
        }

        this.totalOrganizations = arr.length;

        // compute plan counts
        const counts: PlanCounts = { free: 0, pro: 0, business: 0 };

        arr.forEach(o => {
          const planRaw = String(o?.plan ?? '').toUpperCase();
          if (planRaw === 'PRO') counts.pro++;
          else if (planRaw === 'BUSINESS') counts.business++;
          else counts.free++;
        });

        this.planCounts = counts;
        this.computePlanPercents();
      },

      error: (err) => {
        console.error('Failed to load organizations', err);
        this.organizationsError = err?.error?.message || err?.message || 'Failed to load organizations';
        this.totalOrganizations = 0;
        this.planCounts = { free: 0, pro: 0, business: 0 };
        this.planPercent = { free: 0, pro: 0, business: 0 };
      },

      complete: () => {
        this.organizationsLoading = false;
      }
    });
  }

  private computePlanPercents(): void {
    const total = Math.max(1, this.totalOrganizations); // avoid divide by zero; use 1 so 0 counts give 0%
    this.planPercent = {
      free: Math.round((this.planCounts.free / total) * 100),
      pro: Math.round((this.planCounts.pro / total) * 100),
      business: Math.round((this.planCounts.business / total) * 100),
    };
    // If totalOrganizations is actually zero, set percents to 0
    if (this.totalOrganizations === 0) {
      this.planPercent = { free: 0, pro: 0, business: 0 };
    }
  }

  // ---------------- PROJECTS ----------------
  loadTotalProjects(): void {
    this.projectsLoading = true;
    this.projectsError = null;

    this.projectService.listAllProjects().subscribe({
      next: (projects: Project[]) => {
        this.totalProjects = Array.isArray(projects) ? projects.length : 0;
      },
      error: (err) => {
        console.error('Failed to load projects', err);
        this.projectsError = err?.error?.message || err?.message || 'Failed to load projects';
        this.totalProjects = 0;
      },
      complete: () => {
        this.projectsLoading = false;
        try { if (typeof feather !== 'undefined') feather.replace(); } catch (e) { /* ignore */ }
      }
    });
  }

  // ---------------- REPORTS ----------------
  loadTotalReports(): void {
    this.reportsLoading = true;
    this.reportsError = null;

    this.reportService.listAllreports().subscribe({
      next: (reports: any[]) => {
        this.totalReports = Array.isArray(reports) ? reports.length : 0;
      },
      error: (err) => {
        console.error('Failed to load reports', err);
        this.reportsError = err?.error?.message || err?.message || 'Failed to load reports';
        this.totalReports = 0;
      },
      complete: () => {
        this.reportsLoading = false;
      }
    });
  }
}
