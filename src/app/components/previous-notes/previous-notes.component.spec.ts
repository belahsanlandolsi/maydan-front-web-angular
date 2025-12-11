import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PreviousNotesComponent } from './previous-notes.component';

describe('PreviousNotesComponent', () => {
  let component: PreviousNotesComponent;
  let fixture: ComponentFixture<PreviousNotesComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PreviousNotesComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PreviousNotesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
