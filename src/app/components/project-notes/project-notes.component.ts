// src/app/project-notes/project-notes.component.ts
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router, ParamMap } from '@angular/router';
import { Subscription } from 'rxjs';
import { ProjectService } from '../../services/projectservice.service';
import { ProjectStateService } from '../../services/project-state.service';
import { ToastService } from '../../shared/toast.service';

@Component({
  selector: 'app-project-notes',
  templateUrl: './project-notes.component.html',
  styleUrls: ['./project-notes.component.css']
})
export class ProjectNotesComponent implements OnInit, OnDestroy {
  projectId?: string | null = null;
  projectName?: string | null = null;
  projectDescription?: string | null = null;
  projectCreatedAt?: string | Date | null = null;
  projectTags?: string[] = [];
  projectOwner?: string | null = null;

  // explicit typed organization id (never undefined)
  organizationId: string | null = null;

  // Offcanvas / edit project UI state
  editingProject = false;
  projectForm: { name?: string; description?: string } = {};
  creating = false;
  createError?: string | null = null;

  // NEW: boolean used by Tailwind-based offcanvas + backdrop
  offcanvasOpen = false;

  private subs = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private projectSvc: ProjectService,
    private toast: ToastService,
    private projectState: ProjectStateService
  ) {}

  ngOnInit(): void {
    const editReqSub = this.projectState.editRequested$.subscribe(() => {
      // open offcanvas in edit mode
      this.openOffcanvasForEdit(true);
    });
    this.subs.add(editReqSub);
    // Subscribe to route param changes so we respond when the route changes
    const psub = this.route.paramMap.subscribe((pm: ParamMap) => {
      const newId = pm.get('projectId');
      if (newId !== this.projectId) {
        this.projectId = newId;

        // try to populate from navigation state first (fast)
        const st = (history && (history as any).state) ? (history as any).state : {};
        if (st && st.projectName) this.projectName = st.projectName;
        if (st && st.projectDescription) this.projectDescription = st.projectDescription;
        if (st && st.projectCreatedAt) this.projectCreatedAt = st.projectCreatedAt;
        if (st && st.projectTags) this.projectTags = st.projectTags;
        if (st && st.projectOwner) this.projectOwner = st.projectOwner;

        // pick up organization from navigation state if present under common keys
        if (st && (st.organizationId || st.orgId || (st.organization && st.organization.id) || st.organization_id || st.org_id)) {
          this.organizationId = (st.organizationId ?? st.orgId ?? st.organization?.id ?? st.organization_id ?? st.org_id) ?? this.organizationId;
        }

        // push into shared state (children read from here)
        this.projectState.setProject({
          id: this.projectId,
          name: this.projectName,
          description: this.projectDescription,
          createdAt: this.projectCreatedAt,
          tags: this.projectTags,
          owner: this.projectOwner,
          organizationId: this.organizationId ?? null
        });

        // fetch authoritative project details from API (recommended)
        if (this.projectId && (this.projectSvc as any)?.getProject) {
          (this.projectSvc as any).getProject(this.projectId).subscribe({
            next: (proj: any) => {
              if (!proj) return;
              this.projectName = proj.name ?? this.projectName;
              this.projectDescription = proj.description ?? this.projectDescription;
              this.projectCreatedAt = proj.createdAt ?? this.projectCreatedAt;
              this.projectTags = proj.tags ?? this.projectTags;
              this.projectOwner = proj.owner ?? this.projectOwner;

              // robustly pick organization id from many possible keys
              const oid =
                proj.organizationId ??
                proj.orgId ??
                proj.organization?.id ??
                proj.organization_id ??
                proj.org_id ??
                null;

              this.organizationId = this.organizationId ?? (oid ?? null);

              // update shared project state (include organization id)
              this.projectState.setProject({
                id: this.projectId,
                name: this.projectName,
                description: this.projectDescription,
                createdAt: this.projectCreatedAt,
                tags: this.projectTags,
                owner: this.projectOwner,
                organizationId: this.organizationId ?? null
              });
            },
            error: (err: any) => {
              console.warn('[ProjectNotes] could not fetch project details', err);
            }
          });
        }
      }
    });

    this.subs.add(psub);
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  // navigation helpers that route to the child routes
  showCreate() {
    this.router.navigate(['create'], { relativeTo: this.route });
  }

  showOverview() {
    this.router.navigate(['overview'], { relativeTo: this.route });
  }

  goToPreviousNotes() {
    this.router.navigate(['/home/previousnotes'], {
      state: {
        projectId: this.projectId,
        projectName: this.projectName,
        projectDescription: this.projectDescription,
        projectCreatedAt: this.projectCreatedAt,
        organizationId: this.organizationId ?? null
      }
    });
  }

  // Offcanvas / project edit/create logic
  openOffcanvasForEdit(edit = true) {
    this.editingProject = !!edit;
    this.projectForm = {
      name: this.projectName ?? '',
      description: this.projectDescription ?? ''
    };

    // Open Tailwind-based slide panel (backdrop)
    this.offcanvasOpen = true;

    // ALSO attempt to open Bootstrap offcanvas if bootstrap JS is present.
    // This preserves original behavior for apps still using Bootstrap JS.
    const el = document.getElementById('offcanvasRight');
    if (!el) return;
    try {
      const bootstrapInstance =
        (window as any).bootstrap?.Offcanvas?.getInstance(el)
        ?? new (window as any).bootstrap.Offcanvas(el);
      // If bootstrap is available, use it (this will show the same UI if your template uses BS classes)
      bootstrapInstance.show();
    } catch (e) {
      // fallback: add show class so older markup still becomes visible
      el.classList.add('show');
      el.style.display = 'block';
    }
  }

  closeOffcanvas() {
    // Close Tailwind panel first
    this.offcanvasOpen = false;

    // Also attempt to hide Bootstrap offcanvas when present
    const el = document.getElementById('offcanvasRight');
    if (!el) return;
    try {
      const inst = (window as any).bootstrap?.Offcanvas?.getInstance(el);
      if (inst) inst.hide();
      else {
        el.classList.remove('show');
        el.style.display = 'none';
      }
    } catch (e) {
      el.classList.remove('show');
      el.style.display = 'none';
    }
  }

  onProjectSubmit(form: any) {
    this.createError = null;

    if (!this.projectForm.name || !this.projectForm.name.trim()) {
      this.createError = 'Project name is required.';
      return;
    }

    this.creating = true;

    const payload: Partial<any> = {
      name: (this.projectForm.name || '').trim(),
      description: this.projectForm.description || undefined
    };

    if (this.editingProject && this.projectId) {
      (this.projectSvc as any).updateProject(this.projectId, payload).subscribe({
        next: (res: any) => {
          this.creating = false;
          this.projectName = res?.name ?? this.projectForm.name;
          this.projectDescription = res?.description ?? this.projectForm.description;
          this.projectCreatedAt = res?.createdAt ?? this.projectCreatedAt;

          // capture org id if returned
          this.organizationId = this.organizationId ?? (res?.organizationId ?? res?.orgId ?? res?.organization?.id ?? res?.organization_id ?? res?.org_id ?? null);

          this.projectState.setProject({
            id: this.projectId,
            name: this.projectName,
            description: this.projectDescription,
            createdAt: this.projectCreatedAt,
            tags: this.projectTags,
            owner: this.projectOwner,
            organizationId: this.organizationId ?? null
          });

          this.toast.success('Project updated', 'Success', 2000);
          this.closeOffcanvas();
        },
        error: (err: any) => {
          console.error('Update project failed', err);
          this.creating = false;
          this.createError = err?.error?.message || err?.message || 'Update failed';
        }
      });
    } else {
      (this.projectSvc as any).createProject(payload).subscribe({
        next: (res: any) => {
          this.creating = false;
          this.projectId = res?.id ?? this.projectId;
          this.projectName = res?.name ?? this.projectName;
          this.projectDescription = res?.description ?? this.projectDescription;
          this.projectCreatedAt = res?.createdAt ?? this.projectCreatedAt;

          this.organizationId = this.organizationId ?? (res?.organizationId ?? res?.orgId ?? res?.organization?.id ?? res?.organization_id ?? res?.org_id ?? null);

          this.projectState.setProject({
            id: this.projectId,
            name: this.projectName,
            description: this.projectDescription,
            createdAt: this.projectCreatedAt,
            tags: this.projectTags,
            owner: this.projectOwner,
            organizationId: this.organizationId ?? null
          });

          this.toast.success('Project created', 'Success', 2000);
          this.closeOffcanvas();
        },
        error: (err: any) => {
          console.error('Create project failed', err);
          this.creating = false;
          this.createError = err?.error?.message || err?.message || 'Create failed';
        }
      });
    }
  }
}
