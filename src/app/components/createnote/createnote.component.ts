// src/app/createnote/createnote.component.ts
import { Component, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { QuillEditorComponent } from 'ngx-quill';
import { firstValueFrom } from 'rxjs';
import { HttpClient } from '@angular/common/http';

import Quill from 'quill';
import { Note, NoteServiceService } from '../../services/note-service.service';
import { ToastService } from '../../shared/toast.service';
import { DialogService } from '../../shared/dialog.service';
import { ProjectStateService } from '../../services/project-state.service';

// Register a simple Audio blot for persistent <audio> insertion
const BlockEmbed: any = (Quill as any).import('blots/block/embed');

class AudioBlot extends BlockEmbed {
  static blotName = 'audio';
  static tagName = 'audio';
  static className = 'ql-audio-embed';

  static create(value: string) {
    const node: HTMLAudioElement = super.create() as HTMLAudioElement;
    node.setAttribute('controls', 'true');
    node.setAttribute('src', value);
    node.setAttribute('preload', 'metadata');
    node.style.display = 'block';
    node.style.maxWidth = '100%';
    node.style.boxSizing = 'border-box';
    return node;
  }

  static value(node: HTMLAudioElement) {
    return node.getAttribute('src') || '';
  }
}

try {
  if (
    !(Quill as any).imports ||
    !(Quill as any).imports['formats'] ||
    !(Quill as any).imports['formats']['audio']
  ) {
    (Quill as any).register(AudioBlot);
  }
} catch (e) {
  // non-fatal
  console.warn('AudioBlot register failed', e);
}

@Component({
  selector: 'app-createnote',
  templateUrl: './createnote.component.html',
  styleUrls: ['./createnote.component.css']
})
export class CreatenoteComponent implements OnInit {
  @ViewChild('editor') editor!: QuillEditorComponent;

  @Input() projectId?: string | null = null;
  @Input() projectName?: string | null = null;

  @Output() created = new EventEmitter<Note>();
  @Output() updated = new EventEmitter<Note>();

  noteTitle = '';
  noteContent = '';
  selectedNote: Note | null = null;

  noteStatus: 'active' | 'draft' | 'archived' = 'draft';
  statuses = [
    { value: 'active', label: 'Active' },
    { value: 'draft', label: 'Draft' },
    { value: 'archived', label: 'Archived' }
  ];

  saving = false;
  error = '';
  charCount = 0;
  wordCount = 0;

  // toolbar includes formatting, color, background, fonts, alignment, images and links
  modules = {
    toolbar: [
      [{ header: [1, 2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ color: [] }, { background: [] }],
      [{ font: [] }],
      [{ align: [] }],
      [{ list: 'ordered' }, { list: 'bullet' }],
      ['blockquote', 'code-block'],
      ['link', 'image'],
      ['clean']
    ]
  };

  // adjust this to your actual upload endpoint
  private uploadEndpoint = 'http://localhost:3006/api/media/upload';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private noteSvc: NoteServiceService,
    private toast: ToastService,
    private http: HttpClient,
    private dialogService: DialogService,
    private projectState: ProjectStateService
  ) {}

  private async createNoteIfNeeded(): Promise<Note | null> {
    if (this.selectedNote && (this.selectedNote as any).id) return this.selectedNote;
    try {
      const payload: Partial<Note> = {
        content: '<p></p>',
        name: this.noteTitle || undefined,
        projectId: this.projectId ?? undefined,
        status: this.noteStatus ?? 'draft'
      };
      const res: any = await firstValueFrom(this.noteSvc.createNote(payload));
      const created = this._interpretResponseNote(res) ?? res;
      if (created) {
        this.selectedNote = created;
        this.noteTitle = created.name ?? this.noteTitle;
        this.noteStatus = created.status ?? this.noteStatus;
      }
      return created;
    } catch (e) {
      console.error('[createNoteIfNeeded] failed', e);
      throw e;
    }
  }

  ngOnInit(): void {
    this.projectState.state$.subscribe(s => {
      if (s) {
        this.projectId = s.id ?? this.projectId;
        this.projectName = s.name ?? this.projectName;
      }
    });

    if (!this.projectId) {
      this.projectId = this.route.parent?.snapshot.paramMap.get('projectId') ?? null;
    }

    const st = (history && (history as any).state) ? (history as any).state : {};
    if (st && st.note) {
      try {
        this.loadNoteForEdit(st.note as Note);
        if (!this.projectId && st.projectId) this.projectId = st.projectId;
        if (!this.projectName && st.projectName) this.projectName = st.projectName;
      } catch (e) {
        console.warn('Could not load note from navigation state', e);
      }
    }
  }

  onContentChanged(event: any) {
    // keep char/word counts in sync
    const text =
      event?.editor?.getText && typeof event.editor.getText === 'function'
        ? event.editor.getText()
        : (event?.text ?? '');
    this.charCount = (text || '').trim().length;
    this.wordCount = (text || '').trim().split(/\s+/).filter(Boolean).length;

    // keep HTML content
    this.noteContent = event?.html ?? (this.editor?.quillEditor?.root?.innerHTML ?? this.noteContent);
  }

  async saveNote() {
    if ((this.noteContent || '').includes('src="blob:') || (this.noteContent || '').includes("src='blob:")) {
      this.error = 'This note contains temporary audio links that will not work after refresh. Please re-insert audio (upload) before saving.';
      this.saving = false;
      return;
    }
    if (!this.noteContent || !this.noteContent.trim()) {
      this.error = 'Content cannot be empty';
      return;
    }

    this.saving = true;
    this.error = '';

    const payload: Partial<Note> = {
      content: this.noteContent,
      name: this.noteTitle || undefined,
      projectId: this.projectId ?? undefined,
      status: this.noteStatus
    };

    try {
      let res: any;
      if (this.selectedNote && (this.selectedNote as any).id) {
        res = await firstValueFrom(this.noteSvc.updateNote((this.selectedNote as any).id, payload));
        const returned = this._interpretResponseNote(res) || { ...(this.selectedNote as any), ...payload };
        this.toast.success('Note updated', 'Success', 2000);
        this.updated.emit(returned);
      } else {
        res = await firstValueFrom(this.noteSvc.createNote(payload));
        const returned = this._interpretResponseNote(res);
        this.toast.success('Note created', 'Success', 2000);
        if (returned) this.created.emit(returned);
      }
      this.resetForm();
    } catch (err: any) {
      console.error('[Createnote] saveNote error ->', err);
      this.error = err?.error?.message || err?.message || 'Failed to save note';
      this.toast.error(this.error, 'Error', 4000);
    } finally {
      this.saving = false;
    }
  }

  resetForm() {
    this.noteTitle = '';
    this.noteContent = '';
    this.selectedNote = null;
    this.charCount = 0;
    this.wordCount = 0;
    this.error = '';
    this.noteStatus = 'draft';
    try { this.editor?.quillEditor?.setText(''); } catch (e) {}
  }

  private _interpretResponseNote(res: any): Note | null {
    if (!res) return null;
    if (res.note) return res.note;
    if (res.data && (res.data.id || res.data.content)) return res.data;
    if (res.result && (res.result.id || res.result.content)) return res.result;
    if (res.id || res.content) return res;
    return null;
  }

  loadNoteForEdit(note: Note) {
    this.selectedNote = note;
    this.noteTitle = note.name ?? '';
    const html = note.content ?? '';
    this.noteContent = html;
    this.noteStatus = (note as any).status ?? this.noteStatus;

    setTimeout(() => {
      try {
        const quill = this.editor?.quillEditor;
        if (quill && html) {
          quill.clipboard.dangerouslyPasteHTML(0, html);
          this.noteContent = quill.root.innerHTML;
        } else {
          this.noteContent = html;
        }
      } catch (e) {
        console.warn('Failed to paste HTML into editor', e);
      }
    }, 50);
  }

  goToPreviousNotes() {
    this.router.navigate(['/home/previousnotes'], {
      state: {
        projectId: this.projectId,
        projectName: this.projectName
      }
    });
  }

  // Insert a table via a small dialog (DialogService)
  async promptInsertTable(): Promise<void> {
    try {
      const result = await this.dialogService.open({
        title: 'Insert Table',
        message: 'Choose number of rows and columns:',
        fields: [
          { name: 'rows', label: 'Rows', type: 'number', value: '2' },
          { name: 'cols', label: 'Columns', type: 'number', value: '3' }
        ]
      });

      if (!result) return;

      const rawRows = String(result.rows ?? '').trim();
      const rawCols = String(result.cols ?? '').trim();
      const rows = Math.max(1, Math.min(50, parseInt(rawRows || '0', 10) || 0));
      const cols = Math.max(1, Math.min(12, parseInt(rawCols || '0', 10) || 0));
      if (!rows || !cols) return;

      let html = '';
      html += '<div style="overflow:auto;padding:6px;background:#fff;">';
      html += '<table role="table" style="width:100%; border-collapse:collapse; table-layout:fixed; border:2px solid #ccc;">';
      html += '<thead><tr>';
      for (let c = 0; c < cols; c++) {
        html += `<th style="border:1px solid #bbb; padding:0; text-align:left; font-weight:700; background:#f5f5f5;">
                   <div contenteditable="true" style="padding:8px; min-height:34px; box-sizing:border-box;">Header ${c + 1}</div>
                 </th>`;
      }
      html += '</tr></thead>';
      html += '<tbody>';
      for (let r = 0; r < rows; r++) {
        html += '<tr>';
        for (let c = 0; c < cols; c++) {
          html += `<td style="border:1px solid #bbb; padding:0; vertical-align:top;">
                     <div contenteditable="true" style="padding:8px; min-height:34px; box-sizing:border-box;">&nbsp;</div>
                   </td>`;
        }
        html += '</tr>';
      }
      html += '</tbody></table></div><p><br></p>';

      setTimeout(() => {
        try {
          const quill = (this.editor as any)?.quillEditor;
          if (quill && typeof quill.clipboard?.dangerouslyPasteHTML === 'function') {
            const range = quill.getSelection(true);
            const index = (range && typeof range.index === 'number') ? range.index : quill.getLength();

            requestAnimationFrame(() => {
              try {
                quill.clipboard.dangerouslyPasteHTML(index, html);
                setTimeout(() => {
                  try {
                    this.noteContent = quill.root.innerHTML;
                    const paperLength = quill.getLength();
                    quill.setSelection(paperLength, 0);
                  } catch (e) {
                    console.warn('Could not sync/set selection after table', e);
                  }
                }, 90);
              } catch (pasteErr) {
                console.error('[promptInsertTable] paste failed, appending fallback', pasteErr);
                this.noteContent = (this.noteContent || '') + html;
              }
            });
          } else {
            this.noteContent = (this.noteContent || '') + html;
          }
        } catch (err) {
          console.error('[promptInsertTable] unexpected', err);
          this.noteContent = (this.noteContent || '') + html;
        }
      }, 12);
    } catch (err) {
      console.warn('promptInsertTable cancelled or failed', err);
    }
  }

  triggerAudioSelect() {
    const input = document.getElementById('audioInput') as HTMLInputElement | null;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  async onAudioSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input || !input.files || input.files.length === 0) return;
    const file = input.files[0];

    if (!file.type.startsWith('audio/')) {
      this.toast.error('Please select an audio file', 'Error', 3000);
      return;
    }

    this.toast.info('Uploading audio...', 'Upload', 0);

    try {
      const url = await this.uploadAudio(file);

      const quill = (this.editor as any)?.quillEditor;
      if (quill && typeof quill.insertEmbed === 'function') {
        const range = quill.getSelection(true);
        const insertIndex = (range && typeof range.index === 'number') ? range.index : quill.getLength();
        quill.insertEmbed(insertIndex, 'audio', url, Quill.sources.USER);
        quill.insertText(insertIndex + 1, '\n', Quill.sources.SILENT);
        quill.setSelection(insertIndex + 2, 0, Quill.sources.SILENT);
        setTimeout(() => { try { this.noteContent = quill.root.innerHTML; } catch (e) {} }, 40);
      } else {
        const html = `<p><audio controls src="${url}"></audio></p><p><br></p>`;
        this.noteContent = (this.noteContent || '') + html;
      }

      this.toast.success('Audio uploaded and inserted', 'Success', 2000);
    } catch (err: any) {
      console.error('[onAudioSelected] upload failed ->', err);
      this.toast.error(err?.message || 'Failed to upload audio. Please try again.', 'Upload failed', 5000);
    } finally {
      const el = document.getElementById('audioInput') as HTMLInputElement | null;
      if (el) el.value = '';
    }
  }

  private async uploadAudio(file: File): Promise<string> {
    try {
      let noteId: string | undefined = (this.selectedNote && (this.selectedNote as any).id) ? (this.selectedNote as any).id : undefined;

      if (!noteId) {
        const created = await this.createNoteIfNeeded();
        noteId = created ? (created as any).id : undefined;
      }

      const fd = new FormData();
      fd.append('file', file);
      if (noteId) fd.append('noteId', noteId);
      if (this.projectId) fd.append('projectId', this.projectId);

      const resp: any = await firstValueFrom(this.http.post(this.uploadEndpoint, fd));
      const url = this.extractUploadUrl(resp);

      if (!url) {
        throw new Error('Upload succeeded but server did not return a usable URL');
      }
      if (url.startsWith('blob:')) {
        throw new Error('Server returned a temporary blob URL; upload must return an HTTP(S) URL.');
      }
      return url;
    } catch (err) {
      console.error('[uploadAudio] upload failed ->', err);
      throw err;
    }
  }

  private extractUploadUrl(resp: any): string | null {
    if (!resp) return null;
    if (typeof resp === 'string' && (resp.startsWith('http://') || resp.startsWith('https://'))) return resp;
    if (resp.url && typeof resp.url === 'string') return resp.url;
    if (resp.path && typeof resp.path === 'string') return resp.path;
    if (resp.fileUrl && typeof resp.fileUrl === 'string') return resp.fileUrl;
    if (resp.data && typeof resp.data === 'string') {
      const v = resp.data;
      if (v.startsWith('http://') || v.startsWith('https://')) return v;
    }
    if (resp.media && resp.media.url) return resp.media.url;
    if (resp.media && typeof resp.media === 'string' && (resp.media.startsWith('http') )) return resp.media;
    if (resp.result && resp.result.url) return resp.result.url;
    if (resp.data && resp.data.url) return resp.data.url;
    return null;
  }
}
