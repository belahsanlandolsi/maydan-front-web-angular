// src/app/project-comments/project-comments.component.ts
import { Component, Input, OnInit, OnDestroy } from '@angular/core';
import { Subscription, firstValueFrom } from 'rxjs';
import { CommentDto, CommentsService } from '../../services/comments.service';
import { ToastService } from '../../shared/toast.service';
import { ProjectService } from '../../services/projectservice.service';
import { ProjectStateService } from '../../services/project-state.service';
import { DialogService } from '../../shared/dialog.service';

@Component({
  selector: 'app-project-comments',
  templateUrl: './project-comments.component.html'
})
export class ProjectCommentsComponent implements OnInit, OnDestroy {
  @Input() projectId?: string | null;
  @Input() projectName?: string | null;
  @Input() organizationId?: string | null;

  comments: CommentDto[] = [];
  loading = false;
  error = '';

  newCommentText = '';
  replyingTo: { [k: string]: string } = {};
  editingId: string | null = null;
  editText = '';

  private subs = new Subscription();

  constructor(
    private commentsSvc: CommentsService,
    private toast: ToastService,
    private projectSvc: ProjectService,
    private projectState: ProjectStateService,
    private dialogService: DialogService
  ) {}

  ngOnInit(): void {
    // Listen to shared project state (fast)
    const ssub = this.projectState.state$.subscribe(s => {
      if (s) {
        this.projectId = this.projectId ?? s.id ?? this.projectId;

        // robustly extract organization id from shared state
        if (!this.organizationId) {
          const candidateOrg =
            (s as any).organizationId ??
            (s as any).orgId ??
            (s as any).organization?.id ??
            (s as any).organization_id ??
            (s as any).org_id ??
            null;
          this.organizationId = candidateOrg ?? this.organizationId;
        }
        this.projectName = this.projectName ?? s.name ?? this.projectName;
      }
    });
    this.subs.add(ssub);

    // If we still don't have org id, try to fetch authoritative project details
    if (!this.organizationId && this.projectId) {
      try {
        const psub = this.projectSvc.getProject(this.projectId).subscribe({
          next: (p: any) => {
            if (p) {
              this.organizationId =
                this.organizationId ??
                p.organizationId ??
                p.orgId ??
                p.organization?.id ??
                p.organization_id ??
                p.org_id ??
                null;
              this.projectName = this.projectName ?? p.name ?? this.projectName;
            }
            // now load comments (safe to call even if org still missing)
            this.loadComments();
          },
          error: (err) => {
            console.warn('[ProjectComments] could not fetch project details', err);
            this.loadComments();
          }
        });
        this.subs.add(psub);
      } catch (e) {
        this.loadComments();
      }
    } else {
      // already have orgId or not required — just load comments
      this.loadComments();
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  // --- Normalization helpers ---
  private makeDisplayNameFromCandidate(createdByCandidate: any): { id: string | null; name: string | null; email: string | null } {
    if (!createdByCandidate) return { id: null, name: null, email: null };

    // If it's a string, treat as id
    if (typeof createdByCandidate === 'string') {
      return { id: createdByCandidate, name: null, email: null };
    }

    // try common fields
    const id = createdByCandidate.id ?? createdByCandidate._id ?? createdByCandidate.userId ?? null;
    const email = createdByCandidate.email ?? createdByCandidate.mail ?? null;

    let name: string | null = null;
    if (createdByCandidate.name) name = createdByCandidate.name;
    else if (createdByCandidate.fullName) name = createdByCandidate.fullName;
    else if (createdByCandidate.displayName) name = createdByCandidate.displayName;
    else if (createdByCandidate.firstName && createdByCandidate.lastName) name = `${createdByCandidate.firstName} ${createdByCandidate.lastName}`;
    else if (createdByCandidate.first_name && createdByCandidate.last_name) name = `${createdByCandidate.first_name} ${createdByCandidate.last_name}`;
    else if (createdByCandidate.username) name = createdByCandidate.username;
    else name = null;

    return { id, name, email };
  }

  private normalizeCommentObject(raw: any): any {
    // copy basic fields
    const c: any = { ...(raw || {}) };

    // normalize createdBy into createdByObj with id/name/email for easy template use
    const createdByCandidate = c.createdBy ?? c.user ?? c.userId ?? c.user_id ?? c.created_by ?? c.created_by_id ?? null;
    const createdByObj = this.makeDisplayNameFromCandidate(createdByCandidate);
    c.createdByObj = createdByObj;
    // Ensure there's a friendly display string
    c.createdByDisplay = createdByObj.name ?? createdByObj.email ?? (createdByObj.id ? `User ${createdByObj.id}` : 'User');

    // normalize replies (ensure array, and recursively normalize)
    const rawReplies = Array.isArray(c.replies) ? c.replies : (Array.isArray(c.children) ? c.children : []);
    c.replies = (rawReplies || []).map((r: any) => this.normalizeCommentObject(r));

    return c;
  }

  loadComments(): void {
    if (!this.projectId) {
      this.comments = [];
      return;
    }
    this.loading = true;
    this.error = '';

    this.commentsSvc.listForEntity('project', this.projectId).subscribe({
      next: (resp: any) => {
        // normalize server shapes into an array
        let arr: any[] = [];
        if (Array.isArray(resp)) arr = resp;
        else if (resp && Array.isArray(resp.items || resp.data || resp.results)) arr = resp.items ?? resp.data ?? resp.results;
        else if (resp && Array.isArray(resp.comments)) arr = resp.comments;
        else if (resp && Array.isArray(resp.payload)) arr = resp.payload;
        else if (resp && Array.isArray(resp.rows)) arr = resp.rows;
        else if (resp && resp.comment) arr = [resp.comment];
        else arr = [];

        // normalize each comment (createdBy, replies...)
        this.comments = arr.map(a => this.normalizeCommentObject(a));
        this.loading = false;
      },
      error: (err) => {
        console.error('[ProjectComments] loadComments error ->', err);
        this.error = err?.error?.message || err?.message || 'Failed to load comments';
        this.toast.error(this.error, 'Error', 4000);
        this.loading = false;
      }
    });
  }

  topLevelComments() {
    return (this.comments || []).filter(c => !c.parentId);
  }

  // ----- Posting -----
  private async ensureOrganizationId(): Promise<string | null> {
    if (this.organizationId) return this.organizationId;

    // try projectState snapshot
    try {
      const s: any = (this.projectState as any).stateValue ?? (this.projectState as any).state ?? null;
      const candidate =
        s?.organizationId ?? s?.orgId ?? s?.organization?.id ?? s?.organization_id ?? s?.org_id ?? null;
      if (candidate) {
        this.organizationId = candidate;
        return candidate;
      }
    } catch (e) {}

    // fetch project
    if (this.projectId && (this.projectSvc as any).getProject) {
      try {
        const p: any = await firstValueFrom((this.projectSvc as any).getProject(this.projectId));
        const candidate =
          p?.organizationId ?? p?.orgId ?? p?.organization?.id ?? p?.organization_id ?? p?.org_id ?? null;
        if (candidate) {
          this.organizationId = candidate;
          return candidate;
        }
      } catch (e) {
        console.warn('[ensureOrganizationId] fetch failed', e);
      }
    }
    return null;
  }

  async postComment() {
    if (!this.projectId) {
      this.toast.error('Project id missing', 'Error', 3000);
      return;
    }
    const text = (this.newCommentText || '').trim();
    if (!text) return;

    const org = await this.ensureOrganizationId();
    if (!org) {
      this.toast.error('Organization id is required to post a comment. Please open the project page first.', 'Error', 4000);
      console.error('[postComment] organizationId missing — cannot post', { projectId: this.projectId, projectName: this.projectName });
      return;
    }

    const payload: any = {
      entityType: 'project',
      entityId: this.projectId,
      content: text,
      organizationId: org
    };

    console.log('[postComment] sending payload ->', payload);

    this.commentsSvc.createComment(payload).subscribe({
      next: (created: any) => {
        // server may return { comment: {...}} or the comment itself
        const raw = created?.comment ?? created;
        if (raw) {
          const normalized = this.normalizeCommentObject(raw);
          this.comments = [normalized, ...(this.comments || [])];
        } else {
          this.loadComments();
        }
        this.newCommentText = '';
        this.toast.success('Comment posted', 'Success', 2000);
      },
      error: (err) => {
        console.error('[ProjectComments] postComment error ->', err);
        this.toast.error(err?.error?.message || err?.message || 'Failed to post comment', 'Error', 4000);
      }
    });
  }

  // ----- Edit flow -----
  startEdit(c: CommentDto) {
    this.editingId = c.id ?? null;
    this.editText = c.content ?? '';
  }

  cancelEdit() {
    this.editingId = null;
    this.editText = '';
  }

  saveEdit(c: CommentDto) {
    if (!this.editingId) return;
    const text = (this.editText || '').trim();
    if (!text) return;
    this.commentsSvc.updateComment(this.editingId, { content: text }).subscribe({
      next: (updated: any) => {
        // update local comment
        this.comments = this.comments.map(cc => (cc.id === this.editingId ? { ...(cc as any), content: text } : cc));
        this.toast.success('Comment updated', 'Success', 2000);
        this.cancelEdit();
      },
      error: (err) => {
        console.error('[ProjectComments] update error ->', err);
        this.toast.error(err?.message || 'Failed to update comment', 'Error', 4000);
      }
    });
  }

  // ----- Delete with dialogService and local removal (works for top-level and replies) -----
  async deleteComment(c: CommentDto) {
    if (!c.id) return;

    // Use your dialogService for confirmation
    try {
      const result = await this.dialogService.open({
        title: 'Delete comment',
        message: 'Are you sure you want to delete this comment? This action cannot be undone.',
        fields: []
      });
      if (!result) return;
    } catch (e) {
      // if dialogService throws or returns falsey, abort
      return;
    }

    // call the API
    this.commentsSvc.deleteComment(c.id).subscribe({
      next: (res: any) => {
        // remove from local comments array or from parent's replies
        if (c.parentId) {
          // find parent
          const parent = (this.comments || []).find(p => p.id === c.parentId);
          if (parent) {
            parent['replies'] = (parent['replies'] || []).filter((r: any) => r.id !== c.id);
          }
        } else {
          this.comments = (this.comments || []).filter(cm => cm.id !== c.id);
        }
        this.toast.success('Comment deleted', 'Success', 2000);
      },
      error: (err) => {
        console.error('[ProjectComments] delete error ->', err);
        this.toast.error(err?.error?.message || err?.message || 'Failed to delete comment', 'Error', 4000);
      }
    });
  }

  // ----- Replies -----
  postReply(parent: CommentDto) {
    const txt = (this.replyingTo[parent.id || ''] || '').trim();
    if (!txt) return;

    // ensure org id before posting reply
    this.ensureOrganizationId().then(org => {
      if (!org) {
        this.toast.error('Organization id missing. Cannot post reply.', 'Error', 4000);
        return;
      }
      const payload: any = {
        entityType: 'project',
        entityId: this.projectId!,
        content: txt,
        parentId: parent.id,
        organizationId: org
      };
      this.commentsSvc.createComment(payload).subscribe({
        next: (created: any) => {
          const raw = created?.comment ?? created;
          const normalized = this.normalizeCommentObject(raw);
          parent['replies'] = parent['replies'] || [];
          parent['replies'].push(normalized);

          this.replyingTo[parent.id || ''] = '';
          this.toast.success('Reply posted', 'Success', 2000);
        },
        error: (err) => {
          console.error('[ProjectComments] postReply error ->', err);
          this.toast.error(err?.message || 'Failed to post reply', 'Error', 4000);
        }
      });
    });
  }
}
