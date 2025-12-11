// src/app/components/reports/reports.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { ReportService, Report } from '../../services/report.service';
import { Subscription, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthserviceService } from '../../services/authservice.service';
import { OrganisationServiceService, Organization } from '../../services/organisation-service.service';
import { ProjectService, Project } from '../../services/projectservice.service';
import { NoteServiceService, Note } from '../../services/note-service.service';
import { Template, TemplateService } from '../../services/template-service.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-reports',
  templateUrl: './reports.component.html',
  styleUrls: ['./reports.component.css']
})
export class ReportsComponent implements OnInit, OnDestroy {
  reports: Report[] = [];
  loading = false;
  error: string | null = null;

  // UI state
  q = '';
  status = '';
  tagFilter = '';
  offset = 0;
  limit = 12;

  currentUserId: string | null = null;
  sub: Subscription | null = null;

  // create/edit offcanvas state
  creating = false;
  createError: string | null = null;
  createSuccess: string | null = null;
  creatingNoteIds = new Set<string>();
  editingReportId: string | null = null;
  createPanelOpen = false; // controls offcanvas & backdrop visibility

  // data for selects
  orgs: Organization[] = [];
  projectsForOrg: Project[] = [];
  templatesForOrg: Template[] = [];
  notesForProject: Note[] = [];

  // model for create
  createModel: {
    name?: string;
    description?: string;
    organization_id?: string;
    projectId?: string;
    templateId?: string;
    status?: string;
  } = { name: '', description: '', organization_id: '', projectId: '', templateId: '', status: 'draft' };

  // search debounce
  private searchTimer: any = null;
  private SEARCH_DEBOUNCE_MS = 320;

  constructor(
    private reportService: ReportService,
    private auth: AuthserviceService,
    private orgService: OrganisationServiceService,
    private projectService: ProjectService,
    private noteService: NoteServiceService,
    private templateService: TemplateService,
    private router: Router
  ) {}

  ngOnInit(): void {
    try {
      const maybeObs = (this.auth as any).currentUser$ ?? (this.auth as any).user$;
      if (maybeObs && typeof maybeObs.subscribe === 'function') {
        this.sub = maybeObs.subscribe((u: any) => {
          this.currentUserId = u?.id ?? u?.userId ?? null;
        });
      } else if ((this.auth as any).currentUser) {
        const u = (this.auth as any).currentUser;
        this.currentUserId = u?.id ?? u?.userId ?? null;
      } else if (typeof (this.auth as any).getCurrentUser === 'function') {
        const u = (this.auth as any).getCurrentUser();
        this.currentUserId = u?.id ?? u?.userId ?? null;
      }
    } catch {
      this.currentUserId = null;
    }

    this.loadOrgs();
    this.loadReports();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    if (this.searchTimer) clearTimeout(this.searchTimer);
  }

  // ------- data loaders -------
  loadReports() {
    this.loading = true;
    this.error = null;
    const query: any = { offset: this.offset, limit: this.limit };
    if (this.status) query.status = this.status;
    if (this.tagFilter) query.tags = this.tagFilter;
    if (this.q) query.query = this.q;

    this.reportService.listReports(query).pipe(
      catchError(err => {
        console.error('Reports load failed', err);
        this.error = err?.error?.message || err?.message || 'Failed to load reports';
        this.loading = false;
        return of({ items: [] });
      })
    ).subscribe(res => {
      this.reports = Array.isArray(res) ? res : (res.items ?? res.reports ?? res.results ?? []);
      this.loading = false;
    });
  }

  loadOrgs() {
    this.orgService.listForUser().pipe(
      catchError(err => {
        console.error('Load orgs failed', err);
        return of([]);
      })
    ).subscribe((os) => {
      this.orgs = Array.isArray(os) ? os : [];
    });
  }

  onOrgSelected(orgId?: string) {
    this.projectsForOrg = [];
    this.templatesForOrg = [];
    this.notesForProject = [];
    this.creatingNoteIds.clear();
    if (!orgId) return;

    this.projectService.listProjects({ orgId, limit: 200 }).pipe(
      catchError(() => of({ items: [] } as any))
    ).subscribe((resp: any) => {
      if (Array.isArray(resp)) this.projectsForOrg = resp;
      else if (Array.isArray(resp.items)) this.projectsForOrg = resp.items;
      else if (Array.isArray(resp.projects)) this.projectsForOrg = resp.projects;
      else this.projectsForOrg = [];
    });

    this.templateService.listTemplates({ orgId, limit: 200 }).pipe(
      catchError(() => of({ items: [] } as any))
    ).subscribe((resp: any) => {
      if (Array.isArray(resp)) this.templatesForOrg = resp;
      else if (Array.isArray(resp.items)) this.templatesForOrg = resp.items;
      else if (Array.isArray(resp.templates)) this.templatesForOrg = resp.templates;
      else this.templatesForOrg = [];
    });
  }

  onProjectSelected(projectId?: string) {
    this.notesForProject = [];
    this.creatingNoteIds.clear();
    if (!projectId) return;
    this.noteService.listNotes(projectId, { limit: 500 }).pipe(
      catchError(() => of([]))
    ).subscribe((resp: any) => {
      if (Array.isArray(resp)) this.notesForProject = resp;
      else if (Array.isArray(resp.items)) this.notesForProject = resp.items;
      else this.notesForProject = [];
    });
  }

  // ------- offcanvas open/close -------
  openCreateOffcanvas() {
    this.editingReportId = null;
    this.createError = null;
    this.createSuccess = null;
    this.createModel = { name: '', description: '', organization_id: '', projectId: '', templateId: '', status: 'draft' };
    this.projectsForOrg = [];
    this.templatesForOrg = [];
    this.notesForProject = [];
    this.creatingNoteIds.clear();
    this.createPanelOpen = true;
  }

  closeCreateOffcanvas() {
    this.createPanelOpen = false;
    this.creating = false;
    this.createError = null;
    this.createSuccess = null;
    this.creatingNoteIds.clear();
    this.editingReportId = null;
  }

  // ------- note selection helpers -------
  isNoteSelected(id?: string | null): boolean {
    if (!id) return false;
    return this.creatingNoteIds.has(id);
  }

  toggleNoteSelection(id?: string | null, checked?: boolean) {
    if (!id) return;
    if (checked) this.creatingNoteIds.add(id);
    else this.creatingNoteIds.delete(id);
  }

  resetFilters() {
    this.q = '';
    this.status = '';
    this.tagFilter = '';
    this.loadReports();
  }

  onSearchInput() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.offset = 0;
      this.loadReports();
    }, this.SEARCH_DEBOUNCE_MS);
  }

  submitCreate() {
    this.createError = null;
    this.createSuccess = null;

    if (!this.createModel.name || !this.createModel.organization_id || !this.createModel.projectId) {
      this.createError = 'Name, organization and project are required.';
      return;
    }

    this.creating = true;

    const metadata: any = { noteIds: Array.from(this.creatingNoteIds) };
    if (this.createModel.description) metadata.shortDescription = this.createModel.description;

    const payload: any = {
      name: this.createModel.name.trim(),
      projectId: this.createModel.projectId,
      organization_id: this.createModel.organization_id,
      templateId: this.createModel.templateId || undefined,
      status: this.createModel.status || 'draft',
      metadata,
      content: { generatedFromNotes: !!metadata.noteIds.length }
    };

    this.reportService.createReport(payload).pipe(
      catchError(err => {
        console.error('create report failed', err);
        this.createError = err?.error?.message || err?.message || 'Failed to create report';
        this.creating = false;
        return of(null);
      })
    ).subscribe((res: any) => {
      this.creating = false;
      if (!res) return;
      this.createSuccess = 'Report created';
      this.loadReports();
      this.closeCreateOffcanvas();
    });
  }

  prevPage() {
    this.offset = Math.max(0, this.offset - this.limit);
    this.loadReports();
  }

  nextPage() {
    this.offset = this.offset + this.limit;
    this.loadReports();
  }

  onDownloadPdf(r: Report) {
    if (!r?.id) return;
    this.reportService.getDownloadUrl(r.id).subscribe({
      next: (res: any) => {
        const url = res?.url ?? res?.downloadUrl ?? res;
        if (!url) {
          this.error = 'PDF is not ready yet.';
          return;
        }
        window.open(url, '_blank');
      },
      error: (err) => {
        console.error('getDownloadUrl failed', err);
        this.error = err?.error?.message || err?.message || 'Failed to get download url';
      }
    });
  }

  onViewReport(r: Report) {
    if (!r?.id) return;
    this.router.navigate(['/home/reports', r.id]);
  }

  isOwner(r: Report): boolean {
    const owner = (r as any).created_by_id ?? (r as any).ownerId ?? (r as any).createdById ?? (r as any).createdBy;
    if (!owner || !this.currentUserId) return false;
    return String(owner) === String(this.currentUserId);
  }
}
