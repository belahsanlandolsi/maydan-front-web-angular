// src/app/project-listperuser/project-listperuser.component.ts
import { Component, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, take } from 'rxjs/operators';
import { Project, ProjectService } from '../../services/projectservice.service';
import { NgForm } from '@angular/forms';
import { Template, TemplateCreateDto, TemplateService } from '../../services/template-service.service';
import { AuthserviceService } from '../../services/authservice.service';

declare const bootstrap: any;

type DisplayItem = Project | Template;
type ItemType = 'project' | 'template';

@Component({
  selector: 'app-project-listperuser',
  templateUrl: './project-listperuser.component.html',
  styleUrls: ['./project-listperuser.component.css']
})
export class ProjectListperuserComponent implements OnInit, OnDestroy {
  projects: Project[] = [];
  templates: Template[] = [];
  displayItems: Array<DisplayItem & { __type: ItemType }> = [];

  loading = false;
  error: string | null = null;
  orgId: string | null = null;
  orgName: string | null = null;

  creating = false;
  createError: string | null = null;

  viewMode: 'both' | 'projects' | 'templates' = 'both';
  creatingType: ItemType = 'project';

  selectedOrgId: string | null = null;
  offcanvasInstance: any = null;

  private sub: Subscription | null = null;

  @ViewChild('offcanvasRight', { static: false }) offcanvasEl!: ElementRef;

  // --- new fields for edit flow ---
  templateFormModel: { name?: string; description?: string; content?: string; tags?: string } = {};
  editingTemplateId: string | null = null;

  // current user id detection (frontend): will be populated from AuthService (preferred) or fallback
  currentUserId: string | null = null;

  // NEW: Angular-driven offcanvas state (controls backdrop & slide panel)
  createPanelOpen = false;

  constructor(
    private projectService: ProjectService,
    private templateService: TemplateService,
    private route: ActivatedRoute,
    private router: Router,
    private auth: AuthserviceService // <-- injected AuthService
  ) {}

  ngOnInit(): void {
    // Try to get current user id from AuthService (many apps expose current user as observable or sync getter).
    this.loadCurrentUserIdFromAuth();

    this.sub = this.route.queryParams.subscribe(params => {
      this.orgId = params['orgId'] ?? null;
      const state = history.state;
      if (state && state.orgName) this.orgName = state.orgName;
      else this.orgName = null;
      this.loadAll();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    try {
      if (this.offcanvasInstance) {
        this.offcanvasInstance.hide();
        this.offcanvasInstance.dispose && this.offcanvasInstance.dispose();
        this.offcanvasInstance = null;
      }
    } catch (e) {}
  }

  /**
   * Try several common ways to obtain the current user id from your AuthService.
   * If none present, fall back to the old detectCurrentUserId() heuristic.
   *
   * Adjust this to match your AuthService API if needed.
   */
  private loadCurrentUserIdFromAuth() {
    try {
      // 1) Observable pattern: currentUser$ or user$
      const maybeObs = (this.auth as any).currentUser$ ?? (this.auth as any).user$;
      if (maybeObs && typeof maybeObs.subscribe === 'function') {
        // take once and set id
        maybeObs.pipe(take(1)).subscribe((u: any) => {
          if (u) {
            this.currentUserId = (u.id ?? u.userId ?? u.sub ?? u._id) ? String(u.id ?? u.userId ?? u.sub ?? u._id) : null;
          } else {
            // fallback
            this.currentUserId = this.detectCurrentUserId();
          }
        }, () => {
          this.currentUserId = this.detectCurrentUserId();
        });
        return;
      }

      // 2) Sync getter method(s)
      if (typeof (this.auth as any).currentUserId === 'function') {
        try {
          const id = (this.auth as any).currentUserId();
          if (id) { this.currentUserId = String(id); return; }
        } catch (e) {}
      }
      if (typeof (this.auth as any).getCurrentUser === 'function') {
        try {
          const u = (this.auth as any).getCurrentUser();
          if (u) { this.currentUserId = String(u.id ?? u.userId ?? u.sub ?? u._id); return; }
        } catch (e) {}
      }

      // 3) direct property
      const maybeUser = (this.auth as any).currentUser ?? (this.auth as any).user;
      if (maybeUser) {
        this.currentUserId = String(maybeUser.id ?? maybeUser.userId ?? maybeUser.sub ?? maybeUser._id ?? null);
        return;
      }

      // fallback: previous heuristics
      this.currentUserId = this.detectCurrentUserId();
    } catch (e) {
      // final fallback
      this.currentUserId = this.detectCurrentUserId();
    }
  }

  // ---- ownership helper: robust runtime check ----
  isOwnerTemplate(t: any): boolean {
    if (!t || t.__type !== 'template') return false;

    // try many possible owner fields returned by backend
    const createdBy =
      t.created_by_id ??
      t.createdById ??
      t.createdBy ??
      t.ownerId ??
      (t.owner && (t.owner.id ?? t.owner.userId)) ??
      t.created_by ??
      t.userId;

    if (!createdBy || !this.currentUserId) return false;
    return String(createdBy) === String(this.currentUserId);
  }

  setView(mode: 'both' | 'projects' | 'templates') {
    this.viewMode = mode;
    this.buildDisplayItems();
  }

  private parseListResponse<T>(resp: any): T[] {
    if (!resp) return [];
    if (resp && typeof resp === 'object' && resp.status === 'error') {
      console.warn('[ProjectListperuser] server returned error object:', resp);
      this.error = resp.message ?? resp.error ?? 'Server returned error';
      return [];
    }

    if (Array.isArray(resp)) return resp as T[];

    if (Array.isArray(resp.items)) return resp.items as T[];
    if (Array.isArray(resp.rows)) return resp.rows as T[];
    if (Array.isArray(resp.payload)) return resp.payload as T[];
    if (Array.isArray(resp.results)) return resp.results as T[];

    if (Array.isArray(resp.templates)) return resp.templates as T[];
    if (Array.isArray(resp.projects)) return resp.projects as T[];

    if (resp.data) {
      if (Array.isArray(resp.data)) return resp.data as T[];
      if (Array.isArray(resp.data.items)) return resp.data.items as T[];
    }

    if (typeof resp === 'object') {
      const vals = Object.values(resp);
      if (vals.length && Array.isArray(vals[0])) return vals[0] as T[];
    }

    return [];
  }

  loadAll() {
    this.loading = true;
    this.error = null;

    const q = { orgId: this.orgId ?? undefined, limit: 100 };

    console.log('[ProjectListperuser] loadAll starting with orgId=', this.orgId, 'query ->', q);

    forkJoin({
      projects: this.projectService.listProjects(q).pipe(catchError(err => {
        console.error('[ProjectListperuser] projects load failed', err);
        this.error = this.error ?? (err?.error?.message || err?.message || null);
        return of({ items: [] } as any);
      })),
      templates: this.templateService.listTemplates({ orgId: this.orgId ?? undefined, limit: 100 }).pipe(catchError(err => {
        console.error('[ProjectListperuser] templates load failed', err);
        this.error = this.error ?? (err?.error?.message || err?.message || null);
        return of({ items: [] } as any);
      }))
    }).subscribe({
      next: (res) => {
        console.log('[ProjectListperuser] raw projects response ->', res.projects);
        console.log('[ProjectListperuser] raw templates response ->', res.templates);

        this.projects = this.parseListResponse<Project>(res.projects);
        this.templates = this.parseListResponse<Template>(res.templates);

        // debug: show some template owner fields so you can verify backend shape (remove in prod)
        console.debug('[ProjectListperuser] currentUserId=', this.currentUserId);
        if (this.templates && this.templates.length) {
          console.debug('[ProjectListperuser] sample template owners:', this.templates.slice(0,3).map(t => ({
            id: (t as any).id,
            created_by_id: (t as any).created_by_id,
            createdById: (t as any).createdById,
            ownerId: (t as any).ownerId,
            createdBy: (t as any).createdBy,
          })));
        }

        if (!this.projects.length && !this.templates.length && !this.error) {
          console.log('[ProjectListperuser] no projects/templates returned (empty list)');
        }

        this.buildDisplayItems();
        this.loading = false;
      },
      error: (err) => {
        console.error('[ProjectListperuser] forkJoin error ->', err);
        this.error = err?.error?.message || err?.message || 'Failed to load data';
        this.loading = false;
      }
    });
  }

  private buildDisplayItems() {
    const projectsTyped = (this.projects || []).map(p => ({ ...(p as Project), __type: 'project' as ItemType }));
    const templatesTyped = (this.templates || []).map(t => ({ ...(t as Template), __type: 'template' as ItemType }));

    if (this.viewMode === 'both') {
      this.displayItems = [...projectsTyped, ...templatesTyped].sort((a, b) => {
        const ta = new Date((a as any).createdAt || 0).getTime();
        const tb = new Date((b as any).createdAt || 0).getTime();
        return tb - ta;
      });
    } else if (this.viewMode === 'projects') {
      this.displayItems = projectsTyped;
    } else {
      this.displayItems = templatesTyped;
    }
  }

  createDropdownOpen = false;
  
  toggleCreateDropdown() {
    this.createDropdownOpen = !this.createDropdownOpen;
  }
  openCreate(type: ItemType, template?: any) {
    this.creatingType = type;
    if (type === 'template' && template && template.__type === 'template') {
      this.editingTemplateId = template.id ?? template.templateId ?? null;
      this.templateFormModel = {
        name: template.name ?? '',
        description: template.description ?? '',
        content: template.content ? JSON.stringify(template.content, null, 2) : '',
        tags: Array.isArray(template.tags) ? template.tags.join(', ') : (template.tags ?? '')
      };
    } else {
      this.editingTemplateId = null;
      this.templateFormModel = { name: '', description: '', content: '', tags: '' };
    }

    // NEW: set Angular-driven panel open so backdrop & slide-in show
    this.createPanelOpen = true;

    // Keep existing bootstrap offcanvas behavior (preserved)
    this.openCreateForOrg(this.selectedOrgId ?? this.orgId ?? null, this.orgName ?? undefined);
  }

  openCreateForOrg(orgId?: string | null, orgName?: string | null) {
    this.selectedOrgId = orgId ?? this.orgId ?? null;
    if (orgName) this.orgName = orgName;

    const el = document.getElementById('offcanvasRight');
    if (!el) {
      console.warn('Offcanvas element not found');
      return;
    }
    try {
      this.offcanvasInstance = bootstrap.Offcanvas.getInstance(el) ?? new bootstrap.Offcanvas(el);
      this.offcanvasInstance.show();
    } catch (e) {
      el.classList.add('show');
      el.style.display = 'block';
    }
  }

  closeOffcanvas() {
    // NEW: close Angular-driven panel/backdrop
    this.createPanelOpen = false;

    const el = document.getElementById('offcanvasRight');
    if (!el) return;
    try {
      const inst = bootstrap.Offcanvas.getInstance(el);
      if (inst) inst.hide();
      else {
        el.classList.remove('show');
        el.style.display = 'none';
      }
    } catch (e) {
      el.classList.remove('show');
      el.style.display = 'none';
    }
    // clear editing state after close
    this.editingTemplateId = null;
    this.templateFormModel = { name: '', description: '', content: '', tags: '' };
  }

  // ---------- Project create ----------
  onCreateProjectSubmit(form: NgForm) {
    this.createError = null;
    if (!form.valid) { form.control.markAllAsTouched(); return; }

    const value = form.value;
    const orgIdResolved: string | undefined = (this.selectedOrgId ?? this.orgId) ?? undefined;
    if (!orgIdResolved) { this.createError = 'Organization ID is required to create a project.'; return; }
    const payload = {
      name: (value.name || '').trim(),
      description: value.description || undefined,
      organizationId: orgIdResolved
    };
    if (!payload.name) { this.createError = 'Project name is required.'; return; }

    this.creating = true;
    this.projectService.createProject(payload).subscribe({
      next: () => {
        this.creating = false;
        this.loadAll();
        this.closeOffcanvas();
        try { form.resetForm(); } catch (e) {}
      },
      error: (err) => {
        console.error('Create project failed', err);
        this.creating = false;
        this.createError = err?.error?.message || err?.message || 'Failed to create project';
      }
    });
  }

  // ---------- Template create / update ----------
  onCreateTemplateSubmit(form: NgForm) {
    this.createError = null;
    if (!this.templateFormModel || !this.templateFormModel.name || !this.templateFormModel.content) {
      form.control.markAllAsTouched();
      if (!this.templateFormModel.name) this.createError = 'Template name is required.';
      if (!this.templateFormModel.content) this.createError = (this.createError ? this.createError + ' ' : '') + 'Template content is required.';
      return;
    }

    const orgIdResolved: string | undefined = (this.selectedOrgId ?? this.orgId) ?? undefined;
    if (!orgIdResolved) { this.createError = 'Organization ID is required to create a template.'; return; }

    let parsedContent: any;
    try {
      parsedContent = JSON.parse(this.templateFormModel.content!);
    } catch (e) {
      this.createError = 'Template content must be valid JSON.';
      return;
    }

    const tags = (this.templateFormModel.tags || '').split(',').map(s => s.trim()).filter(s => !!s);

    const payload: TemplateCreateDto = {
      name: (this.templateFormModel.name || '').trim(),
      description: this.templateFormModel.description || undefined,
      content: parsedContent,
      tags: tags,
      organization_id: orgIdResolved
    };

    if (!payload.name) { this.createError = 'Template name is required.'; return; }
    if (!payload.content) { this.createError = 'Template content is required.'; return; }

    this.creating = true;

    if (this.editingTemplateId) {
      this.templateService.updateTemplate(this.editingTemplateId, payload).subscribe({
        next: (updated) => {
          this.creating = false;
          this.loadAll();
          this.closeOffcanvas();
          try { form.resetForm(); } catch (e) {}
        },
        error: (err) => {
          console.error('Update template failed', err);
          this.creating = false;
          this.createError = err?.error?.message || err?.message || 'Failed to update template';
        }
      });
    } else {
      this.templateService.createTemplate(payload).subscribe({
        next: (created) => {
          this.creating = false;
          this.loadAll();
          this.closeOffcanvas();
          try { form.resetForm(); } catch (e) {}
        },
        error: (err) => {
          console.error('Create template failed', err);
          this.creating = false;
          this.createError = err?.error?.message || err?.message || 'Failed to create template';
        }
      });
    }
  }

  // ---------- selection ----------
  chooseItem(item: DisplayItem & { __type: ItemType }) {
    if (item.__type === 'project') {
      this.router.navigate(['/home/project-notes', (item as Project).id], {
        state: {
          projectId: (item as Project).id,
          projectName: (item as Project).name,
          projectDescription: (item as Project).description,
          projectCreatedAt: (item as Project).createdAt
        }
      });
    } else {
      this.router.navigate(['/home/template', (item as Template).id], {
        state: {
          templateId: (item as Template).id,
          templateName: (item as Template).name
        }
      });
    }
  }

  isDropdownOpen = false;

  toggleDropdown() {
    this.isDropdownOpen = !this.isDropdownOpen;
  }

  closeDropdown() {
    this.isDropdownOpen = false;
  }

  // --- legacy fallback for environments without a proper AuthService ---
  private detectCurrentUserId(): string | null {
    try {
      if ((window as any).APP_USER_ID) return String((window as any).APP_USER_ID);
      const lsId = localStorage.getItem('userId');
      if (lsId) return lsId;
      const raw = localStorage.getItem('user');
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.id || parsed.userId || parsed.sub)) {
            return parsed.id || parsed.userId || parsed.sub;
          }
        } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
    return null;
  }
}
