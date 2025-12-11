// src/app/project-overview/project-overview.component.ts
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ProjectService } from '../../services/projectservice.service';
import { ProjectStateService, ProjectState } from '../../services/project-state.service';
import { AuthserviceService } from '../../services/authservice.service';

@Component({
  selector: 'app-project-overview',
  templateUrl: './project-overview.component.html'
})
export class ProjectOverviewComponent implements OnInit, OnDestroy {
  @Input() projectName?: string | null;
  @Input() projectDescription?: string | null;
  @Input() projectCreatedAt?: string | Date | null;
  @Input() projectTags?: string[] = [];

  @Output() editProject = new EventEmitter<boolean>();
  isOwner = false;
  projectId?: string | null = null;

  private subs = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private projectSvc: ProjectService,
    private projectState: ProjectStateService,
    private auth: AuthserviceService
  ) {}

  ngOnInit(): void {
    this.projectId = this.route.parent?.snapshot.paramMap.get('projectId') ?? null;

    // subscribe shared state
    const s = this.projectState.state$.subscribe((st: ProjectState | null) => {
      if (st) {
        if (st.id) this.projectId = st.id;
        this.projectName = st.name ?? this.projectName;
        this.projectDescription = st.description ?? this.projectDescription;
        this.projectCreatedAt = st.createdAt ?? this.projectCreatedAt;
        this.projectTags = st.tags ?? this.projectTags;

        // if owner included in state, check it
        const ownerIdFromState = (st as any).owner ?? null;
        if (ownerIdFromState) {
          this.debugCompare(ownerIdFromState, 'owner-from-state');
          this.isOwner = this.isCurrentUser(ownerIdFromState);
        }
      }
    });
    this.subs.add(s);

    // defensive fetch
    if (this.projectId && (this.projectSvc as any)?.getProject) {
      (this.projectSvc as any).getProject(this.projectId).subscribe({
        next: (proj: any) => {
          if (proj) {
            this.projectName = proj.name ?? this.projectName;
            this.projectDescription = proj.description ?? this.projectDescription;
            this.projectCreatedAt = proj.createdAt ?? this.projectCreatedAt;
            this.projectTags = proj.tags ?? this.projectTags;

            // Normalize possible owner shapes:
            // - proj.ownerId (string)
            // - proj.owner { id: string, ... }
            // - proj.owner?.id
            // - proj.owner (string)
            let ownerId: string | null = null;
            if (proj.ownerId) ownerId = proj.ownerId;
            else if (proj.owner && typeof proj.owner === 'string') ownerId = proj.owner;
            else if (proj.owner && typeof proj.owner === 'object' && (proj.owner.id || proj.owner.userId)) {
              ownerId = proj.owner.id ?? proj.owner.userId ?? null;
            } else if ((proj as any).owner) {
              ownerId = (proj as any).owner;
            }

            this.debugCompare(ownerId, 'owner-from-api');
            this.isOwner = this.isCurrentUser(ownerId);

            // publish authoritative data
            this.projectState.setProject({
              id: this.projectId,
              name: this.projectName,
              description: this.projectDescription,
              createdAt: this.projectCreatedAt,
              tags: this.projectTags,
              owner: ownerId
            });
          }
        },
        error: (err: any) => {
          console.warn('[ProjectOverview] failed to load project details', err);
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  onViewNotes() {
    this.router.navigate(['/home/previousnotes'], {
      state: {
        projectId: this.projectId,
        projectName: this.projectName,
        projectDescription: this.projectDescription,
        projectCreatedAt: this.projectCreatedAt
      }
    });
  }

  onEdit() {
    // keep previous behavior for embedded usage
    this.editProject.emit(true);

    // robust: request edit via shared state so routed usage works
    try {
      this.projectState.requestEdit();
    } catch (e) {
      // defensive: in case service missing/mocked in tests
      console.warn('[ProjectOverview] could not request edit via ProjectStateService', e);
    }
  }
  // robust ID compare + logging
  private isCurrentUser(ownerId: string | null | undefined): boolean {
    const tokenUser = this.auth?.getUser?.() ?? null;
    const curId = tokenUser?.['userId'] ?? tokenUser?.id ?? tokenUser?.['sub'] ?? null;

    // normalize to strings and trim
    const a = curId != null ? String(curId).trim() : null;
    const b = ownerId != null ? String(ownerId).trim() : null;

    // debug info in console for troubleshooting
    console.debug('[ProjectOverview] compare currentUserId vs ownerId:', { currentUserId: a, ownerId: b });

    if (!a || !b) return false;
    return a === b;
  }

  // small helper to log where owner id came from
  private debugCompare(ownerId: any, tag = '') {
    const tokenUser = this.auth?.getUser?.() ?? null;
    const curId = tokenUser?.['userId'] ?? tokenUser?.id ?? tokenUser?.['sub'] ?? null;
    console.debug(`[ProjectOverview][${tag}] ownerId=`, ownerId, ' currentUser=', curId, ' auth.getUser()=', tokenUser);
  }
}
