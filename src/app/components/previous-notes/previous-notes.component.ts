import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Note, NoteServiceService } from '../../services/note-service.service';
import { ToastService } from '../../shared/toast.service';
import { DialogService } from '../../shared/dialog.service';
import { ProjectStateService } from '../../services/project-state.service';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AuthserviceService } from '../../services/authservice.service';

@Component({
  selector: 'app-previous-notes',
  templateUrl: './previous-notes.component.html',
  styleUrls: ['./previous-notes.component.css']
})
export class PreviousNotesComponent implements OnInit {
  @Input() projectId?: string | null;
  @Input() projectName?: string | null;

  @Output() edit = new EventEmitter<Note>();
  @Output() deleted = new EventEmitter<string>();
  @Output() noteSelected = new EventEmitter<Note>();

  notes: Note[] = [];
  loading = false;
  error = '';
  offset = 0;
  limit = 20;
  total = 0;
  query = '';
  expandedIds = new Set<string>();

  latestRawResponse: any = null;

  initialVisible = 4;
  showAllNotes = false;

  // --- status filter state ---
  statusFilter: 'all' | 'active' | 'draft' | 'archived' = 'all';
  statuses = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'draft', label: 'Draft' },
    { value: 'archived', label: 'Archived' }
  ];

  // current authenticated user's id (string) — used to show/hide edit/delete
  currentUserId: string | null = null;

  constructor(
    private noteSvc: NoteServiceService,
    private toast: ToastService,
    private router: Router,
    private route: ActivatedRoute,
    private dialogService: DialogService,
    private projectState: ProjectStateService,
    private sanitizer: DomSanitizer,
    private auth: AuthserviceService
  ) {}

  ngOnInit(): void {
    // set current user id from auth service (token/user payload)
    try {
      const tokenUser = this.auth.getUser?.() ?? null;
      this.currentUserId = tokenUser?.['userId'] ?? tokenUser?.id ?? tokenUser?.['sub'] ?? null;
      if (this.currentUserId) this.currentUserId = String(this.currentUserId).trim();
    } catch (e) {
      this.currentUserId = null;
    }

    // subscribe to shared project state (if parent pushes it)
    this.projectState.state$.subscribe(s => {
      if (s) {
        this.projectId = s.id ?? this.projectId;
        this.projectName = s.name ?? this.projectName;
      }
    });

    // ensure projectId is taken from parent route if not passed as @Input
    if (!this.projectId) {
      this.projectId = this.route.parent?.snapshot.paramMap.get('projectId') ?? undefined;
    }

    this.loadNotes();
  }

  /**
   * Load notes from backend.
   * Notes can have `content` as:
   * - JSON blocks (from mobile app)
   * - raw HTML (old notes / web editor)
   */
  loadNotes(): void {
    this.loading = true;
    this.error = '';

    const opts = { offset: this.offset, limit: this.limit, query: this.query };

    this.noteSvc.listNotes(this.projectId ?? undefined, opts).subscribe({
      next: (resp: any) => {
        this.latestRawResponse = resp;

        // normalize to array
        let arr: any[] = [];
        if (Array.isArray(resp)) {
          arr = resp.slice();
          this.total = arr.length;
        } else {
          const candidates = ['notes', 'items', 'rows', 'data', 'results', 'payload'];
          let found = false;
          for (const key of candidates) {
            if (resp && resp[key] && Array.isArray(resp[key])) {
              arr = resp[key].slice();
              this.total = (resp as any).total ?? (resp as any).count ?? arr.length;
              found = true;
              break;
            }
          }
          if (!found && resp && typeof resp === 'object') {
            const keys = Object.keys(resp);
            for (const k of keys) {
              if (Array.isArray((resp as any)[k])) {
                arr = (resp as any)[k].slice();
                this.total = (resp as any).total ?? (resp as any).count ?? arr.length;
                found = true;
                break;
              }
            }
          }
        }

        // Sort, normalize, and build safe HTML / excerpts
        this.notes = (arr || [])
          .slice()
          .sort(this._sortByDateDesc)
          .map((n: any) => this.normalizeNote(n));

        this.loading = false;
      },
      error: (err: any) => {
        console.error('[PreviousNotes] loadNotes error ->', err);
        this.error = err?.error?.message || err?.message || 'Failed to load notes';
        this.loading = false;
      }
    });
  }

  /** Normalize a raw note object and build safe HTML + excerpt from JSON blocks or raw HTML. */
  private normalizeNote(rawNote: any): any {
    const noteCopy: any = { ...rawNote };

    // normalize status (if present) to lower case for consistent filtering
    if (noteCopy.status && typeof noteCopy.status === 'string') {
      noteCopy.status = noteCopy.status.toLowerCase();
    }

    let rawHtml = '';
    const contentVal = noteCopy.content;

    if (contentVal == null) {
      rawHtml = '';
    } else if (typeof contentVal === 'string') {
      const trimmed = contentVal.trim();

      // try to parse JSON blocks if it looks like an array/object
      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            rawHtml = this.renderBlocksToHtml(parsed);
          } else {
            // If it's some object but not an array of blocks, fallback to string
            rawHtml = String(contentVal);
          }
        } catch {
          // not valid JSON => treat as HTML/plain
          rawHtml = String(contentVal);
        }
      } else {
        // plain HTML / text
        rawHtml = String(contentVal);
      }
    } else if (Array.isArray(contentVal)) {
      // already parsed JSON blocks
      rawHtml = this.renderBlocksToHtml(contentVal as any[]);
    } else {
      rawHtml = String(contentVal);
    }

    // Safe full content used in details view (if you bind [innerHTML]="note.safeContent")
    noteCopy.safeContent = this.sanitizer.bypassSecurityTrustHtml(rawHtml) as SafeHtml;

    // For excerpt:
    // if there is a table, you preferred to hide preview to avoid showing table header noise
    if (/<table\b/i.test(rawHtml)) {
      noteCopy.safeExcerptText = '';
    } else {
      noteCopy.safeExcerptText = this.buildPlainExcerptDecoded(rawHtml, 200);
    }

    noteCopy.safeExcerpt = this.sanitizer.bypassSecurityTrustHtml(
      `<div>${this.escapeHtml(noteCopy.safeExcerptText || '')}</div>`
    ) as SafeHtml;

    return noteCopy;
  }

  /**
   * Render JSON blocks (from mobile NoteDetailsScreen) into simple HTML
   * so Angular can display text + gallery + audio + video + table.
   */
  private renderBlocksToHtml(blocks: any[]): string {
    if (!Array.isArray(blocks)) return '';

    const title = ''; // you can use note title if you want to prepend a heading

    const html = blocks
      .map(b => {
        switch (b.type) {
          case 'heading':
            return `<h2 style="margin:0 0 8px;font-weight:800;font-size:18px;">${this.escapeHtml(b.text || '')}</h2>`;

          case 'paragraph':
            return `<p style="margin:0 0 8px;line-height:1.5;">${this.escapeHtml(b.text || '')}</p>`;

          case 'gallery':
            return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 8px;">${
              (b.media || [])
                .map((m: any) => {
                  const url = m.url || '';
                  return url
                    ? `<img src="${url}" style="max-width:100px;max-height:100px;border-radius:8px;object-fit:cover;" />`
                    : '';
                })
                .join('')
            }</div>`;

          case 'audio':
            return b.url
              ? `<audio src="${b.url}" controls style="width:100%;margin:4px 0 8px;"></audio>`
              : '';

          case 'video':
            return b.url
              ? `<video src="${b.url}" controls style="width:100%;max-height:260px;border-radius:12px;margin:4px 0 8px;"></video>`
              : '';

          case 'table': {
            const rows = b.rows || (b.cells ? b.cells.length : 0);
            const cols = b.cols || (b.cells && b.cells[0] ? b.cells[0].length : 0);

            const body =
              (b.cells || [])
                .slice(0, rows)
                .map((row: string[]) => {
                  const tds = (row || [])
                    .slice(0, cols)
                    .map(cell => `<td style="border:1px solid #E5E7EB;padding:6px 8px;font-size:13px;">${this.escapeHtml(cell || '')}</td>`)
                    .join('');
                  return `<tr>${tds}</tr>`;
                })
                .join('') || '';

            return `<div style="overflow-x:auto;margin:4px 0 8px;">
                      <table style="border-collapse:collapse;border:1px solid #E5E7EB;border-radius:6px;overflow:hidden;">
                        <tbody>${body}</tbody>
                      </table>
                    </div>`;
          }

          default:
            return '';
        }
      })
      .join('\n');

    if (!title) {
      return html;
    }
    return `<h2>${this.escapeHtml(title)}</h2>` + html;
  }

  private _sortByDateDesc = (a: any, b: any) => {
    const da = new Date(a.date ?? a.createdAt ?? 0).getTime();
    const db = new Date(b.date ?? b.createdAt ?? 0).getTime();
    return db - da;
  };

  changePage(dir: number) {
    const newOffset = this.offset + dir * this.limit;
    if (newOffset < 0) return;
    this.offset = newOffset;
    this.loadNotes();
  }

  toggleExpand(n: Note, idx: number) {
    const key = String((n as any).id != null ? (n as any).id : idx);
    if (this.expandedIds.has(key)) {
      this.expandedIds.delete(key);
    } else {
      this.expandedIds.add(key);
      this.noteSelected.emit(n);
    }
  }

  isExpanded(n: Note, idx: number): boolean {
    const key = String((n as any).id != null ? (n as any).id : idx);
    return this.expandedIds.has(key);
  }

  onEdit(n: Note) {
    this.edit.emit(n);
    this.router
      .navigate(['../create'], {
        relativeTo: this.route,
        state: {
          note: n,
          projectId: this.projectId,
          projectName: this.projectName
        }
      })
      .catch(() => {});
  }

  async onDelete(n: Note) {
    const id = (n as any).id;
    if (id == null) return;
    const result = await this.dialogService.open({
      title: 'Delete note',
      message: 'Are you sure you want to delete this note? This action cannot be undone.',
      fields: []
    });
    if (!result) return;

    try {
      this.toast.info('Deleting note...', 'Please wait', 1000);
      this.noteSvc.deleteNote(id).subscribe({
        next: () => {
          this.notes = this.notes.filter(x => (x as any).id !== id);
          this.toast.success('Note successfully deleted', 'Success', 2000);
          this.deleted.emit(String(id));
        },
        error: (err) => {
          console.error('[PreviousNotes] delete failed ->', err);
          const msg = err?.error?.message || err?.message || 'Failed to delete note';
          this.toast.error(msg, 'Error', 4000);
        }
      });
    } catch (err) {
      console.error('[PreviousNotes] onDelete unexpected error ->', err);
      this.toast.error('Failed to delete note', 'Error', 4000);
    }
  }

  /** Returns the notes filtered by current statusFilter (client-side). */
  getFilteredNotes(): Note[] {
    if (!this.notes) return [];
    if (this.statusFilter === 'all') return this.notes;
    const f = String(this.statusFilter).toLowerCase();
    return this.notes.filter(n => {
      const s = (n.status ?? '').toString().toLowerCase();
      return s === f;
    });
  }

  visibleNotes(): Note[] {
    const filtered = this.getFilteredNotes();
    if (this.showAllNotes) return filtered;
    return filtered.slice(0, this.initialVisible);
  }

  toggleShowAll() {
    this.showAllNotes = !this.showAllNotes;
  }

  /** Called from the template when the status select changes. */
  onStatusChange() {
    // reset pagination / expand state for clarity
    this.offset = 0;
    this.expandedIds.clear();
    this.showAllNotes = false;
    // we filter client side so no need to re-request now
  }

  /**
   * Build a plain-text excerpt from raw HTML, but first decode HTML entities using the browser DOM.
   * This preserves spaces for &nbsp; and converts entity sequences to characters.
   */
  private buildPlainExcerptDecoded(rawHtml: string, charLimit = 200): string {
    if (!rawHtml) return '';

    const div = document.createElement('div');
    div.innerHTML = rawHtml;
    const decoded = (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim();

    if (decoded.length <= charLimit) return decoded;

    let truncated = decoded.substring(0, charLimit);
    const lastSpace = truncated.lastIndexOf(' ');
    if (lastSpace > Math.floor(charLimit * 0.6)) {
      truncated = truncated.substring(0, lastSpace);
    }
    return truncated + '...';
  }

  private escapeHtml(str: string): string {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Determine if the given note belongs to the current user.
   * Checks common fields: userId, ownerId, createdBy, created_by_id
   */
  isNoteOwner(n: Note | any): boolean {
    if (!n) return false;
    const ownerCandidate =
      (n as any).userId ??
      (n as any).ownerId ??
      (n as any).createdBy ??
      (n as any).created_by_id ??
      (n as any).owner ??
      null;
    if (ownerCandidate == null) return false;
    const a = String(ownerCandidate).trim();
    const b = String(this.currentUserId ?? '').trim();
    return a !== '' && b !== '' && a === b;
  }
}
