// src/app/services/project-state.service.ts
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

export interface ProjectState {
  id?: string | null;
  name?: string | null;
  description?: string | null;
  createdAt?: string | Date | null;
  tags?: string[] | null;
  owner?: string | null;
  organizationId?: string | null;
}

@Injectable({ providedIn: 'root' })
export class ProjectStateService {
  private subject = new BehaviorSubject<ProjectState | null>(null);
  state$ = this.subject.asObservable();

  // NEW: edit-request subject
  private editRequestSubject = new Subject<void>();
  readonly editRequested$ = this.editRequestSubject.asObservable();

  setProject(state: ProjectState | null) {
    this.subject.next(state);
  }

  getValue(): ProjectState | null {
    return this.subject.getValue();
  }

  // NEW: called by child to request opening the edit UI
  requestEdit() {
    this.editRequestSubject.next();
  }
}
